import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getDefaultDataDir } from "../lighthouse/store.js";
import {
  CrawlAuditInputSchema,
  CrawlAuditOutputSchema,
  type CrawlAuditInput,
  type CrawlAuditOutput,
} from "../schemas/crawl.schema.js";
import { crawlSiteConcurrent, type CrawledPageRecord } from "./crawler.js";
import { loadSitemapUrls } from "./sitemap.js";
import { normalizeTargetUrl, normalizeUrlForGraph } from "./url-utils.js";

const HREFLANG_REGEX =
  /^(x-default|[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?)$/i;

function createCrawlId(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `crl_${date}_${crypto.randomBytes(3).toString("hex")}`;
}

function buildDuplicateGroups(
  pages: CrawledPageRecord[],
  picker: (p: CrawledPageRecord) => string | null,
  maxGroups: number,
  maxUrlsPerGroup: number
) {
  const map = new Map<string, Set<string>>();
  for (const p of pages) {
    if (!p.indexable || p.finalStatus !== 200) continue;
    const val = picker(p);
    if (!val) continue;
    const urls = map.get(val) ?? new Set<string>();
    urls.add(p.finalUrl ?? p.requestedUrl);
    map.set(val, urls);
  }

  const allGroups = Array.from(map.entries())
    .map(([value, urlSet]) => [value, Array.from(urlSet)] as const)
    .filter(([, urls]) => urls.length >= 2)
    .sort((a, b) => b[1].length - a[1].length);

  return {
    totalGroups: allGroups.length,
    groups: allGroups.slice(0, maxGroups).map(([value, urls]) => ({
      value: value.slice(0, 140),
      count: urls.length,
      urls: urls.slice(0, maxUrlsPerGroup),
    })),
  };
}

export async function runSeoCrawlAudit(
  rawInput: CrawlAuditInput,
  options?: { onProgress?: (message: string) => void }
): Promise<CrawlAuditOutput> {
  const input = CrawlAuditInputSchema.parse({
    ...rawInput,
    startUrl: normalizeTargetUrl(rawInput.startUrl),
  });
  const startedAt = Date.now();
  const crawlId = createCrawlId();

  const parsedStart = new URL(input.startUrl);
  const origin = parsedStart.origin;
  const normalizedHome = normalizeUrlForGraph(input.startUrl) ?? `${origin}/`;

  options?.onProgress?.(`Loading sitemap for ${origin}`);
  const sitemap = await loadSitemapUrls(origin, input.sitemapUrl);

  const targetCount = Math.min(
    sitemap.urls.length > 0 ? sitemap.urls.length : input.maxPages,
    input.maxPages
  );
  options?.onProgress?.(`Crawling up to ${targetCount} pages on ${origin}`);
  const pages = await crawlSiteConcurrent({
    origin,
    startUrl: input.startUrl,
    sitemapUrls: sitemap.urls,
    maxPages: input.maxPages,
    concurrency: input.concurrency,
    delayMs: input.delayMs,
    followInternalLinks: input.followInternalLinks,
    renderJs: input.renderJs,
  });

  options?.onProgress?.(`Analyzing ${pages.length} crawled pages`);
  const partialCrawl = sitemap.urls.length > input.maxPages;

  const pageByNormalized = new Map<string, CrawledPageRecord>();
  const inboundLinks = new Map<string, Set<string>>();

  for (const p of pages) {
    pageByNormalized.set(p.normalizedRequestedUrl, p);
    if (p.normalizedFinalUrl) {
      pageByNormalized.set(p.normalizedFinalUrl, p);
    }

    for (const target of p.internalLinks) {
      if (
        target === p.normalizedFinalUrl ||
        target === p.normalizedRequestedUrl
      ) {
        continue;
      }
      const sources = inboundLinks.get(target) ?? new Set<string>();
      sources.add(p.finalUrl ?? p.requestedUrl);
      inboundLinks.set(target, sources);
    }
  }

  const dupTitles = buildDuplicateGroups(
    pages,
    (p) => p.title,
    input.maxGroupsPerIssue,
    input.maxUrlsPerGroup
  );
  const dupDescs = buildDuplicateGroups(
    pages,
    (p) => p.metaDescription,
    input.maxGroupsPerIssue,
    input.maxUrlsPerGroup
  );
  const dupH1s = buildDuplicateGroups(
    pages,
    (p) => p.h1,
    input.maxGroupsPerIssue,
    input.maxUrlsPerGroup
  );

  const orphanUrls: string[] = [];
  for (const p of pages) {
    if (!p.fromSitemap || p.finalStatus !== 200) continue;
    const key = p.normalizedFinalUrl ?? p.normalizedRequestedUrl;
    if (key === normalizedHome || key === `${origin}/`) continue;

    const inCount = inboundLinks.get(key)?.size ?? 0;
    if (inCount === 0) {
      orphanUrls.push(p.finalUrl ?? p.requestedUrl);
    }
  }

  const redirectIssues: CrawlAuditOutput["issues"]["redirectIssues"] = [];
  const brokenPages: CrawlAuditOutput["issues"]["brokenPages"] = [];

  for (const p of pages) {
    if (p.loopDetected) {
      redirectIssues.push({
        startUrl: p.requestedUrl,
        kind: "loop",
        hopCount: p.hops.length,
        hops: p.hops,
        finalUrl: p.finalUrl,
      });
    } else if (p.maxHopsExceeded) {
      redirectIssues.push({
        startUrl: p.requestedUrl,
        kind: "max_hops_exceeded",
        hopCount: p.hops.length,
        hops: p.hops,
        finalUrl: null,
      });
    } else if (p.hops.length >= 2) {
      redirectIssues.push({
        startUrl: p.requestedUrl,
        kind: "chain",
        hopCount: p.hops.length,
        hops: p.hops,
        finalUrl: p.finalUrl,
      });
    }

    if (p.error || (p.finalStatus !== null && p.finalStatus >= 400)) {
      const linkedFrom = Array.from(
        inboundLinks.get(p.normalizedRequestedUrl) ?? []
      ).slice(0, 3);
      brokenPages.push({
        url: p.requestedUrl,
        status: p.finalStatus,
        ...(p.error ? { error: p.error } : {}),
        linkedFromSample: linkedFrom,
      });
    }
  }

  const hreflangIssues: CrawlAuditOutput["issues"]["hreflangIssues"] = [];

  for (const p of pages) {
    if (p.finalStatus !== 200 || p.hreflangs.length === 0) continue;
    const selfNorm = p.normalizedFinalUrl ?? p.normalizedRequestedUrl;
    const selfUrl = p.finalUrl ?? p.requestedUrl;

    let hasSelfRef = false;
    let selfHreflangCode: string | null = null;

    for (const h of p.hreflangs) {
      if (!HREFLANG_REGEX.test(h.hreflang)) {
        hreflangIssues.push({
          url: selfUrl,
          kind: "invalid_code",
          hreflang: h.hreflang || "(empty)",
          targetUrl: h.href || null,
          detail: `Hreflang code "${h.hreflang}" does not match BCP-47 / ISO 639-1.`,
        });
      }

      if (h.normalizedHref === selfNorm) {
        hasSelfRef = true;
        if (h.hreflang && h.hreflang.toLowerCase() !== "x-default") {
          selfHreflangCode = h.hreflang;
        }
        continue;
      }

      if (!h.normalizedHref) {
        hreflangIssues.push({
          url: selfUrl,
          kind: "target_error",
          hreflang: h.hreflang,
          targetUrl: h.href || null,
          detail: "Hreflang href attribute is empty or not a valid URL.",
        });
        continue;
      }

      const targetPage = pageByNormalized.get(h.normalizedHref);
      if (!targetPage) continue;

      if (targetPage.finalStatus !== 200 || targetPage.hops.length > 0) {
        hreflangIssues.push({
          url: selfUrl,
          kind: "target_error",
          hreflang: h.hreflang,
          targetUrl: h.href,
          detail: `Hreflang target returned status ${targetPage.finalStatus ?? "error"} or redirected (${targetPage.hops.length} hop).`,
        });
        continue;
      }

      const hasReturnLink = targetPage.hreflangs.some(
        (back) => back.normalizedHref === selfNorm
      );
      if (!hasReturnLink) {
        hreflangIssues.push({
          url: selfUrl,
          kind: "missing_return_link",
          hreflang: h.hreflang,
          targetUrl: h.href,
          detail: `Target page ${h.href} does not declare a reciprocal hreflang link back to ${selfUrl}.`,
        });
      }
    }

    if (!hasSelfRef) {
      hreflangIssues.push({
        url: selfUrl,
        kind: "missing_self_reference",
        hreflang: "self",
        targetUrl: selfUrl,
        detail: "Page declares hreflang tags but is missing a self-referencing entry.",
      });
    }

    if (selfHreflangCode && p.htmlLang) {
      const expectedPrimary = selfHreflangCode.split(/[-_]/)[0]?.toLowerCase();
      const actualPrimary = p.htmlLang.split(/[-_]/)[0]?.toLowerCase();
      if (expectedPrimary && actualPrimary && actualPrimary !== expectedPrimary) {
        hreflangIssues.push({
          url: selfUrl,
          kind: "html_lang_mismatch",
          hreflang: selfHreflangCode,
          targetUrl: selfUrl,
          detail: `<html lang="${p.htmlLang}"> disagrees with self-referencing hreflang="${selfHreflangCode}".`,
        });
      }
    }
  }

  let artifactPath: string | undefined;
  if (input.saveReport) {
    const dir = input.outputDir ?? path.join(getDefaultDataDir(), "crawls");
    await fs.mkdir(dir, { recursive: true });
    artifactPath = path.join(dir, `${crawlId}.json`);
    await fs.writeFile(
      artifactPath,
      JSON.stringify({ crawlId, sitemap, pages }, null, 2),
      "utf-8"
    );
  }

  const indexablePages = pages.filter(
    (p) => p.indexable && p.finalStatus === 200
  ).length;
  const queryParamUrlsCount = pages.filter((p) =>
    (p.finalUrl ?? p.requestedUrl).includes("?")
  ).length;

  const output: CrawlAuditOutput = {
    crawlId,
    meta: {
      origin,
      sitemapSources: sitemap.sitemapSources,
      totalUrlsInSitemap: sitemap.urls.length,
      pagesCrawled: pages.length,
      indexablePages,
      partialCrawl,
      ...(input.renderJs ? { renderedWithJs: true } : {}),
      durationMs: Date.now() - startedAt,
    },
    summary: {
      duplicateTitleGroups: dupTitles.totalGroups,
      duplicateDescriptionGroups: dupDescs.totalGroups,
      duplicateH1Groups: dupH1s.totalGroups,
      orphanPagesCount: orphanUrls.length,
      redirectIssuesCount: redirectIssues.length,
      brokenPagesCount: brokenPages.length,
      hreflangIssuesCount: hreflangIssues.length,
      queryParamUrlsCount,
    },
    issues: {
      duplicates: {
        titles: dupTitles.groups,
        descriptions: dupDescs.groups,
        h1s: dupH1s.groups,
      },
      orphanPages: {
        isPartialWarning: partialCrawl,
        urls: orphanUrls.slice(0, input.maxGroupsPerIssue * 2),
      },
      redirectIssues: redirectIssues.slice(0, input.maxGroupsPerIssue),
      brokenPages: brokenPages.slice(0, input.maxGroupsPerIssue),
      hreflangIssues: hreflangIssues.slice(0, input.maxGroupsPerIssue * 2),
    },
    ...(artifactPath ? { artifactPath } : {}),
  };

  return CrawlAuditOutputSchema.parse(output);
}
