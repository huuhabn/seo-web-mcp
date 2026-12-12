import type { Result as LighthouseResult } from "lighthouse";
import type {
  AuditIssueSummary,
  ParsedSeoAuditInput,
  SeoAuditOutput,
  SiteTypeEnum,
} from "../schemas/audit.schema.js";
import type { z } from "zod";

const SEVERITY_RANK = { critical: 3, warning: 2, info: 1 } as const;

const LH_CATEGORY_REVERSE: Record<
  string,
  SeoAuditOutput["issues"][number]["category"]
> = {
  seo: "seo",
  accessibility: "a11y",
  "best-practices": "best-practices",
  "ssr-parity": "ssr-parity",
  "onpage-rich": "onpage-rich",
  "ai-geo": "ai-geo",
};

function toScore100(score: number | null | undefined): number | null {
  return typeof score === "number" ? Math.round(score * 100) : null;
}

function classifySeverity(
  score: number,
  weight: number
): "critical" | "warning" | "info" {
  if (score === 0 && weight >= 5) return "critical";
  if (score < 0.9) return "warning";
  return "info";
}

export function normalizeLhrToAuditOutput(params: {
  auditId: string;
  lhr: LighthouseResult;
  input: ParsedSeoAuditInput;
  durationMs: number;
  httpStatus?: number | null;
  redirectHops?: number;
  siteType?: z.infer<typeof SiteTypeEnum>;
  artifacts?: { htmlReport: string; jsonReport: string };
}): SeoAuditOutput {
  const {
    auditId,
    lhr,
    input,
    durationMs,
    httpStatus = null,
    redirectHops = 0,
    siteType,
    artifacts,
  } = params;

  const requestedSet = new Set(input.categories);
  const scores: SeoAuditOutput["scores"] = {};
  const auditMetaMap = new Map<
    string,
    { category: AuditIssueSummary["category"]; weight: number }
  >();

  for (const [catKey, cat] of Object.entries(lhr.categories)) {
    const mappedCat = LH_CATEGORY_REVERSE[catKey];
    if (!mappedCat || !requestedSet.has(mappedCat)) continue;
    scores[mappedCat] = toScore100(cat.score);

    for (const ref of cat.auditRefs) {
      auditMetaMap.set(ref.id, {
        category: mappedCat,
        weight: Math.max(1, Math.min(10, Math.round(ref.weight || 1))),
      });
    }
  }

  let passed = 0;
  let critical = 0;
  let warning = 0;
  const issues: AuditIssueSummary[] = [];
  const runtimeErrors: NonNullable<SeoAuditOutput["runtimeErrors"]> = [];

  for (const [id, audit] of Object.entries(lhr.audits)) {
    const meta = auditMetaMap.get(id);
    if (!meta) continue;

    if (audit.scoreDisplayMode === "error") {
      runtimeErrors.push({
        issueId: id,
        category: meta.category,
        reason: "AUDIT_ERROR",
        message: audit.errorMessage ?? "Audit failed during execution.",
      });
      continue;
    }

    if (
      audit.scoreDisplayMode === "notApplicable" ||
      audit.scoreDisplayMode === "manual" ||
      audit.score === null
    ) {
      continue;
    }

    if (audit.score >= 0.9) {
      passed += 1;
      continue;
    }

    const severity = classifySeverity(audit.score, meta.weight);
    if (severity === "critical") critical += 1;
    if (severity === "warning") warning += 1;

    if (SEVERITY_RANK[severity] < SEVERITY_RANK[input.minSeverity]) {
      continue;
    }

    const detailsObj = audit.details as
      | { items?: unknown[]; renderOrigin?: AuditIssueSummary["renderOrigin"] }
      | undefined;
    const detailsItems = Array.isArray(detailsObj?.items) ? detailsObj.items : [];
    const affectedCount = Math.max(1, detailsItems.length);
    const inspectable = detailsItems.length > 0;
    const renderOrigin =
      (audit as { renderOrigin?: AuditIssueSummary["renderOrigin"] }).renderOrigin ??
      detailsObj?.renderOrigin;

    issues.push({
      issueId: id,
      category: meta.category,
      severity,
      weight: meta.weight,
      title: audit.title,
      affectedCount,
      ...(renderOrigin ? { renderOrigin } : {}),
      inlineEvidence:
        !inspectable && audit.displayValue
          ? { displayValue: audit.displayValue }
          : undefined,
      fix: (audit.description ?? audit.title)
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .slice(0, 215),
      inspectable,
    });
  }

  issues.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return b.affectedCount - a.affectedCount;
  });

  const visibleIssues = issues.slice(0, input.maxIssues);
  const truncatedIssues = Math.max(0, issues.length - visibleIssues.length);

  return {
    auditId,
    meta: {
      finalUrl: lhr.finalDisplayedUrl || lhr.requestedUrl || "",
      mode: input.mode,
      device: input.device,
      httpStatus,
      redirectHops,
      ...(siteType ? { siteType } : {}),
      durationMs,
    },
    scores,
    stats: {
      passed,
      critical,
      warning,
      errors: runtimeErrors.length,
    },
    issues: visibleIssues,
    ...(runtimeErrors.length > 0 ? { runtimeErrors } : {}),
    ...(truncatedIssues > 0 ? { truncatedIssues } : {}),
    ...(artifacts ? { artifacts } : {}),
  };
}
