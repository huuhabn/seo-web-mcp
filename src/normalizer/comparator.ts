import type { Result as LighthouseResult } from "lighthouse";
import type { z } from "zod";
import { loadAuditLhr } from "../lighthouse/store.js";
import type { CategoryEnum, SeverityEnum } from "../schemas/audit.schema.js";
import {
  CompareAuditsInputSchema,
  CompareAuditsOutputSchema,
  type CompareAuditsInput,
  type CompareAuditsOutput,
} from "../schemas/extended.schema.js";

type SeoCategory = z.infer<typeof CategoryEnum>;
type Severity = z.infer<typeof SeverityEnum>;

const LH_TO_CATEGORY: Record<string, SeoCategory> = {
  seo: "seo",
  accessibility: "a11y",
  "best-practices": "best-practices",
  "ssr-parity": "ssr-parity",
  "onpage-rich": "onpage-rich",
  "ai-geo": "ai-geo",
};

interface ExtractedAuditState {
  url: string;
  scores: Partial<Record<SeoCategory, number | null>>;
  failedIssues: Map<
    string,
    {
      category: SeoCategory;
      title: string;
      severity: Severity;
      affectedCount: number;
    }
  >;
}

function toScore100(score: number | null | undefined): number | null {
  return typeof score === "number" ? Math.round(score * 100) : null;
}

function classifySeverity(score: number, weight: number): Severity {
  if (score === 0 && weight >= 5) return "critical";
  if (score < 0.9) return "warning";
  return "info";
}

function extractAuditState(lhr: LighthouseResult): ExtractedAuditState {
  const scores: Partial<Record<SeoCategory, number | null>> = {};
  const metaMap = new Map<string, { category: SeoCategory; weight: number }>();

  for (const [lhId, cat] of Object.entries(lhr.categories)) {
    const mapped = LH_TO_CATEGORY[lhId];
    if (!mapped) continue;
    scores[mapped] = toScore100(cat.score);
    for (const ref of cat.auditRefs) {
      metaMap.set(ref.id, {
        category: mapped,
        weight: Math.max(1, Math.min(10, Math.round(ref.weight || 1))),
      });
    }
  }

  const failedIssues: ExtractedAuditState["failedIssues"] = new Map();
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

    failedIssues.set(id, {
      category: meta.category,
      title: audit.title,
      severity: classifySeverity(audit.score, meta.weight),
      affectedCount: Math.max(1, items.length),
    });
  }

  return {
    url: lhr.finalDisplayedUrl || lhr.requestedUrl || "",
    scores,
    failedIssues,
  };
}

export async function compareSeoAudits(
  rawInput: CompareAuditsInput,
  baseDir?: string
): Promise<CompareAuditsOutput> {
  const input = CompareAuditsInputSchema.parse(rawInput);

  const [baselineLhr, targetLhr] = await Promise.all([
    loadAuditLhr(input.baselineAuditId, baseDir),
    loadAuditLhr(input.targetAuditId, baseDir),
  ]);

  const baseline = extractAuditState(baselineLhr);
  const target = extractAuditState(targetLhr);

  const allCategories = new Set<SeoCategory>([
    ...(Object.keys(baseline.scores) as SeoCategory[]),
    ...(Object.keys(target.scores) as SeoCategory[]),
  ]);

  const scoreDeltas: CompareAuditsOutput["scoreDeltas"] = {};
  let totalScoreDelta = 0;

  for (const cat of allCategories) {
    const b = baseline.scores[cat] ?? null;
    const t = target.scores[cat] ?? null;
    const delta = b !== null && t !== null ? t - b : null;
    if (delta !== null) totalScoreDelta += delta;
    scoreDeltas[cat] = { baseline: b, target: t, delta };
  }

  const allIssueIds = new Set<string>([
    ...baseline.failedIssues.keys(),
    ...target.failedIssues.keys(),
  ]);

  const regressed: CompareAuditsOutput["regressed"] = [];
  const fixed: CompareAuditsOutput["fixed"] = [];
  const changed: CompareAuditsOutput["changed"] = [];
  let improvedCount = 0;
  let worsenedCount = 0;
  let unchangedCount = 0;

  for (const issueId of allIssueIds) {
    const b = baseline.failedIssues.get(issueId);
    const t = target.failedIssues.get(issueId);

    if (b && !t) {
      fixed.push({
        issueId,
        category: b.category,
        title: b.title,
        baselineSeverity: b.severity,
        targetSeverity: null,
        baselineCount: b.affectedCount,
        targetCount: 0,
        countDelta: -b.affectedCount,
      });
    } else if (!b && t) {
      regressed.push({
        issueId,
        category: t.category,
        title: t.title,
        baselineSeverity: null,
        targetSeverity: t.severity,
        baselineCount: 0,
        targetCount: t.affectedCount,
        countDelta: t.affectedCount,
      });
    } else if (b && t) {
      const countDelta = t.affectedCount - b.affectedCount;
      if (countDelta === 0 && b.severity === t.severity) {
        unchangedCount += 1;
      } else {
        if (countDelta < 0) improvedCount += 1;
        else if (countDelta > 0) worsenedCount += 1;

        changed.push({
          issueId,
          category: t.category,
          title: t.title,
          baselineSeverity: b.severity,
          targetSeverity: t.severity,
          baselineCount: b.affectedCount,
          targetCount: t.affectedCount,
          countDelta,
        });
      }
    }
  }

  const hasGain = fixed.length > 0 || improvedCount > 0 || totalScoreDelta > 0;
  const hasLoss = regressed.length > 0 || worsenedCount > 0 || totalScoreDelta < 0;

  const verdict: CompareAuditsOutput["verdict"] =
    hasGain && hasLoss
      ? "mixed"
      : hasLoss
        ? "regressed"
        : hasGain
          ? "improved"
          : "unchanged";

  const output: CompareAuditsOutput = {
    baselineAuditId: input.baselineAuditId,
    targetAuditId: input.targetAuditId,
    urls: {
      baseline: baseline.url,
      target: target.url,
      samePage: baseline.url === target.url,
    },
    verdict,
    scoreDeltas,
    summary: {
      fixedCount: fixed.length,
      regressedCount: regressed.length,
      improvedCount,
      worsenedCount,
      unchangedCount,
    },
    regressed: regressed.slice(0, input.maxItemsPerBucket),
    fixed: fixed.slice(0, input.maxItemsPerBucket),
    changed: changed
      .sort((a, b) => Math.abs(b.countDelta) - Math.abs(a.countDelta))
      .slice(0, input.maxItemsPerBucket),
  };

  return CompareAuditsOutputSchema.parse(output);
}
