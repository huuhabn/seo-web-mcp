import * as cheerio from "cheerio";
import { DEFAULT_USER_AGENT, isSameOrigin } from "./url-utils.js";

export interface SitemapDiscoveryResult {
  sitemapSources: string[];
  urls: string[];
}

async function fetchXmlText(
  url: string,
  timeoutMs = 10_000
): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": DEFAULT_USER_AGENT,
        Accept: "application/xml,text/xml,*/*",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    return await res.text();
  } catch {
    return null;
  }
}

async function discoverFromRobotsTxt(origin: string): Promise<string[]> {
  const txt = await fetchXmlText(`${origin}/robots.txt`, 6_000);
  if (!txt) return [];

  const found: string[] = [];
  for (const line of txt.split(/\r?\n/)) {
    const match = line.match(/^\s*sitemap\s*:\s*(\S+)/i);
    if (match?.[1]) {
      found.push(match[1].trim());
    }
  }
  return Array.from(new Set(found));
}

export async function loadSitemapUrls(
  origin: string,
  explicitSitemapUrl?: string,
  maxDiscover = 5_000
): Promise<SitemapDiscoveryResult> {
  const candidates = explicitSitemapUrl
    ? [explicitSitemapUrl]
    : await discoverFromRobotsTxt(origin);

  if (candidates.length === 0) {
    candidates.push(`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`);
  }

  const visitedSitemaps = new Set<string>();
  const activeSources: string[] = [];
  const discoveredUrls = new Set<string>();

  async function parseSitemap(url: string, depth: number): Promise<void> {
    if (
      depth > 3 ||
      visitedSitemaps.has(url) ||
      discoveredUrls.size >= maxDiscover
    ) {
      return;
    }
    visitedSitemaps.add(url);

    const xml = await fetchXmlText(url);
    if (!xml || !xml.includes("<")) return;

    const $ = cheerio.load(xml, { xml: true });
    const childSitemaps = $("sitemapindex > sitemap > loc")
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean);

    const pageLocs = $("urlset > url > loc")
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean);

    if (childSitemaps.length > 0 || pageLocs.length > 0) {
      activeSources.push(url);
    }

    for (const loc of pageLocs) {
      if (discoveredUrls.size >= maxDiscover) break;
      if (isSameOrigin(loc, origin)) {
        discoveredUrls.add(loc);
      }
    }

    for (const childUrl of childSitemaps) {
      if (discoveredUrls.size >= maxDiscover) break;
      await parseSitemap(childUrl, depth + 1);
    }
  }

  for (const candidate of candidates) {
    await parseSitemap(candidate, 0);
    if (
      !explicitSitemapUrl &&
      activeSources.length > 0 &&
      discoveredUrls.size > 0
    ) {
      break;
    }
  }

  return {
    sitemapSources: activeSources,
    urls: Array.from(discoveredUrls),
  };
}
