import { z } from "zod";
import { SeoAuditOutputSchema } from "../schemas/audit.schema.js";
import { ContentScoreOutputSchema } from "../schemas/content.schema.js";
import { CrawlAuditOutputSchema } from "../schemas/crawl.schema.js";
import { CompareAuditsOutputSchema, CwvTraceOutputSchema } from "../schemas/extended.schema.js";
import { GscInspectUrlsOutputSchema } from "../schemas/gsc.schema.js";
import { RankCheckOutputSchema } from "../schemas/rank.schema.js";
import {
  EngineSchema, ReportDocumentSchema, ReportMetadataSchema, type ReportDocument, type ReportIssue, type ReportMetric,
  type ReportSection, type ReportSource,
} from "./document.js";

const ComparisonRunSchema = z.object({
  auditId: z.string().min(1),
  engineVersion: z.string().min(1),
  mode: z.enum(["navigation", "snapshot"]),
  device: z.enum(["mobile", "desktop"]),
  settingsId: z.string().min(1),
  assessedRules: z.array(z.string().min(1)),
});
const ComparisonContextSchema = z.object({ baseline: ComparisonRunSchema, target: ComparisonRunSchema });
const GscIssueGroupSchema = z.object({
  count: z.number().int().nonnegative(),
  sampleUrls: z.array(z.string()),
  remediation: z.object({ fixSteps: z.array(z.string()), rootCauseSummary: z.string() }),
});
const GscAuditSourceSchema = z.object({
  siteUrl: z.string().min(1),
  generatedAt: z.string().datetime({ offset: true }),
  sourcesUsed: z.array(z.string()),
  summary: z.object({
    urlsInspected: z.number().int().nonnegative(),
    notIndexedUrlsCount: z.number().int().nonnegative(),
    invalidItemGroupsCount: z.number().int().nonnegative(),
  }),
  notIndexedGroups: z.array(GscIssueGroupSchema.extend({ coverageState: z.string().min(1) })),
  invalidItemGroups: z.array(GscIssueGroupSchema.extend({
    richResultType: z.string().min(1), issueMessage: z.string().min(1),
    severity: z.enum(["ERROR", "WARNING", "SEVERITY_UNSPECIFIED"]),
  })),
});

export interface ReportInput {
  engine: ReportSource["engine"];
  id: string;
  data: unknown;
  observedAt?: string;
  window?: ReportSource["window"];
  comparison?: z.input<typeof ComparisonContextSchema>;
}

export const ReportRequestSchema = z.object({
  metadata: ReportMetadataSchema,
  sources: z.array(z.object({
    id: z.string().min(1),
    engine: EngineSchema,
    data: z.record(z.unknown()),
    observedAt: z.string().datetime({ offset: true }).optional(),
    window: z.object({
      start: z.string().datetime({ offset: true }),
      end: z.string().datetime({ offset: true }),
    }).nullable().optional(),
    comparison: ComparisonContextSchema.optional(),
  })).min(1),
});

export function parseReportInput(input: unknown): ReportDocument {
  if (input !== null && typeof input === "object" && "version" in input) {
    return ReportDocumentSchema.parse(input);
  }
  const { metadata, sources } = ReportRequestSchema.parse(input);
  return buildReportDocument(metadata, sources);
}

type AdaptedRun = Pick<ReportDocument, "sections" | "evidence" | "runtimeErrors"> & { source: ReportSource };
type Observation = [key: string, label: string, unit: ReportMetric["unit"], value: number | null | undefined];

function metric(
  run: ReportSource,
  source: ReportMetric["source"],
  [key, label, unit, value]: Observation,
  dimensions: ReportMetric["dimensions"] = run.scope,
  time: Pick<ReportMetric, "observedAt" | "window"> = run,
): ReportMetric {
  const base = { key, label, unit, source, observedAt: time.observedAt, window: time.window, dimensions };
  if (value == null) return { ...base, availability: value === null ? "missing" : "unknown", value: null };
  return { ...base, availability: "observed", value };
}

function begin(input: ReportInput, coverage: ReportSource["coverage"], scope: ReportSource["scope"], observedAt = input.observedAt ?? null): AdaptedRun {
  return { source: { id: input.id, engine: input.engine, coverage, scope, observedAt, window: input.window ?? null }, sections: [], evidence: [], runtimeErrors: [] };
}

