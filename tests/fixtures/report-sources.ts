import type { ReportInput } from "../../src/reports/adapters.js";
import type { ReportDocument } from "../../src/reports/document.js";
import { SeoAuditOutputSchema } from "../../src/schemas/audit.schema.js";
import { CrawlAuditOutputSchema } from "../../src/schemas/crawl.schema.js";
import { CompareAuditsOutputSchema, CwvTraceOutputSchema } from "../../src/schemas/extended.schema.js";
import { GscInspectUrlsOutputSchema } from "../../src/schemas/gsc.schema.js";
import { RankCheckOutputSchema } from "../../src/schemas/rank.schema.js";

export const site = "https://example.test/";
export const observedAt = "2026-12-01T12:00:00.000Z";

export const audit = SeoAuditOutputSchema.parse({
  auditId: "aud_20261201_a1b2c3",
  meta: { finalUrl: site, mode: "navigation", device: "mobile", httpStatus: 200, redirectHops: 0, durationMs: 900 },
  scores: { seo: 75, a11y: null },
  stats: { passed: 10, critical: 1, warning: 0, errors: 1 },
  issues: [{ issueId: "document-title", category: "seo", severity: "critical", weight: 5,
    title: "Missing page title", affectedCount: 1, fix: "Add a descriptive title.", inspectable: false }],
  runtimeErrors: [{ issueId: "accessibility", category: "a11y", reason: "fixture", message: "Accessibility assessment unavailable." }],
});

export const crawl = CrawlAuditOutputSchema.parse({
  crawlId: "crawl_20261201_a1b2c3",
  meta: { origin: "https://example.test", sitemapSources: [], totalUrlsInSitemap: 0,
    pagesCrawled: 2, indexablePages: 1, partialCrawl: true, durationMs: 240 },
  summary: { duplicateTitleGroups: 0, duplicateDescriptionGroups: 0, duplicateH1Groups: 0,
    orphanPagesCount: 0, redirectIssuesCount: 0, brokenPagesCount: 1, hreflangIssuesCount: 0 },
  issues: {
    duplicates: { titles: [], descriptions: [], h1s: [] },
    orphanPages: { isPartialWarning: true, urls: [] },
    redirectIssues: [],
    brokenPages: [{ url: site + "unreachable", status: null, error: "Timeout", linkedFromSample: [site] }],
    hreflangIssues: [],
  },
});

export const cwv = CwvTraceOutputSchema.parse({
  url: site,
  device: "mobile",
  throttling: { network: "slow-4g", cpuSlowdown: 4 },
  labMetrics: { ttfbMs: 210, fcpMs: null, lcpMs: 2100, cls: 0, longTasksCount: 0, tbtApproxMs: 0,
    ratings: { ttfb: "good", lcp: "good", cls: "good" } },
  lcpBreakdown: null,
  clsCulprits: [],
  renderBlockingResources: [],
  cruxFieldData: { scope: "origin", formFactor: "PHONE", p75: { lcpMs: 2600, cls: 0.12, inpMs: null, ttfbMs: 630 } },
});

const inspection = {
  url: site, fromCache: false, indexVerdict: "PASS", coverageState: "Submitted and indexed",
  robotsTxtState: null, indexingState: null, pageFetchState: null, googleCanonical: null,
  userCanonical: null, lastCrawlTime: null, richResultsVerdict: null, richResultsIssues: [],
};

export const gsc = GscInspectUrlsOutputSchema.parse({
  siteUrl: "sc-domain:example.test", inspectedCount: 2, cacheHits: 0,
  quota: { usedToday: 1, dailyLimit: 2000, remainingToday: 1999 },
  results: [inspection, { ...inspection, url: site + "missing", indexVerdict: "ERROR",
    coverageState: "UNKNOWN", error: "Inspection unavailable." }],
});

const rankBase = {
  domain: "example.test", checkedAt: observedAt, country: "us", lang: "en", location: null,
  device: "mobile", dryRun: false, estimatedCredits: 0, cacheHits: 0, liveQueriesExecuted: 0,
  snapshotPath: null, runtimeErrors: [],
};

export const rankGsc = RankCheckOutputSchema.parse({
  ...rankBase, providerUsed: "gsc",
  results: [{ keyword: "sample item", provider: "gsc", gscAvgPosition: 4.25, clicks: 0, impressions: 9, ctr: 0 }],
});

export const rankLive = RankCheckOutputSchema.parse({
  ...rankBase, providerUsed: "serper", estimatedCredits: 2, liveQueriesExecuted: 1,
  results: [{ keyword: "sample item", provider: "serper", liveSerpPosition: 3, url: site,
    serpFeatures: { aiOverviewPresent: true, aiOverviewCited: true } },
  { keyword: "unranked item", provider: "serper", liveSerpPosition: null }],
  runtimeErrors: [{ keyword: "missing item", provider: "serper", statusCode: 429, message: "Rate limited." }],
});

export const comparison = CompareAuditsOutputSchema.parse({
  baselineAuditId: audit.auditId, targetAuditId: "aud_20261202_d4e5f6",
  urls: { baseline: site, target: site, samePage: true },
  verdict: "improved",
  scoreDeltas: { seo: { baseline: 75, target: 95, delta: 20 }, a11y: { baseline: null, target: 80, delta: null } },
  summary: { fixedCount: 1, regressedCount: 0, improvedCount: 0, worsenedCount: 0, unchangedCount: 0 },
  fixed: [{ issueId: "document-title", category: "seo", title: "Missing page title",
    baselineSeverity: "critical", targetSeverity: null, baselineCount: 1, targetCount: 0, countDelta: -1 }],
  regressed: [], changed: [],
});

export const metadata = {
  id: "example-technical",
  type: "technical-audit",
  project: { id: null, site, name: "Sample project" },
  generatedAt: observedAt,
  scope: { targets: [site], window: null },
} satisfies Pick<ReportDocument, "id" | "type" | "project" | "generatedAt" | "scope">;

export const inputs = [
  { engine: "audit", id: audit.auditId, data: audit, observedAt },
  { engine: "crawl", id: crawl.crawlId, data: crawl },
  { engine: "cwv", id: "cwv-1", data: cwv, observedAt },
  { engine: "gsc", id: "gsc-1", data: gsc },
  { engine: "rank", id: "rank-gsc", data: rankGsc },
  { engine: "rank", id: "rank-live", data: rankLive },
  { engine: "comparison", id: "comparison-1", data: comparison },
] satisfies ReportInput[];
