import type { Result as LighthouseResult } from "lighthouse";
import type { z } from "zod";
import {
  extractSemanticClasses,
  sanitizeSnippet,
  toPatternSelector,
} from "../normalizer/selector-utils.js";
import type {
  SchemaEvidenceItem,
  SsrDiffEvidenceItem,
} from "../plugins/seo-pro/types.js";
import type { CategoryEnum, SeverityEnum } from "../schemas/audit.schema.js";

export type SeoCategory = z.infer<typeof CategoryEnum>;
export type Severity = z.infer<typeof SeverityEnum>;

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 3,
  warning: 2,
  info: 1,
};

const LH_CATEGORY_MAP: Record<string, SeoCategory> = {
  seo: "seo",
  accessibility: "a11y",
  "best-practices": "best-practices",
  "ssr-parity": "ssr-parity",
  "onpage-rich": "onpage-rich",
  "ai-geo": "ai-geo",
};

export interface ExportPatternGroup {
  patternSelector: string;
  count: number;
  semanticClasses: string[];
  sampleSnippet?: string;
  sampleLabel?: string;
}

export interface ExportableIssue {
  issueId: string;
  category: SeoCategory;
  severity: Severity;
  weight: number;
  title: string;
  description: string;
  displayValue?: string;
  affectedCount: number;
  groups: ExportPatternGroup[];
}

export interface ExportableAuditData {
  url: string;
  fetchTime: string;
  device: string;
  scores: Partial<Record<SeoCategory, number | null>>;
  passedCount: number;
  issues: ExportableIssue[];
  runtimeErrors: Array<{
    issueId: string;
    category: SeoCategory;
    message: string;
  }>;
}

function classifySeverity(score: number, weight: number): Severity {
  if (score === 0 && weight >= 5) return "critical";
  if (score < 0.9) return "warning";
  return "info";
}

function stripMarkdownLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
}

export function extractExportableAudit(
  lhr: LighthouseResult,
  minSeverity: Severity
): ExportableAuditData {
  const scores: Partial<Record<SeoCategory, number | null>> = {};
  const auditMeta = new Map<string, { category: SeoCategory; weight: number }>();

  for (const [lhId, cat] of Object.entries(lhr.categories)) {
    const mapped = LH_CATEGORY_MAP[lhId];
    if (!mapped) continue;

    scores[mapped] =
      typeof cat.score === "number" ? Math.round(cat.score * 100) : null;
    for (const ref of cat.auditRefs) {
      auditMeta.set(ref.id, {
        category: mapped,
        weight: Math.max(1, Math.min(10, Math.round(ref.weight || 1))),
      });
    }
  }

  let passedCount = 0;
  const issues: ExportableIssue[] = [];
  const runtimeErrors: ExportableAuditData["runtimeErrors"] = [];

  for (const [id, audit] of Object.entries(lhr.audits)) {
    const meta = auditMeta.get(id);
    if (!meta) continue;

    if (audit.scoreDisplayMode === "error") {
      runtimeErrors.push({
        issueId: id,
        category: meta.category,
        message: audit.errorMessage ?? "Audit execution error",
      });
      continue;
    }

    if (
      audit.score === null ||
      audit.scoreDisplayMode === "notApplicable" ||
      audit.scoreDisplayMode === "manual"
    ) {
      continue;
    }

    if (audit.score >= 0.9) {
      passedCount += 1;
      continue;
    }

    const severity = classifySeverity(audit.score, meta.weight);
    if (SEVERITY_RANK[severity] < SEVERITY_RANK[minSeverity]) continue;

    const detailsObj = audit.details as
      | { seoEvidenceType?: string; items?: unknown[] }
      | undefined;
    const rawItems = Array.isArray(detailsObj?.items) ? detailsObj.items : [];
    const groups: ExportPatternGroup[] = [];

    if (detailsObj?.seoEvidenceType === "ssr-diff") {
      for (const item of rawItems as SsrDiffEvidenceItem[]) {
        groups.push({
          patternSelector: item.field,
          count: 1,
          semanticClasses: [],
          sampleSnippet: sanitizeSnippet(
            `${item.diffKind}: SSR=${item.rawHtml ?? "null"} | CSR=${item.renderedDom ?? "null"}`,
            160
          ),
          sampleLabel: item.hydrationHint.slice(0, 100),
        });
      }
    } else if (detailsObj?.seoEvidenceType === "schema") {
      for (const item of rawItems as SchemaEvidenceItem[]) {
        const paths = item.violations.map((v) => `${v.jsonPath} (${v.rule})`).join(", ");
        groups.push({
          patternSelector: `${item.scriptSelector} [${item.schemaType}]`,
          count: item.violations.length,
          semanticClasses: [],
          sampleSnippet: sanitizeSnippet(paths, 160),
          sampleLabel: item.schemaType,
        });
      }
    } else {
      const groupMap = new Map<string, ExportPatternGroup>();
      for (const item of rawItems as Array<Record<string, unknown>>) {
        const node = (item.node ?? item) as {
          selector?: string;
          snippet?: string;
          nodeLabel?: string;
        };
        const selector =
          typeof node.selector === "string" && node.selector.length > 0
            ? node.selector
            : "document";
        const pattern = toPatternSelector(selector);

        let group = groupMap.get(pattern);
        if (!group) {
          group = {
            patternSelector: pattern,
            count: 0,
            semanticClasses: extractSemanticClasses(selector),
            sampleSnippet: sanitizeSnippet(node.snippet, 160),
            sampleLabel:
              typeof node.nodeLabel === "string"
                ? node.nodeLabel.slice(0, 100)
                : undefined,
          };
          groupMap.set(pattern, group);
        }
        group.count += 1;
      }
      groups.push(
        ...Array.from(groupMap.values()).sort((a, b) => b.count - a.count)
      );
    }

    issues.push({
      issueId: id,
      category: meta.category,
      severity,
      weight: meta.weight,
      title: audit.title,
      description: stripMarkdownLinks(audit.description ?? audit.title),
      displayValue: audit.displayValue,
      affectedCount: Math.max(1, rawItems.length),
      groups,
    });
  }

  issues.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return b.affectedCount - a.affectedCount;
  });

  return {
    url: lhr.finalDisplayedUrl || lhr.requestedUrl || "",
    fetchTime: lhr.fetchTime || new Date().toISOString(),
    device: lhr.configSettings?.formFactor ?? "mobile",
    scores,
    passedCount,
    issues,
    runtimeErrors,
  };
}
