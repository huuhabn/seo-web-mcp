import * as cheerio from "cheerio";
import { browserPool } from "../browser/browser-pool.js";
import {
  fetchWithRedirectTrace,
  isLocalUrl,
  isSameOrigin,
  normalizeUrlForGraph,
  type RedirectHop,
} from "./url-utils.js";

export interface HreflangEntry {
  hreflang: string;
  href: string;
  normalizedHref: string | null;
}

export interface CrawledPageRecord {
  requestedUrl: string;
  normalizedRequestedUrl: string;
  finalUrl: string | null;
  normalizedFinalUrl: string | null;
  finalStatus: number | null;
  hops: RedirectHop[];
  loopDetected: boolean;
  maxHopsExceeded: boolean;
  error?: string;
  fromSitemap: boolean;
  indexable: boolean;
  canonicalUrl: string | null;
  title: string | null;
  metaDescription: string | null;
  h1: string | null;
  htmlLang: string | null;
  internalLinks: string[];
  hreflangs: HreflangEntry[];
}

function cleanText(raw: string): string | null {
  const normalized = raw.replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : null;
}

function parseHtmlSignals(
  html: string,
  pageUrl: string,
  origin: string,
  xRobotsTag: string
) {
  const $ = cheerio.load(html);

  const title = cleanText($("head > title").first().text());
  const metaDescription = cleanText(
    $('meta[name="description" i]').first().attr("content") ?? ""
  );
  const h1 = cleanText($("h1").first().text());
  const htmlLang = cleanText($("html").first().attr("lang") ?? "");

  const metaRobots = (
    $('meta[name="robots" i]').first().attr("content") ?? ""
  ).toLowerCase();
  const hasNoindex =
    metaRobots.includes("noindex") || xRobotsTag.includes("noindex");

  const rawCanonical = $('link[rel="canonical" i]').first().attr("href");
  const canonicalUrl = rawCanonical
    ? normalizeUrlForGraph(rawCanonical, pageUrl)
    : null;

  const normalizedSelf = normalizeUrlForGraph(pageUrl);
  const canonicalPointsElsewhere = Boolean(
    canonicalUrl && normalizedSelf && canonicalUrl !== normalizedSelf
  );

  const internalLinkSet = new Set<string>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (
      !href ||
      href.startsWith("#") ||
      href.startsWith("mailto:") ||
      href.startsWith("tel:") ||
      href.startsWith("javascript:")
    ) {
      return;
    }
    const normalized = normalizeUrlForGraph(href, pageUrl);
    if (normalized && isSameOrigin(normalized, origin)) {
      internalLinkSet.add(normalized);
    }
  });

  const hreflangs: HreflangEntry[] = [];
  $('link[rel="alternate" i][hreflang]').each((_, el) => {
    const hreflang = ($(el).attr("hreflang") ?? "").trim();
    const rawHref = ($(el).attr("href") ?? "").trim();
    if (!hreflang && !rawHref) return;
    hreflangs.push({
      hreflang,
      href: rawHref,
      normalizedHref: rawHref ? normalizeUrlForGraph(rawHref, pageUrl) : null,
    });
  });

  return {
    title,
    metaDescription,
    h1,
    htmlLang,
    canonicalUrl,
    indexable: !hasNoindex && !canonicalPointsElsewhere,
    internalLinks: Array.from(internalLinkSet),
    hreflangs,
  };
}

export async function crawlSiteConcurrent(params: {
  origin: string;
  startUrl: string;
  sitemapUrls: string[];
  maxPages: number;
  concurrency: number;
  delayMs: number;
  followInternalLinks: boolean;
  renderJs?: boolean;
}): Promise<CrawledPageRecord[]> {
  const {
    origin,
    startUrl,
    sitemapUrls,
    maxPages,
    concurrency,
    delayMs,
    followInternalLinks,
    renderJs = false,
  } = params;

  const sitemapNormalizedSet = new Set<string>();
  const queue: Array<{ url: string; normalized: string; fromSitemap: boolean }> =
    [];
  const enqueued = new Set<string>();

  const enqueue = (rawUrl: string, fromSitemap: boolean) => {
    const normalized = normalizeUrlForGraph(rawUrl);
    if (!normalized || !isSameOrigin(normalized, origin)) return;
    if (fromSitemap) sitemapNormalizedSet.add(normalized);
    if (enqueued.has(normalized) || enqueued.size >= maxPages) return;
    enqueued.add(normalized);
    queue.push({ url: rawUrl, normalized, fromSitemap });
  };

  enqueue(
    startUrl,
    sitemapUrls.some(
      (u) => normalizeUrlForGraph(u) === normalizeUrlForGraph(startUrl)
    )
  );
  for (const sUrl of sitemapUrls) {
    enqueue(sUrl, true);
  }

  const results: CrawledPageRecord[] = [];
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      const item = queue[idx];
      if (!item) break;

      const trace = await fetchWithRedirectTrace(item.url);
      const normalizedFinal = trace.finalUrl
        ? normalizeUrlForGraph(trace.finalUrl)
        : null;

      let parsed = {
        title: null as string | null,
        metaDescription: null as string | null,
        h1: null as string | null,
        htmlLang: null as string | null,
        canonicalUrl: null as string | null,
        indexable: false,
        internalLinks: [] as string[],
        hreflangs: [] as HreflangEntry[],
      };

      let effectiveHtml = trace.html;
      if (renderJs && trace.finalUrl && trace.finalStatus === 200) {
        try {
          effectiveHtml = await browserPool.withIsolatedPage(async (page) => {
            await page.goto(trace.finalUrl!, {
              waitUntil: "networkidle2",
              timeout: 20_000,
            });
            return page.content();
          });
        } catch {
          // Keep static HTML fallback if JS rendering times out
        }
      }

      if (effectiveHtml && trace.finalUrl) {
        parsed = parseHtmlSignals(
          effectiveHtml,
          trace.finalUrl,
          origin,
          trace.xRobotsTag
        );

        if (followInternalLinks && enqueued.size < maxPages) {
          for (const link of parsed.internalLinks) {
            enqueue(link, false);
          }
        }
      }

      results.push({
        requestedUrl: item.url,
        normalizedRequestedUrl: item.normalized,
        finalUrl: trace.finalUrl,
        normalizedFinalUrl: normalizedFinal,
        finalStatus: trace.finalStatus,
        hops: trace.hops,
        loopDetected: trace.loopDetected,
        maxHopsExceeded: trace.maxHopsExceeded,
        error: trace.error,
        fromSitemap:
          sitemapNormalizedSet.has(item.normalized) || item.fromSitemap,
        indexable: parsed.indexable,
        canonicalUrl: parsed.canonicalUrl,
        title: parsed.title,
        metaDescription: parsed.metaDescription,
        h1: parsed.h1,
        htmlLang: parsed.htmlLang,
        internalLinks: parsed.internalLinks,
        hreflangs: parsed.hreflangs,
      });

      const effectiveDelay = isLocalUrl(origin) ? 0 : delayMs;
      if (effectiveDelay > 0) {
        await new Promise((r) => setTimeout(r, effectiveDelay));
      }
    }
  }

  const effectiveConcurrency = renderJs ? Math.min(concurrency, 2) : concurrency;
  const workerCount = Math.min(effectiveConcurrency, Math.max(1, maxPages));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return results;
}