function section(run: AdaptedRun, kind: ReportSection["kind"], title: string): ReportSection {
  const result: ReportSection = { id: `${run.source.id}:${kind}`, kind, title, sourceRunId: run.source.id,
    coverage: run.source.coverage, metrics: [], issues: [], notes: [] };
  run.sections.push(result);
  return result;
}

function issue(part: ReportSection, run: AdaptedRun, fields: Pick<ReportIssue, "ruleId" | "category" | "title"> & Partial<ReportIssue>, detail?: string) {
  const item: ReportIssue = { severity: "unknown", status: "detected", confidence: "unknown",
    affectedCount: null, affectedUrls: [], evidenceIds: [], recommendedAction: null, ...fields };
  if (detail) {
    const id = `${part.id}:evidence:${part.issues.length + 1}`;
    run.evidence.push({ id, sourceRunId: run.source.id, label: item.title, detail });
    item.evidenceIds.push(id);
  }
  part.issues.push(item);
}

function addContent(run: AdaptedRun, data: ReturnType<typeof ContentScoreOutputSchema.parse>) {
  const part = section(run, "content", "Content assessment");
  part.notes.push("Scores are content heuristics.");
  part.metrics.push(metric(run.source, "content-heuristic", ["content.score", "Content score", "score-100", data.score]));
  part.metrics.push(metric(run.source, "content-heuristic", ["content.words", "Word count", "count", data.metrics.wordCount]));
  for (const check of data.checks.filter(check => !check.passed)) {
    issue(part, run, { ruleId: check.id, category: check.category, title: check.id, severity: check.severity }, check.detail);
  }
  part.notes.push(...data.fixes.filter(Boolean));
}

