import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";
import type { z } from "zod";
import { loadAuditLhr } from "../lighthouse/store.js";
import type { CategoryEnum, SeverityEnum } from "../schemas/audit.schema.js";
import {
  BaselineSnapshotSchema,
  type BaselineSnapshot,
} from "../schemas/baseline.schema.js";

type SeoCategory = z.infer<typeof CategoryEnum>;
type Severity = z.infer<typeof SeverityEnum>;

const LH_TO_CAT: Record<string, SeoCategory> = {
  seo: "seo",
  accessibility: "a11y",
  "best-practices": "best-practices",
  "ssr-parity": "ssr-parity",
  "onpage-rich": "onpage-rich",
  "ai-geo": "ai-geo",
};

function sanitizeBranchSlug(branch: string): string {
  return branch
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "__")
    .replace(/^\.+|\.+$/g, "") || "default";
}

export function detectGitBranch(cwd = process.cwd()): string {
  try {
    return (
      execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
        cwd,
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim() || "main"
    );
  } catch {
    return "main";
  }
}

export function detectGitCommitSha(cwd = process.cwd()): string | null {
  try {
    const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return sha || null;
  } catch {
    return null;
  }
}

export function getDefaultBaselineDir(cwd = process.cwd()): string {
  return path.join(cwd, ".seo-check", "baselines");
}

function classifySeverity(score: number, weight: number): Severity {
  if (score === 0 && weight >= 5) return "critical";
  if (score < 0.9) return "warning";
  return "info";
}

function extractCompactSnapshot(
  auditId: string,
  lhr: LighthouseResult,
  branch: string,
  commitSha: string | null
): BaselineSnapshot {
  const scores: Partial<Record<SeoCategory, number | null>> = {};
  const metaMap = new Map<string, { category: SeoCategory; weight: number }>();

  for (const [lhId, cat] of Object.entries(lhr.categories)) {
    const mapped = LH_TO_CAT[lhId];
    if (!mapped) continue;
    scores[mapped] =
      typeof cat.score === "number" ? Math.round(cat.score * 100) : null;
    for (const ref of cat.auditRefs) {
      metaMap.set(ref.id, {
        category: mapped,
        weight: Math.max(1, Math.min(10, Math.round(ref.weight || 1))),
      });
    }
  }

  const failedIssues: BaselineSnapshot["failedIssues"] = [];
  for (const [id, audit] of Object.entries(lhr.audits)) {
    const meta = metaMap.get(id);
    if (!meta) continue;
    if (
      audit.score === null ||
      audit.score >= 0.9 ||
      audit.scoreDisplayMode === "error" ||
      audit.scoreDisplayMode === "notApplicable" ||
      audit.scoreDisplayMode === "manual"
    ) {
      continue;
    }
    const items =
      audit.details &&
      "items" in audit.details &&
      Array.isArray(audit.details.items)
        ? audit.details.items
        : [];
    failedIssues.push({
      issueId: id,
      category: meta.category,
      title: audit.title,
      severity: classifySeverity(audit.score, meta.weight),
      affectedCount: Math.max(1, items.length),
    });
  }

  return BaselineSnapshotSchema.parse({
    branch,
    commitSha,
    savedAt: new Date().toISOString(),
    auditId,
    url: lhr.finalDisplayedUrl || lhr.requestedUrl || "",
    device: lhr.configSettings?.formFactor ?? "mobile",
    scores,
    failedIssues,
  });
}

export async function saveSeoBaseline(params: {
  auditId: string;
  branch?: string;
  baselineDir?: string;
  dataDir?: string;
}): Promise<{ snapshot: BaselineSnapshot; filePath: string }> {
  const branch = params.branch || detectGitBranch();
  const commitSha = detectGitCommitSha();
  const lhr = await loadAuditLhr(params.auditId, params.dataDir);
  const snapshot = extractCompactSnapshot(params.auditId, lhr, branch, commitSha);

  const dir = params.baselineDir ?? getDefaultBaselineDir();
  await fs.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `${sanitizeBranchSlug(branch)}.json`);
  await fs.writeFile(filePath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf-8");

  return { snapshot, filePath };
}

