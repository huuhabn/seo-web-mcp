import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { loadSitemapUrls } from "../crawl/sitemap.js";
import { getDefaultDataDir } from "../lighthouse/store.js";
import {
  GscAuditIssuesInputSchema,
  GscInspectUrlsInputSchema,
  GscInspectUrlsOutputSchema,
  GscSitemapsInputSchema,
  type GscAuditIssuesInput,
  type GscInspectUrlsInput,
  type GscInspectUrlsOutput,
  type GscSitemapsInput,
  type GscUrlInspectionItem,
} from "../schemas/gsc.schema.js";
import { getGscAccessToken, resolveGscSiteUrl } from "./auth.js";
import { loadGscExportCsvFile } from "./csv-parser.js";
import {
  consumeGscInspectionQuota,
  getGscQuotaSnapshot,
  readDailyGscCache,
  writeDailyGscCache,
} from "./quota.js";
import {
  mapCoverageStateToRemediation,
  mapRichResultIssueToRemediation,
  type GscRemediationPlaybook,
} from "./remediation.js";

const GSC_INSPECT_ENDPOINT =
  "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const GSC_WEBMASTERS_BASE = "https://www.googleapis.com/webmasters/v3/sites";

interface RawInspectionResponse {
  inspectionResult?: {
    indexStatusResult?: {
      verdict?: string;
      coverageState?: string;
      robotsTxtState?: string;
      indexingState?: string;
      pageFetchState?: string;
      googleCanonical?: string;
      userCanonical?: string;
      lastCrawlTime?: string;
    };
    richResultsResult?: {
      verdict?: string;
      detectedItems?: Array<{
        richResultType?: string;
        items?: Array<{
          name?: string;
          issues?: Array<{
            issueMessage?: string;
            severity?: "ERROR" | "WARNING" | "SEVERITY_UNSPECIFIED";
          }>;
        }>;
      }>;
    };
  };
}

export interface SearchAnalyticsRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

interface SearchAnalyticsResponse {
  rows?: SearchAnalyticsRow[];
}

interface SitemapsListResponse {
  sitemap?: Array<{
    path?: string;
    lastSubmitted?: string;
    isPending?: boolean;
    isSitemapsIndex?: boolean;
    warnings?: string | number;
    errors?: string | number;
    contents?: Array<{
      type?: string;
      submitted?: string | number;
      indexed?: string | number;
    }>;
  }>;
}