const adapters: Record<ReportInput["engine"], (input: ReportInput) => AdaptedRun> = {
  audit(input) {
    const data = SeoAuditOutputSchema.parse(input.data);
    const run = begin(input, data.stats.errors || data.truncatedIssues ? "partial" : "unknown",
      { url: data.meta.finalUrl, device: data.meta.device, mode: data.meta.mode });
    const technical = section(run, "technical", "Technical audit");
    for (const [key, value] of Object.entries(data.scores)) {
      const geo = key === "ai-geo";
      const part = geo ? section(run, "ai-geo", "Technical AI readiness") : technical;
      const source = ["ai-geo", "onpage-rich", "ssr-parity"].includes(key) ? "seo-pro" : "lighthouse";
      part.metrics.push(metric(run.source, source, [`audit.${key}`, `${key} category score`, "score-100", value]));
    }
    for (const item of data.issues) {
      const part = item.category === "ai-geo"
        ? run.sections.find(item => item.kind === "ai-geo") ?? section(run, "ai-geo", "Technical AI readiness")
        : technical;
      issue(part, run, { ruleId: item.issueId, category: item.category, title: item.title, severity: item.severity,
        affectedCount: item.affectedCount, affectedUrls: [data.meta.finalUrl], recommendedAction: item.fix || null },
        typeof item.inlineEvidence?.displayValue === "string" ? item.inlineEvidence.displayValue : undefined);
    }
    if (data.truncatedIssues) technical.notes.push(`${data.truncatedIssues} issues omitted by the source result.`);
    if (data.contentScore) addContent(run, data.contentScore);
    run.runtimeErrors = (data.runtimeErrors ?? []).map(error => ({ sourceRunId: input.id, message: error.message, subject: error.issueId }));
    return run;
  },

  crawl(input) {
    const data = CrawlAuditOutputSchema.parse(input.data);
    const run = begin(input, data.meta.partialCrawl ? "partial" : "complete",
      { origin: data.meta.origin, ...(data.meta.renderedWithJs === undefined ? {} : { renderedWithJs: data.meta.renderedWithJs }) });
    const part = section(run, "crawl", "Site crawl");
    const values: Observation[] = [
      ["crawl.pages", "Pages crawled", "count", data.meta.pagesCrawled],
      ["crawl.indexable", "Indexable pages in crawl", "count", data.meta.indexablePages],
      ["crawl.broken", "Broken pages in crawl", "count", data.summary.brokenPagesCount],
    ];
    part.metrics = values.map(value => metric(run.source, "crawler", value));
    for (const page of data.issues.brokenPages) {
      issue(part, run, { ruleId: "crawl.broken-page", category: "crawl", title: "Page fetch failed",
        affectedCount: 1, affectedUrls: [page.url] }, page.status === null ? page.error : `HTTP ${page.status}`);
    }
    for (const [category, groups] of Object.entries(data.issues.duplicates)) {
      for (const group of groups) {
        issue(part, run, { ruleId: `crawl.duplicate.${category}`, category: "duplicates", title: `Duplicate ${category}`,
          affectedCount: group.count, affectedUrls: group.urls }, group.value);
      }
    }
    for (const redirect of data.issues.redirectIssues) {
      issue(part, run, { ruleId: `crawl.redirect.${redirect.kind}`, category: "redirects", title: `Redirect ${redirect.kind}`,
        affectedUrls: [redirect.startUrl] }, `${redirect.hopCount} recorded hops`);
    }
    for (const hreflang of data.issues.hreflangIssues) {
      issue(part, run, { ruleId: `crawl.hreflang.${hreflang.kind}`, category: "hreflang", title: hreflang.kind,
        affectedUrls: [hreflang.url] }, hreflang.detail);
    }
    if (data.issues.orphanPages.urls.length) {
      issue(part, run, { ruleId: "crawl.orphan-pages", category: "crawl", title: "Potential orphan pages",
        affectedCount: data.summary.orphanPagesCount, affectedUrls: data.issues.orphanPages.urls,
        confidence: data.issues.orphanPages.isPartialWarning ? "low" : "unknown" });
    }
    if (data.meta.partialCrawl) part.notes.push("The source reports a partial crawl.");
    return run;
  },

  cwv(input) {
    const data = CwvTraceOutputSchema.parse(input.data);
    const run = begin(input, data.labMetrics.lcpMs === null || data.labMetrics.fcpMs === null ? "partial" : "unknown",
      { url: data.url, device: data.device, network: data.throttling.network, cpuSlowdown: data.throttling.cpuSlowdown });
    const part = section(run, "cwv", "Core Web Vitals");
    const lab: Observation[] = [
      ["lab.lcp", "Lab LCP", "ms", data.labMetrics.lcpMs],
      ["lab.cls", "Lab CLS", "unitless", data.labMetrics.cls],
      ["lab.inp", "Lab INP", "ms", data.labMetrics.inpMs],
      ["lab.fcp", "Lab FCP", "ms", data.labMetrics.fcpMs],
      ["lab.ttfb", "Lab TTFB", "ms", data.labMetrics.ttfbMs],
    ];
    part.metrics = lab.map(value => metric(run.source, "cdp-lab", value));
    if (data.cruxFieldData) {
      const { scope, formFactor, p75 } = data.cruxFieldData;
      const target = scope === "url" ? data.url : new URL(data.url).origin;
      const field: Observation[] = [
        ["crux.lcp", "CrUX p75 LCP", "ms", p75.lcpMs],
        ["crux.cls", "CrUX p75 CLS", "unitless", p75.cls],
        ["crux.inp", "CrUX p75 INP", "ms", p75.inpMs],
        ["crux.ttfb", "CrUX p75 TTFB", "ms", p75.ttfbMs],
      ];
      part.metrics.push(...field.map(value => metric(run.source, "crux", value, { scope, formFactor, target },
        { observedAt: null, window: null })));
      part.notes.push("The CrUX source result omits its collection dates.");
    } else {
      part.notes.push("CrUX field data is unavailable in this result.");
    }
    return run;
  },

  gsc(input) {
    if (input.data && typeof input.data === "object" && "gscAuditId" in input.data) {
      const data = GscAuditSourceSchema.parse(input.data);
      const run = begin(input, "unknown", { property: data.siteUrl }, input.observedAt ?? data.generatedAt);
      const part = section(run, "gsc", "Search Console audit");
      const values: Observation[] = [
        ["gsc.inspections", "URL inspection results", "count", data.summary.urlsInspected],
        ["gsc.not-indexed", "Reported URLs outside the index", "count", data.summary.notIndexedUrlsCount],
        ["gsc.invalid-groups", "Invalid rich result groups", "count", data.summary.invalidItemGroupsCount],
      ];
      part.metrics = values.map(value => metric(run.source, "gsc", value));
      if (data.sourcesUsed.length) part.notes.push(`Input sources: ${data.sourcesUsed.join(", ")}`);
      for (const group of data.notIndexedGroups) {
        issue(part, run, { ruleId: "gsc.indexing", category: "indexing", title: group.coverageState,
          affectedCount: group.count, affectedUrls: group.sampleUrls, recommendedAction: group.remediation.fixSteps.join(" ") || null },
          group.remediation.rootCauseSummary);
      }
      for (const group of data.invalidItemGroups) {
        issue(part, run, { ruleId: "gsc.rich-results", category: "rich results", title: group.issueMessage,
          severity: group.severity === "ERROR" ? "critical" : group.severity === "WARNING" ? "warning" : "unknown",
          affectedCount: group.count, affectedUrls: group.sampleUrls, recommendedAction: group.remediation.fixSteps.join(" ") || null },
          group.richResultType);
      }
      return run;
    }
    const data = GscInspectUrlsOutputSchema.parse(input.data);
    const failures = data.results.filter(item => item.error);
    const coverage = !data.results.length || failures.length === data.results.length ? "unavailable" : failures.length ? "partial" : "complete";
    const run = begin(input, coverage, { property: data.siteUrl });
    const part = section(run, "gsc", "Search Console URL inspection");
    part.metrics.push(metric(run.source, "gsc", ["gsc.inspections", "URL inspection results", "count", data.inspectedCount]));
    for (const item of data.results) {
      if (item.error) {
        run.runtimeErrors.push({ sourceRunId: input.id, message: "URL inspection failed.", subject: item.url });
      } else {
        part.notes.push(`${item.url} — ${item.indexVerdict}: ${item.coverageState}`);
      }
    }
    return run;
  },

  rank(input) {
    const data = RankCheckOutputSchema.parse(input.data);
    const run = begin(input, !data.results.length ? "unavailable" : data.runtimeErrors.length ? "partial" : "complete",
      { domain: data.domain, provider: data.providerUsed, country: data.country, language: data.lang, device: data.device,
        ...(data.location ? { location: data.location } : {}) }, input.observedAt ?? data.checkedAt);
    const isGsc = data.providerUsed === "gsc";
    const part = section(run, "rank", isGsc ? "GSC search position" : "Live search position");
    if (isGsc) part.notes.push("Average position is derived from Search Console.");
    if (data.dryRun) part.notes.push("Dry run. No new live positions were requested.");
    for (const item of data.results) {
      if (item.provider !== data.providerUsed) throw new Error("Rank result provider differs from the run provider.");
      if ((isGsc && item.liveSerpPosition !== null) || (!isGsc && item.gscAvgPosition !== null)) {
        throw new Error("Rank observation does not match its provider.");
      }
      const scope = { ...run.source.scope, keyword: item.keyword, fromCache: item.fromCache, ...(item.url ? { url: item.url } : {}) };
      const observation: Observation = isGsc
        ? ["rank.gsc-position", "GSC average position", "position", item.gscAvgPosition]
        : ["rank.live-position", "Live SERP position", "position", item.liveSerpPosition];
      const time = { observedAt: isGsc || item.fromCache ? null : run.source.observedAt, window: run.source.window };
      part.metrics.push(metric(run.source, item.provider, observation, scope, time));
      if (isGsc) {
        const values: Observation[] = [
          ["rank.gsc-clicks", "GSC clicks", "count", item.clicks],
          ["rank.gsc-impressions", "GSC impressions", "count", item.impressions],
          ["rank.gsc-ctr", "GSC click-through rate", "ratio", item.impressions === 0 ? null : item.ctr],
        ];
        part.metrics.push(...values.map(value => metric(run.source, "gsc", value, scope, time)));
      } else if (item.serpFeatures?.aiOverviewPresent) {
        part.notes.push(`AI Overview observed for “${item.keyword}”. Target citation: ${item.serpFeatures.aiOverviewCited ? "observed" : "not reported"}.`);
      }
    }
    run.runtimeErrors = data.runtimeErrors.map(error => ({
      sourceRunId: input.id,
      message: error.statusCode ? `Rank check failed (HTTP ${error.statusCode}).` : "Rank check failed.",
      subject: error.keyword,
    }));
    return run;
  },

  comparison(input) {
    const data = CompareAuditsOutputSchema.parse(input.data);
    const context = ComparisonContextSchema.optional().parse(input.comparison);
    if (context && (context.baseline.auditId !== data.baselineAuditId || context.target.auditId !== data.targetAuditId)) {
      throw new Error("Comparison context identifiers differ from the source comparison.");
    }
    const samePage = data.urls.samePage && data.urls.baseline === data.urls.target;
    const equivalent = context && samePage && (["engineVersion", "mode", "device", "settingsId"] as const)
      .every(key => context.baseline[key] === context.target[key]);
    const run = begin(input, "unknown", { baselineAuditId: data.baselineAuditId, targetAuditId: data.targetAuditId,
      baselineUrl: data.urls.baseline, targetUrl: data.urls.target, samePage });
    const part = section(run, "comparison", "Audit comparison");
    if (!samePage) part.notes.push("The source runs target different pages. Fix verification is unavailable.");
    else if (!context) part.notes.push("Run settings are absent from this source. Comparability is unverified.");
    else if (!equivalent) part.notes.push("The supplied run settings differ. Fix verification is unavailable.");
    else part.notes.push("Run settings match. Issue changes require rule coverage from both runs.");
    for (const [category, pair] of Object.entries(data.scoreDeltas)) {
      part.metrics.push(
        metric(run.source, "audit-comparator", [`compare.${category}.baseline`, `${category} baseline score`, "score-100", pair.baseline],
          { auditId: data.baselineAuditId, url: data.urls.baseline }, { observedAt: null, window: null }),
        metric(run.source, "audit-comparator", [`compare.${category}.target`, `${category} target score`, "score-100", pair.target],
          { auditId: data.targetAuditId, url: data.urls.target }, { observedAt: null, window: null }),
      );
      if (equivalent && pair.baseline !== null && pair.target !== null) {
        part.metrics.push(metric(run.source, "audit-comparator",
          [`compare.${category}.delta`, `${category} score change`, "points", pair.target - pair.baseline]));
      }
    }
    if (equivalent) {
      const before = new Set(context.baseline.assessedRules);
      const after = new Set(context.target.assessedRules);
      const buckets = { fixed: data.fixed, regressed: data.regressed, changed: data.changed } as const;
      for (const status of ["fixed", "regressed", "changed"] as const) {
        for (const entry of buckets[status]) {
          if (!before.has(entry.issueId) || !after.has(entry.issueId)) continue;
          issue(part, run, { ruleId: entry.issueId, category: entry.category, title: entry.title, status,
            severity: entry.targetSeverity ?? entry.baselineSeverity ?? "unknown",
            affectedUrls: [data.urls.target], affectedCount: entry.targetCount },
          `Recorded occurrences: ${entry.baselineCount} before and ${entry.targetCount} after.`);
        }
      }
    }
    return run;
  },

  content(input) {
    const data = ContentScoreOutputSchema.parse(input.data);
    const run = begin(input, "unknown", {});
    addContent(run, data);
    return run;
  },
};

export function buildReportDocument(
  metadata: Pick<ReportDocument, "id" | "type" | "project" | "branding" | "generatedAt" | "scope">,
  inputs: readonly ReportInput[],
): ReportDocument {
  const runs = inputs.map(input => {
    if (!Object.hasOwn(adapters, input.engine)) throw new Error("Unsupported report source engine.");
    return adapters[input.engine](input);
  });
  const sources = runs.map(run => run.source);
  const sections = runs.flatMap(run => run.sections);
  const states = new Set(sources.map(source => source.coverage));
  return ReportDocumentSchema.parse({
    ...metadata, version: 1, sources, sections,
    coverage: states.size === 1 ? sources[0]?.coverage : "partial",
    evidence: runs.flatMap(run => run.evidence),
    runtimeErrors: runs.flatMap(run => run.runtimeErrors),
    recommendations: sections.flatMap(part => part.issues.flatMap(item => item.recommendedAction
      ? [{ issueRuleId: item.ruleId, sourceRunId: part.sourceRunId, action: item.recommendedAction }] : [])),
  });
}