export async function listSeoBaselines(
  baselineDir: string = getDefaultBaselineDir()
): Promise<Array<{ branch: string; filePath: string; savedAt: string; url: string; commitSha: string | null }>> {
  const entries = await fs.readdir(baselineDir).catch(() => []);
  const results: Array<{
    branch: string;
    filePath: string;
    savedAt: string;
    url: string;
    commitSha: string | null;
  }> = [];

  for (const name of entries) {
    if (!name.endsWith(".json")) continue;
    const fp = path.join(baselineDir, name);
    try {
      const parsed = BaselineSnapshotSchema.parse(
        JSON.parse(await fs.readFile(fp, "utf-8"))
      );
      results.push({
        branch: parsed.branch,
        filePath: fp,
        savedAt: parsed.savedAt,
        url: parsed.url,
        commitSha: parsed.commitSha,
      });
    } catch {
      // Skip malformed files
    }
  }
  return results;
}

export async function diffAgainstSeoBaseline(params: {
  targetAuditId: string;
  branch?: string;
  baselineDir?: string;
  dataDir?: string;
}) {
  const branch = params.branch || "main";
  const dir = params.baselineDir ?? getDefaultBaselineDir();
  const filePath = path.join(dir, `${sanitizeBranchSlug(branch)}.json`);

  const raw = await fs.readFile(filePath, "utf-8").catch(() => {
    throw new Error(
      `Baseline for branch "${branch}" not found at ${filePath}. Run 'seo-web baseline save <auditId> --branch ${branch}' first.`
    );
  });
  const base = BaselineSnapshotSchema.parse(JSON.parse(raw));
  const targetLhr = await loadAuditLhr(params.targetAuditId, params.dataDir);
  const target = extractCompactSnapshot(
    params.targetAuditId,
    targetLhr,
    detectGitBranch(),
    detectGitCommitSha()
  );

  const allCategories = new Set<SeoCategory>([
    ...(Object.keys(base.scores) as SeoCategory[]),
    ...(Object.keys(target.scores) as SeoCategory[]),
  ]);
  const scoreDeltas: Record<
    string,
    { baseline: number | null; target: number | null; delta: number | null }
  > = {};
  let totalScoreDelta = 0;

  for (const cat of allCategories) {
    const b = base.scores[cat] ?? null;
    const t = target.scores[cat] ?? null;
    const delta = b !== null && t !== null ? t - b : null;
    if (delta !== null) totalScoreDelta += delta;
    scoreDeltas[cat] = { baseline: b, target: t, delta };
  }

  const baseMap = new Map(base.failedIssues.map((i) => [i.issueId, i]));
  const targetMap = new Map(target.failedIssues.map((i) => [i.issueId, i]));
  const allIds = new Set([...baseMap.keys(), ...targetMap.keys()]);

  const regressed: Array<{ issueId: string; category: SeoCategory; title: string; targetSeverity: Severity; targetCount: number }> = [];
  const fixed: Array<{ issueId: string; category: SeoCategory; title: string; baselineSeverity: Severity; baselineCount: number }> = [];
  const changed: Array<{ issueId: string; category: SeoCategory; title: string; countDelta: number }> = [];

  for (const id of allIds) {
    const b = baseMap.get(id);
    const t = targetMap.get(id);
    if (b && !t) {
      fixed.push({
        issueId: id,
        category: b.category,
        title: b.title,
        baselineSeverity: b.severity,
        baselineCount: b.affectedCount,
      });
    } else if (!b && t) {
      regressed.push({
        issueId: id,
        category: t.category,
        title: t.title,
        targetSeverity: t.severity,
        targetCount: t.affectedCount,
      });
    } else if (b && t && b.affectedCount !== t.affectedCount) {
      changed.push({
        issueId: id,
        category: t.category,
        title: t.title,
        countDelta: t.affectedCount - b.affectedCount,
      });
    }
  }

  const hasGain = fixed.length > 0 || totalScoreDelta > 0;
  const hasLoss = regressed.length > 0 || totalScoreDelta < 0;
  const verdict =
    hasGain && hasLoss
      ? "mixed"
      : hasLoss
        ? "regressed"
        : hasGain
          ? "improved"
          : "unchanged";

  return {
    baselineBranch: base.branch,
    baselineCommit: base.commitSha,
    baselineSavedAt: base.savedAt,
    targetAuditId: params.targetAuditId,
    verdict,
    scoreDeltas,
    summary: {
      fixedCount: fixed.length,
      regressedCount: regressed.length,
      changedCount: changed.length,
    },
    regressed,
    fixed,
    changed,
  };
}
