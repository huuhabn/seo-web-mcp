import * as cheerio from "cheerio";
import { browserPool } from "../browser/browser-pool.js";
import { DEFAULT_USER_AGENT, readBoundedText } from "../crawl/url-utils.js";
import {
  getConfiguredLiveSerpProviders,
  queryLiveSerpWithCache,
} from "../rank/providers/index.js";
import type { CompetitorOutline } from "../schemas/content.schema.js";

export interface SerpResearchResult {
  serpSource: "serper" | "serpapi" | "dataforseo" | "puppeteer" | "manual";
  urls: string[];
  paaQuestions: string[];
  runtimeErrors: string[];
}

function isGoogleCaptchaUrl(url: string): boolean {
  return url.includes("/sorry/") || url.includes("google.com/sorry");
}

async function fetchSerpViaPuppeteer(
  keyword: string,
  country: string,
  lang: string,
  maxResults: number
): Promise<{ urls: string[]; paaQuestions: string[]; error?: string }> {
  try {
    return await browserPool.withIsolatedPage(async (page) => {
      await page.setUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      );
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(keyword)}&gl=${encodeURIComponent(country)}&hl=${encodeURIComponent(lang)}&num=${Math.min(20, maxResults + 5)}`;
      await page.goto(searchUrl, {
        waitUntil: "domcontentloaded",
        timeout: 20_000,
      });

      const currentUrl = page.url();
      const bodyText = await page
        .evaluate(() => document.body?.innerText?.slice(0, 1500) ?? "")
        .catch(() => "");

      if (
        isGoogleCaptchaUrl(currentUrl) ||
        /unusual traffic|not a robot|g-recaptcha|captcha/i.test(bodyText)
      ) {
        return {
          urls: [],
          paaQuestions: [],
          error:
            "Google Search returned a CAPTCHA / /sorry/ challenge. Stopped immediately without bypassing. Provide competitorUrls manually or configure SERPER_API_KEY.",
        };
      }

      const extracted = await page.evaluate(() => {
        const urls: string[] = [];
        const anchors = Array.from(document.querySelectorAll("div#search a[href]"));
        for (const a of anchors) {
          const href = a.getAttribute("href") ?? "";
          if (
            href.startsWith("http") &&
            !href.includes("google.com") &&
            !href.includes("webcache.googleusercontent.com") &&
            a.querySelector("h3")
          ) {
            if (!urls.includes(href)) urls.push(href);
          }
        }
        const paa: string[] = [];
        const paaNodes = Array.from(
          document.querySelectorAll('[jsname="yEVEwb"], div[data-q]')
        );
        for (const node of paaNodes) {
          const q =
            node.getAttribute("data-q")?.trim() ||
            node.textContent?.trim() ||
            "";
          if (q && q.endsWith("?") && !paa.includes(q)) {
            paa.push(q);
          }
        }
        return { urls, paa };
      });

      return {
        urls: extracted.urls.slice(0, maxResults),
        paaQuestions: extracted.paa.slice(0, 8),
      };
    });
  } catch (err) {
    return {
      urls: [],
      paaQuestions: [],
      error: `Puppeteer SERP fallback failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function researchSerpForBrief(opts: {
  keyword: string;
  country: string;
  lang: string;
  maxCompetitors: number;
  competitorUrls?: string[];
  baseDir?: string;
}): Promise<SerpResearchResult> {
  if (opts.competitorUrls && opts.competitorUrls.length > 0) {
    return {
      serpSource: "manual",
      urls: opts.competitorUrls.slice(0, opts.maxCompetitors),
      paaQuestions: [],
      runtimeErrors: [],
    };
  }

  const runtimeErrors: string[] = [];
  const configured = getConfiguredLiveSerpProviders();
  if (configured.length > 0) {
    const provider = configured[0]!;
    const { response, error } = await queryLiveSerpWithCache(
      provider,
      {
        keyword: opts.keyword,
        country: opts.country,
        lang: opts.lang,
        device: "mobile",
        depth: Math.max(10, opts.maxCompetitors * 2),
      },
      opts.baseDir
    );

    if (response) {
      return {
        serpSource: provider,
        urls: response.organic
          .slice(0, opts.maxCompetitors)
          .map((o) => o.url),
        paaQuestions: response.paaQuestions,
        runtimeErrors,
      };
    }
    if (error) {
      runtimeErrors.push(`${provider}: ${error.message}`);
    }
  }

  // Fallback to Puppeteer Google Search when no SERP API key is configured or API failed
  const pup = await fetchSerpViaPuppeteer(
    opts.keyword,
    opts.country,
    opts.lang,
    opts.maxCompetitors
  );
  if (pup.error) {
    runtimeErrors.push(pup.error);
  }
  return {
    serpSource: "puppeteer",
    urls: pup.urls,
    paaQuestions: pup.paaQuestions,
    runtimeErrors,
  };
}

export async function extractCompetitorOutline(
  url: string
): Promise<{ outline: CompetitorOutline | null; error?: string }> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      return { outline: null, error: `${url}: HTTP ${res.status}` };
    }

    const { text: html } = await readBoundedText(res);
    const $ = cheerio.load(html);

    const schemaTypes: string[] = [];
    $('script[type="application/ld+json"]').each((_, el) => {
      const raw = $(el).html();
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as
          | { "@type"?: string | string[]; "@graph"?: Array<{ "@type"?: string | string[] }> }
          | Array<{ "@type"?: string | string[] }>;
        const items = Array.isArray(parsed)
          ? parsed
          : parsed["@graph"] ?? [parsed];
        for (const item of items) {
          const t = item?.["@type"];
          if (typeof t === "string" && !schemaTypes.includes(t)) {
            schemaTypes.push(t);
          } else if (Array.isArray(t)) {
            for (const sub of t) {
              if (typeof sub === "string" && !schemaTypes.includes(sub)) {
                schemaTypes.push(sub);
              }
            }
          }
        }
      } catch {
        // Ignore malformed JSON-LD on third-party pages
      }
    });

    const title = $("title").first().text().trim();
    const h1 = $("h1")
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean)
      .slice(0, 5);
    const h2 = $("h2")
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean)
      .slice(0, 20);
    const h3 = $("h3")
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean)
      .slice(0, 25);
    const imageCount = $("img").length;

    $("script, style, noscript, nav, footer, header").remove();
    const mainText = ($("main, article").first().text() || $("body").text() || "")
      .replace(/\s+/g, " ")
      .trim();
    const wordCount = mainText ? mainText.split(/\s+/).length : 0;

    return {
      outline: {
        url,
        title,
        wordCount,
        h1,
        h2,
        h3,
        imageCount,
        schemaTypes,
      },
    };
  } catch (err) {
    return {
      outline: null,
      error: `${url}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