async function gscApiFetch<T>(
  url: string,
  init: RequestInit = {},
  readOnly = true
): Promise<T> {
  let token = await getGscAccessToken(readOnly);
  const doFetch = (bearer: string) =>
    fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
    });

  let res = await doFetch(token);
  if (res.status === 401) {
    await res.body?.cancel().catch(() => undefined);
    try {
      token = await getGscAccessToken(readOnly, true);
      res = await doFetch(token);
    } catch {
      // Fall through to standard 401 error reporting if refresh is unavailable
    }
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`GSC API HTTP ${res.status} on ${url}: ${txt.slice(0, 260)}`);
  }
  if (res.status === 204) {
    return {} as T;
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

function parseInspectionPayload(
  url: string,
  raw: RawInspectionResponse
): GscUrlInspectionItem {
  const idx = raw.inspectionResult?.indexStatusResult;
  const rr = raw.inspectionResult?.richResultsResult;
  const richResultsIssues: GscUrlInspectionItem["richResultsIssues"] = [];

  for (const detected of rr?.detectedItems ?? []) {
    const type = detected.richResultType ?? "UnknownRichResult";
    for (const item of detected.items ?? []) {
      for (const issue of item.issues ?? []) {
        richResultsIssues.push({
          richResultType: type,
          severity: issue.severity ?? "SEVERITY_UNSPECIFIED",
          issueMessage: issue.issueMessage ?? "Unspecified rich result issue",
        });
      }
    }
  }

  return {
    url,
    fromCache: false,
    indexVerdict: idx?.verdict ?? "VERDICT_UNSPECIFIED",
    coverageState: idx?.coverageState ?? "Unknown",
    robotsTxtState: idx?.robotsTxtState ?? null,
    indexingState: idx?.indexingState ?? null,
    pageFetchState: idx?.pageFetchState ?? null,
    googleCanonical: idx?.googleCanonical ?? null,
    userCanonical: idx?.userCanonical ?? null,
    lastCrawlTime: idx?.lastCrawlTime ?? null,
    richResultsVerdict: rr?.verdict ?? null,
    richResultsIssues,
  };
}

export async function runGscInspectUrls(
  rawInput: GscInspectUrlsInput,
  baseDir?: string
): Promise<GscInspectUrlsOutput> {
  const input = GscInspectUrlsInputSchema.parse(rawInput);
  const siteUrl = resolveGscSiteUrl(input.siteUrl);

  const uniqueUrls = Array.from(new Set(input.urls));
  const results: GscUrlInspectionItem[] = new Array(uniqueUrls.length);
  let cacheHits = 0;
  let cursor = 0;

  async function worker() {
    while (true) {
      const i = cursor++;
      const targetUrl = uniqueUrls[i];
      if (!targetUrl) break;

      if (!input.bypassCache) {
        const cached = await readDailyGscCache(siteUrl, targetUrl, baseDir);
        if (cached) {
          cacheHits += 1;
          results[i] = cached;
          continue;
        }
      }

      try {
        await consumeGscInspectionQuota(siteUrl, baseDir);
        const raw = await gscApiFetch<RawInspectionResponse>(
          GSC_INSPECT_ENDPOINT,
          {
            method: "POST",
            body: JSON.stringify({
              inspectionUrl: targetUrl,
              siteUrl,
              languageCode: input.languageCode,
            }),
          },
          true
        );
        const parsed = parseInspectionPayload(targetUrl, raw);
        await writeDailyGscCache(siteUrl, parsed, baseDir);
        results[i] = parsed;
      } catch (err) {
        results[i] = {
          url: targetUrl,
          fromCache: false,
          indexVerdict: "ERROR",
          coverageState: "INSPECTION_ERROR",
          robotsTxtState: null,
          indexingState: null,
          pageFetchState: null,
          googleCanonical: null,
          userCanonical: null,
          lastCrawlTime: null,
          richResultsVerdict: null,
          richResultsIssues: [],
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  }

  const workerCount = Math.min(input.concurrency, uniqueUrls.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const quota = await getGscQuotaSnapshot(siteUrl, baseDir);

  return GscInspectUrlsOutputSchema.parse({
    siteUrl,
    inspectedCount: results.length,
    cacheHits,
    quota,
    results,
  });
}

export async function runGscSitemaps(rawInput: GscSitemapsInput) {
  const input = GscSitemapsInputSchema.parse(rawInput);
  const siteUrl = resolveGscSiteUrl(input.siteUrl);
  const encodedSite = encodeURIComponent(siteUrl);

  if (input.action === "list") {
    const data = await gscApiFetch<SitemapsListResponse>(
      `${GSC_WEBMASTERS_BASE}/${encodedSite}/sitemaps`,
      { method: "GET" },
      true
    );
    const sitemaps = (data.sitemap ?? []).map((s) => {
      const submittedTotal = (s.contents ?? []).reduce(
        (sum, c) => sum + Number(c.submitted ?? 0),
        0
      );
      const indexedTotal = (s.contents ?? []).reduce(
        (sum, c) => sum + Number(c.indexed ?? 0),
        0
      );
      return {
        path: s.path ?? "",
        lastSubmitted: s.lastSubmitted ?? null,
        isPending: Boolean(s.isPending),
        isSitemapsIndex: Boolean(s.isSitemapsIndex),
        warnings: Number(s.warnings ?? 0),
        errors: Number(s.errors ?? 0),
        submittedTotal,
        indexedTotal,
        unindexedGap: Math.max(0, submittedTotal - indexedTotal),
      };
    });
    return { siteUrl, action: "list", count: sitemaps.length, sitemaps };
  }

  if (!input.feedpath) {
    throw new Error(`feedpath is required for action="${input.action}".`);
  }
  const encodedFeed = encodeURIComponent(input.feedpath);

  if (input.action === "get") {
    const data = await gscApiFetch<Record<string, unknown>>(
      `${GSC_WEBMASTERS_BASE}/${encodedSite}/sitemaps/${encodedFeed}`,
      { method: "GET" },
      true
    );
    return { siteUrl, action: "get", feedpath: input.feedpath, sitemap: data };
  }

  // submit
  await gscApiFetch<Record<string, unknown>>(
    `${GSC_WEBMASTERS_BASE}/${encodedSite}/sitemaps/${encodedFeed}`,
    { method: "PUT" },
    false
  );
  return {
    siteUrl,
    action: "submit",
    feedpath: input.feedpath,
    submitted: true,
    note: "Sitemap re-submitted to Google Search Console. Google processes sitemap updates asynchronously.",
  };
}

function formatDateOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export async function querySearchAnalytics(
  siteUrl: string,
  body: Record<string, unknown>
): Promise<SearchAnalyticsRow[]> {
  const encodedSite = encodeURIComponent(siteUrl);
  const res = await gscApiFetch<SearchAnalyticsResponse>(
    `${GSC_WEBMASTERS_BASE}/${encodedSite}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify(body) },
    true
  );
  return res.rows ?? [];
}

function deriveOriginFromSiteUrl(siteUrl: string): string | null {
  if (siteUrl.startsWith("sc-domain:")) {
    return `https://${siteUrl.slice("sc-domain:".length)}`;
  }
  try {
    return new URL(siteUrl).origin;
  } catch {
    return null;
  }
}

export interface GscAuditReport {
  gscAuditId: string;
  siteUrl: string;
  generatedAt: string;
  sourcesUsed: string[];
  quota: { usedToday: number; dailyLimit: number; remainingToday: number };
  summary: {
    urlsInspected: number;
    notIndexedUrlsCount: number;
    notIndexedGroupsCount: number;
    invalidItemGroupsCount: number;
    trafficDropsCount: number;
    cannibalizationQueriesCount: number;
  };
  notIndexedGroups: Array<{
    coverageState: string;
    count: number;
    sampleUrls: string[];
    totalImpressions: number;
    remediation: GscRemediationPlaybook;
  }>;
  invalidItemGroups: Array<{
    richResultType: string;
    severity: "ERROR" | "WARNING" | "SEVERITY_UNSPECIFIED";
    issueMessage: string;
    count: number;
    sampleUrls: string[];
    totalImpressions: number;
    remediation: GscRemediationPlaybook;
  }>;
  trafficDrops: Array<{
    url: string;
    previousClicks: number;
    recentClicks: number;
    clicksDeltaPct: number;
    recentImpressions: number;
  }>;
  cannibalization: Array<{
    query: string;
    urls: Array<{ url: string; clicks: number; impressions: number; position: number }>;
  }>;
  note: string;
  artifactPath?: string;
}

export async function runGscAuditIssues(
  rawInput: GscAuditIssuesInput,
  baseDir?: string
): Promise<GscAuditReport> {
  const input = GscAuditIssuesInputSchema.parse(rawInput);
  const siteUrl = resolveGscSiteUrl(input.siteUrl);
  const sourcesUsed: string[] = [];
  const candidateUrls: string[] = [];
  const impressionsByUrl = new Map<string, number>();

  // Source 1: GSC Web UI CSV export
  if (input.gscCsvPath && (input.source === "csv" || input.source === "auto")) {
    const csvRows = await loadGscExportCsvFile(input.gscCsvPath);
    sourcesUsed.push(`csv:${path.basename(input.gscCsvPath)} (${csvRows.length} urls)`);
    for (const r of csvRows) candidateUrls.push(r.url);
  } else if (input.source === "csv") {
    throw new Error("gscCsvPath is required when source='csv'.");
  }

  // Source 2: Search Analytics (top pages, 28d vs prev 28d drops, and keyword cannibalization)
  const trafficDrops: GscAuditReport["trafficDrops"] = [];
  const cannibalization: GscAuditReport["cannibalization"] = [];

  if (
    input.includeAnalyticsDrops ||
    input.source === "analytics" ||
    input.source === "auto"
  ) {
    try {
      const [recentPages, prevPages, queryPageRows] = await Promise.all([
        querySearchAnalytics(siteUrl, {
          startDate: formatDateOffset(30),
          endDate: formatDateOffset(2),
          dimensions: ["page"],
          rowLimit: 100,
        }),
        querySearchAnalytics(siteUrl, {
          startDate: formatDateOffset(58),
          endDate: formatDateOffset(31),
          dimensions: ["page"],
          rowLimit: 100,
        }),
        querySearchAnalytics(siteUrl, {
          startDate: formatDateOffset(30),
          endDate: formatDateOffset(2),
          dimensions: ["query", "page"],
          rowLimit: 250,
        }),
      ]);

      if (recentPages.length > 0 || prevPages.length > 0) {
        sourcesUsed.push(`analytics (${recentPages.length} recent pages)`);
      }

      const prevMap = new Map<string, { clicks: number; impressions: number }>();
      for (const r of prevPages) {
        const u = r.keys?.[0];
        if (!u) continue;
        prevMap.set(u, {
          clicks: Number(r.clicks ?? 0),
          impressions: Number(r.impressions ?? 0),
        });
      }

      const recentMap = new Map<string, { clicks: number; impressions: number }>();
      for (const r of recentPages) {
        const u = r.keys?.[0];
        if (!u) continue;
        const clicks = Number(r.clicks ?? 0);
        const impressions = Number(r.impressions ?? 0);
        recentMap.set(u, { clicks, impressions });
        impressionsByUrl.set(u, impressions);
      }

      // Detect significant traffic drops (>= 30% drop & prevClicks >= 10)
      for (const [url, prev] of prevMap.entries()) {
        const rec = recentMap.get(url) ?? { clicks: 0, impressions: 0 };
        if (prev.clicks >= 10 && rec.clicks < prev.clicks * 0.7) {
          const pct = Math.round(((rec.clicks - prev.clicks) / prev.clicks) * 100);
          trafficDrops.push({
            url,
            previousClicks: prev.clicks,
            recentClicks: rec.clicks,
            clicksDeltaPct: pct,
            recentImpressions: rec.impressions,
          });
        }
      }
      trafficDrops.sort((a, b) => a.clicksDeltaPct - b.clicksDeltaPct);

      // Prioritize dropping URLs first, then top impression URLs
      if (input.source === "analytics" || input.source === "auto") {
        for (const d of trafficDrops) candidateUrls.push(d.url);
        for (const r of recentPages) {
          if (r.keys?.[0]) candidateUrls.push(r.keys[0]);
        }
      }

      // Detect keyword cannibalization (same query >= 2 URLs each with >= 20 impressions)
      const byQuery = new Map<
        string,
        Array<{ url: string; clicks: number; impressions: number; position: number }>
      >();
      for (const r of queryPageRows) {
        const query = r.keys?.[0];
        const url = r.keys?.[1];
        const impressions = Number(r.impressions ?? 0);
        if (!query || !url || impressions < 20) continue;
        const list = byQuery.get(query) ?? [];
        list.push({
          url,
          clicks: Number(r.clicks ?? 0),
          impressions,
          position: Math.round(Number(r.position ?? 0) * 10) / 10,
        });
        byQuery.set(query, list);
      }
      for (const [query, urls] of byQuery.entries()) {
        if (urls.length >= 2) {
          cannibalization.push({
            query,
            urls: urls
              .sort((a, b) => b.impressions - a.impressions)
              .slice(0, 4),
          });
        }
      }
      cannibalization.sort(
        (a, b) =>
          (b.urls[0]?.impressions ?? 0) - (a.urls[0]?.impressions ?? 0)
      );
    } catch {
      // Analytics is optional when CSV or sitemap source is primary
    }
  }

  // Source 3: Sitemaps API + sitemap.xml discovery
  if (
    input.source === "sitemap" ||
    (input.source === "auto" && candidateUrls.length < input.maxInspectUrls)
  ) {
    try {
      const origin = deriveOriginFromSiteUrl(siteUrl);
      const smList = await runGscSitemaps({ siteUrl, action: "list" });
      const firstSitemap =
        "sitemaps" in smList && Array.isArray(smList.sitemaps)
          ? smList.sitemaps[0]?.path
          : undefined;
      if (origin) {
        const discovered = await loadSitemapUrls(origin, firstSitemap, 200);
        if (discovered.urls.length > 0) {
          sourcesUsed.push(`sitemap (${discovered.urls.length} urls)`);
          candidateUrls.push(...discovered.urls);
        }
      }
    } catch {
      // Sitemap discovery fallback is best-effort
    }
  }

  const urlsToInspect = Array.from(new Set(candidateUrls)).slice(
    0,
    input.maxInspectUrls
  );

  const inspection =
    urlsToInspect.length > 0
      ? await runGscInspectUrls(
          {
            siteUrl,
            urls: urlsToInspect,
            concurrency: input.concurrency,
            bypassCache: input.bypassCache,
            languageCode: "en-US",
          },
          baseDir
        )
      : {
          siteUrl,
          inspectedCount: 0,
          cacheHits: 0,
          quota: await getGscQuotaSnapshot(siteUrl, baseDir),
          results: [],
        };

  // Group 1: "Pages aren't indexed"
  const notIndexedMap = new Map<string, string[]>();
  let notIndexedUrlsCount = 0;

  // Group 2: "Items are invalid" (Rich Results ERROR/WARNING)
  const invalidMap = new Map<
    string,
    {
      richResultType: string;
      severity: "ERROR" | "WARNING" | "SEVERITY_UNSPECIFIED";
      issueMessage: string;
      urls: Set<string>;
    }
  >();

  for (const item of inspection.results) {
    if (item.indexVerdict !== "PASS" && item.indexVerdict !== "ERROR") {
      notIndexedUrlsCount += 1;
      const list = notIndexedMap.get(item.coverageState) ?? [];
      list.push(item.url);
      notIndexedMap.set(item.coverageState, list);
    }

    for (const issue of item.richResultsIssues) {
      const key = `${issue.richResultType}::${issue.severity}::${issue.issueMessage}`;
      let entry = invalidMap.get(key);
      if (!entry) {
        entry = {
          richResultType: issue.richResultType,
          severity: issue.severity,
          issueMessage: issue.issueMessage,
          urls: new Set(),
        };
        invalidMap.set(key, entry);
      }
      entry.urls.add(item.url);
    }
  }

  const notIndexedGroups = Array.from(notIndexedMap.entries())
    .map(([coverageState, urls]) => ({
      coverageState,
      count: urls.length,
      sampleUrls: urls.slice(0, 5),
      totalImpressions: urls.reduce(
        (sum, u) => sum + (impressionsByUrl.get(u) ?? 0),
        0
      ),
      remediation: mapCoverageStateToRemediation(coverageState),
    }))
    .sort((a, b) => b.totalImpressions - a.totalImpressions || b.count - a.count);

  const invalidItemGroups = Array.from(invalidMap.values())
    .map((entry) => {
      const urls = Array.from(entry.urls);
      return {
        richResultType: entry.richResultType,
        severity: entry.severity,
        issueMessage: entry.issueMessage,
        count: urls.length,
        sampleUrls: urls.slice(0, 5),
        totalImpressions: urls.reduce(
          (sum, u) => sum + (impressionsByUrl.get(u) ?? 0),
          0
        ),
        remediation: mapRichResultIssueToRemediation(
          entry.richResultType,
          entry.severity,
          entry.issueMessage
        ),
      };
    })
    .sort((a, b) => {
      if (a.severity === "ERROR" && b.severity !== "ERROR") return -1;
      if (b.severity === "ERROR" && a.severity !== "ERROR") return 1;
      return b.count - a.count;
    });

  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const gscAuditId = `gsc_${date}_${crypto.randomBytes(3).toString("hex")}`;

  const report: GscAuditReport = {
    gscAuditId,
    siteUrl,
    generatedAt: new Date().toISOString(),
    sourcesUsed,
    quota: inspection.quota,
    summary: {
      urlsInspected: inspection.inspectedCount,
      notIndexedUrlsCount,
      notIndexedGroupsCount: notIndexedGroups.length,
      invalidItemGroupsCount: invalidItemGroups.length,
      trafficDropsCount: trafficDrops.length,
      cannibalizationQueriesCount: cannibalization.length,
    },
    notIndexedGroups,
    invalidItemGroups,
    trafficDrops: trafficDrops.slice(0, 15),
    cannibalization: cannibalization.slice(0, 10),
    note:
      'GSC API does not expose a "Validate Fix" button or force instant re-indexing. After verifying fixes live with seo_lighthouse_audit + seo_compare_audits, click "Validate Fix" in GSC Web UI and re-check with seo_gsc_inspect_urls after 3-7 days.',
  };

  if (input.saveReport) {
    const dir = input.outputDir ?? path.join(getDefaultDataDir(), "gsc-audits");
    await fs.mkdir(dir, { recursive: true });
    const artifactPath = path.join(dir, `${gscAuditId}.json`);
    report.artifactPath = artifactPath;
    await fs.writeFile(artifactPath, JSON.stringify(report, null, 2), "utf-8");
  }

  return report;
}
