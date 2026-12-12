import * as cheerio from "cheerio";
import { DEFAULT_USER_AGENT } from "../crawl/url-utils.js";
import { fetchGscRankMetrics } from "../rank/providers/gsc-provider.js";
import {
  ContentTrendsInputSchema,
  ContentTrendsOutputSchema,
  type ContentTrendsInput,
  type ContentTrendsOutput,
} from "../schemas/content.schema.js";
import { loadEnv } from "../utils/env.js";

type TrendTopicItem = ContentTrendsOutput["topics"][number];

function buildGoogleNewsRssUrl(topic: string, country: string, lang: string): string {
  const gl = country.toUpperCase();
  const hl = lang.toLowerCase();
  const ceid = `${gl}:${hl}`;
  return `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(ceid)}`;
}

async function fetchSerperNews(
  topic: string,
  country: string,
  lang: string,
  maxItems: number
): Promise<{ items: TrendTopicItem[]; error?: string }> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey) return { items: [] };

  try {
    const res = await fetch("https://google.serper.dev/news", {
      method: "POST",
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: topic,
        gl: country.toLowerCase(),
        hl: lang.toLowerCase(),
        num: maxItems,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return { items: [], error: `Serper News HTTP ${res.status}` };
    }

    const data = (await res.json()) as {
      news?: Array<{
        title?: string;
        link?: string;
        source?: string;
        date?: string;
      }>;
    };

    const items: TrendTopicItem[] = (data.news ?? [])
      .filter((n) => Boolean(n.title))
      .slice(0, maxItems)
      .map((n) => ({
        title: n.title!.trim(),
        source: "serper-news",
        publisher: n.source?.trim() ?? null,
        publishedAt: n.date?.trim() ?? null,
        url: n.link?.trim() ?? null,
        suggestedKeyword: topic,
        suggestedAngle: `News analysis & B2B impact: ${n.title!.trim()}`,
      }));

    return { items };
  } catch (err) {
    return {
      items: [],
      error: `Serper News failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function fetchGoogleNewsRss(
  topic: string,
  country: string,
  lang: string,
  maxItems: number
): Promise<{ items: TrendTopicItem[]; error?: string }> {
  try {
    const rssUrl = buildGoogleNewsRssUrl(topic, country, lang);
    const res = await fetch(rssUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return { items: [], error: `Google News RSS HTTP ${res.status}` };
    }
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const items: TrendTopicItem[] = [];

    $("item").each((_, el) => {
      if (items.length >= maxItems) return false;
      const rawTitle = $(el).find("title").first().text().trim();
      const link = $(el).find("link").first().text().trim() || null;
      const pubDate = $(el).find("pubDate").first().text().trim() || null;
      const publisher = $(el).find("source").first().text().trim() || null;
      if (!rawTitle) return;

      const cleanTitle = publisher && rawTitle.endsWith(` - ${publisher}`)
        ? rawTitle.slice(0, -(` - ${publisher}`).length).trim()
        : rawTitle;

      items.push({
        title: cleanTitle,
        source: "google-news-rss",
        publisher,
        publishedAt: pubDate,
        url: link,
        suggestedKeyword: topic,
        suggestedAngle: `Timely industry news perspective on "${cleanTitle}"`,
      });
    });

    return { items };
  } catch (err) {
    return {
      items: [],
      error: `Google News RSS failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function discoverContentTrends(
  rawInput: ContentTrendsInput
): Promise<ContentTrendsOutput> {
  loadEnv();
  const input = ContentTrendsInputSchema.parse(rawInput);
  const runtimeErrors: string[] = [];
  const collected: TrendTopicItem[] = [];

  // 1. Prefer Serper News if key is configured, otherwise use Google News RSS (free)
  if (process.env.SERPER_API_KEY?.trim()) {
    const serper = await fetchSerperNews(
      input.topic,
      input.country,
      input.lang,
      input.maxTopics
    );
    collected.push(...serper.items);
    if (serper.error) runtimeErrors.push(serper.error);
  }

  if (collected.length === 0) {
    const gnews = await fetchGoogleNewsRss(
      input.topic,
      input.country,
      input.lang,
      input.maxTopics
    );
    collected.push(...gnews.items);
    if (gnews.error) runtimeErrors.push(gnews.error);
  }

  // 2. Include GSC rising / striking-distance queries if GSC is configured and url provided
  if (
    input.url &&
    (process.env.GSC_SITE_URL?.trim() ||
      process.env.GSC_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.GSC_REFRESH_TOKEN?.trim())
  ) {
    const gsc = await fetchGscRankMetrics({
      domain: input.url,
      days: 28,
      maxKeywords: 25,
    });
    if (gsc.runtimeErrors.length > 0) {
      runtimeErrors.push(...gsc.runtimeErrors.map((e) => `gsc: ${e.message}`));
    }
    const tokens = input.topic
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    for (const r of gsc.results) {
      if (collected.length >= input.maxTopics) break;
      const qLower = r.keyword.toLowerCase();
      if (tokens.some((t) => qLower.includes(t)) || (r.delta ?? 0) > 0) {
        collected.push({
          title: `GSC Opportunity: "${r.keyword}" (pos ${r.gscAvgPosition ?? "—"}, ${r.impressions ?? 0} impr)`,
          source: "gsc-rising",
          publisher: "Google Search Console",
          publishedAt: new Date().toISOString().slice(0, 10),
          url: r.url,
          suggestedKeyword: r.keyword,
          suggestedAngle: `Capture rising search demand for "${r.keyword}" in category "${input.category}"`,
        });
      }
    }
  }

  return ContentTrendsOutputSchema.parse({
    topic: input.topic,
    country: input.country,
    lang: input.lang,
    category: input.category,
    generatedAt: new Date().toISOString(),
    topics: collected.slice(0, input.maxTopics),
    runtimeErrors,
  });
}
