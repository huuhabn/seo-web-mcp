import * as cheerio from "cheerio";
import { loadSitemapUrls } from "../crawl/sitemap.js";
import { DEFAULT_USER_AGENT, normalizeTargetUrl, readBoundedText } from "../crawl/url-utils.js";
import { fetchGscRankMetrics } from "../rank/providers/gsc-provider.js";
import {
  ContentBriefInputSchema,
  ContentBriefOutputSchema,
  type CompetitorOutline,
  type ContentBriefInput,
  type ContentBriefOutput,
  type SearchIntent,
} from "../schemas/content.schema.js";
import { loadEnv } from "../utils/env.js";
import {
  extractCompetitorOutline,
  researchSerpForBrief,
} from "./serp-researcher.js";

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "your",
  "what",
  "how",
  "why",
  "của",
  "và",
  "cho",
  "với",
  "những",
  "các",
  "là",
  "trong",
  "khi",
  "nào",
  "tại",
  "để",
  "về",
  "một",
  "như",
]);

function inferSearchIntent(keyword: string): SearchIntent {
  const lower = keyword.toLowerCase();
  if (
    /\b(buy|price|order|quote|supplier|manufacturer|báo giá|mua|giá|đặt hàng|cung cấp|sỉ)\b/i.test(
      lower
    )
  ) {
    return "transactional";
  }
  if (
    /\b(best|top|review|compare|vs|so sánh|đánh giá|tốt nhất|nên chọn)\b/i.test(
      lower
    )
  ) {
    return "commercial";
  }
  if (/\b(login|dashboard|official|trang chủ)\b/i.test(lower)) {
    return "navigational";
  }
  return "informational";
}

function extractSemanticTerms(
  outlines: CompetitorOutline[],
  keyword: string
): string[] {
  const freq = new Map<string, number>();
  const kwTokens = new Set(keyword.toLowerCase().split(/\s+/));

  for (const c of outlines) {
    const text = [c.title, ...c.h1, ...c.h2, ...c.h3].join(" ").toLowerCase();
    const tokens = text
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !kwTokens.has(t));
    for (const token of tokens) {
      freq.set(token, (freq.get(token) ?? 0) + 1);
    }
  }

  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([term]) => term);
}

function computeWordCountTargets(outlines: CompetitorOutline[]): {
  min: number;
  recommended: number;
  max: number;
} {
  const counts = outlines
    .map((o) => o.wordCount)
    .filter((w) => w >= 150)
    .sort((a, b) => a - b);

  if (counts.length === 0) {
    return { min: 1000, recommended: 1500, max: 2200 };
  }

  const median = counts[Math.floor(counts.length / 2)]!;
  const maxVal = counts[counts.length - 1]!;
  return {
    min: Math.max(600, Math.round(median * 0.8)),
    recommended: Math.max(1000, Math.round(median * 1.1)),
    max: Math.max(1500, Math.round(maxVal * 1.15)),
  };
}

async function detectSiteLanguages(
  siteUrl: string
): Promise<Array<{ hreflang: string; lang: string; url: string }>> {
  try {
    const normalized = normalizeTargetUrl(siteUrl);
    const res = await fetch(normalized, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return [];
    }
    const { text: html } = await readBoundedText(res);
    const $ = cheerio.load(html);
    const found: Array<{ hreflang: string; lang: string; url: string }> = [];
    const seen = new Set<string>();

    $('link[rel="alternate"][hreflang]').each((_, el) => {
      const hreflang = ($(el).attr("hreflang") ?? "").trim();
      const href = ($(el).attr("href") ?? "").trim();
      if (!hreflang || !href || hreflang.toLowerCase() === "x-default") return;
      const lang = hreflang.toLowerCase().split("-")[0] ?? hreflang.toLowerCase();
      let absUrl = href;
      try {
        absUrl = new URL(href, normalized).toString();
      } catch {
        // keep raw href
      }
      const key = `${hreflang.toLowerCase()}::${absUrl}`;
      if (!seen.has(key)) {
        seen.add(key);
        found.push({ hreflang, lang, url: absUrl });
      }
    });

    if (found.length === 0) {
      const htmlLang = ($("html").attr("lang") ?? "").trim();
      if (htmlLang) {
        found.push({
          hreflang: htmlLang,
          lang: htmlLang.toLowerCase().split("-")[0] ?? htmlLang.toLowerCase(),
          url: normalized,
        });
      }
    }
    return found;
  } catch {
    return [];
  }
}

function filterInternalLinksByLang(
  urls: string[],
  lang: string,
  detectedLanguages: Array<{ hreflang: string; lang: string; url: string }>
): string[] {
  if (detectedLanguages.length <= 1) return urls;
  const targetLang = lang.toLowerCase().split("-")[0] ?? lang.toLowerCase();
  const langPrefixes = detectedLanguages
    .map((d) => {
      try {
        const seg = new URL(d.url).pathname.split("/").filter(Boolean)[0];
        return { lang: d.lang, prefix: seg ? `/${seg}/` : "/" };
      } catch {
        return { lang: d.lang, prefix: "/" };
      }
    });

  const targetEntry = langPrefixes.find((p) => p.lang === targetLang);
  if (!targetEntry) return urls;

  const otherNonRootPrefixes = langPrefixes
    .filter((p) => p.lang !== targetLang && p.prefix !== "/")
    .map((p) => p.prefix);

  if (targetEntry.prefix !== "/") {
    const matched = urls.filter((u) => {
      try {
        return new URL(u).pathname.startsWith(targetEntry.prefix);
      } catch {
        return false;
      }
    });
    return matched.length > 0 ? matched : urls;
  }

  // Root language: exclude other language prefixes
  const rootMatched = urls.filter((u) => {
    try {
      const p = new URL(u).pathname;
      return !otherNonRootPrefixes.some((pref) => p.startsWith(pref));
    } catch {
      return true;
    }
  });
  return rootMatched.length > 0 ? rootMatched : urls;
}

export async function buildContentBrief(
  rawInput: ContentBriefInput,
  onProgress?: (message: string) => void
): Promise<ContentBriefOutput> {
  loadEnv();
  const input = ContentBriefInputSchema.parse(rawInput);

  if (input.url) {
    onProgress?.(`Detecting languages & hreflang on ${input.url}`);
  }
  const detectedLanguages = input.url
    ? await detectSiteLanguages(input.url)
    : [];
  const isMultilingualSite =
    detectedLanguages.length > 1 || (input.languages?.length ?? 0) > 1;

  onProgress?.(`Researching SERP competitors for "${input.keyword}" (${input.country}/${input.lang})`);

  const serp = await researchSerpForBrief({
    keyword: input.keyword,
    country: input.country,
    lang: input.lang,
    maxCompetitors: input.maxCompetitors,
    competitorUrls: input.competitorUrls,
    baseDir: input.baseDir,
  });

  const runtimeErrors = [...serp.runtimeErrors];
  const outlines: CompetitorOutline[] = [];

  // Bounded concurrency (3 at a time)
  for (let i = 0; i < serp.urls.length; i += 3) {
    onProgress?.(
      `Extracting competitor outlines (${Math.min(i + 3, serp.urls.length)}/${serp.urls.length})`
    );
    const batch = serp.urls.slice(i, i + 3);
    const settled = await Promise.all(
      batch.map((u) => extractCompetitorOutline(u))
    );
    for (const item of settled) {
      if (item.outline) {
        outlines.push(item.outline);
      } else if (item.error) {
        runtimeErrors.push(item.error);
      }
    }
  }

  const targetWordCount = computeWordCountTargets(outlines);
  const searchIntent = inferSearchIntent(input.keyword);
  const semanticTerms = extractSemanticTerms(outlines, input.keyword);

  // Build deduplicated heading outline from top competitors
  const headingOutline: Array<{ level: "H1" | "H2" | "H3"; text: string }> = [
    { level: "H1", text: input.keyword },
  ];
  const seenHeadings = new Set<string>([input.keyword.toLowerCase()]);

  for (const c of outlines) {
    for (const h2 of c.h2.slice(0, 6)) {
      const norm = h2.toLowerCase();
      if (!seenHeadings.has(norm) && headingOutline.length < 18) {
        seenHeadings.add(norm);
        headingOutline.push({ level: "H2", text: h2 });
      }
    }
    for (const h3 of c.h3.slice(0, 3)) {
      const norm = h3.toLowerCase();
      if (!seenHeadings.has(norm) && headingOutline.length < 22) {
        seenHeadings.add(norm);
        headingOutline.push({ level: "H3", text: h3 });
      }
    }
  }

  if (serp.paaQuestions.length > 0) {
    headingOutline.push({
      level: "H2",
      text: input.lang.startsWith("vi")
        ? "Câu hỏi thường gặp (FAQ)"
        : "Frequently Asked Questions (FAQ)",
    });
  }

  const gscRelatedQueries: Array<{
    query: string;
    impressions: number;
    position: number;
  }> = [];

  if (
    input.includeGsc &&
    input.url &&
    (process.env.GSC_SITE_URL?.trim() ||
      process.env.GSC_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.GSC_OAUTH_REFRESH_TOKEN?.trim())
  ) {
    const gsc = await fetchGscRankMetrics({
      domain: input.url,
      maxKeywords: 30,
    });
    const tokens = input.keyword
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    for (const r of gsc.results) {
      const qLower = r.keyword.toLowerCase();
      if (tokens.some((t) => qLower.includes(t))) {
        gscRelatedQueries.push({
          query: r.keyword,
          impressions: r.impressions ?? 0,
          position: r.gscAvgPosition ?? 0,
        });
      }
    }
  }

  const internalLinkCandidates: string[] = [];
  if (input.includeInternalLinks && input.url) {
    try {
      const normalized = normalizeTargetUrl(input.url);
      const origin = new URL(normalized).origin;
      const sitemapResult = await loadSitemapUrls(origin, undefined, 25);
      const langFiltered = filterInternalLinksByLang(
        sitemapResult.urls,
        input.lang,
        detectedLanguages
      );
      const kwTokens = input.keyword
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const scored = langFiltered
        .map((u) => ({
          url: u,
          hits: kwTokens.filter((t) => u.toLowerCase().includes(t)).length,
        }))
        .sort((a, b) => b.hits - a.hits)
        .slice(0, 8)
        .map((x) => x.url);
      internalLinkCandidates.push(...scored);
    } catch {
      // Optional internal link discovery; ignore unreachable sitemap
    }
  }

  const year = new Date().getFullYear();
  const isVi = input.lang.startsWith("vi");
  const recommendedTitlePatterns =
    input.articleType === "news"
      ? isVi
        ? [
            `${input.keyword}: Cập nhật mới nhất & Tác động thị trường (${year})`,
            `Xu hướng ${input.keyword}${input.angle ? ` — ${input.angle}` : ""} (${year})`,
          ]
        : [
            `${input.keyword}: Latest Industry Update & Market Impact (${year})`,
            `${input.keyword} Trends${input.angle ? `: ${input.angle}` : ""} (${year})`,
          ]
      : input.articleType === "case-study"
        ? isVi
          ? [
              `Case Study ${input.keyword}: Kết quả thực tế & Bài học triển khai`,
              `Ứng dụng ${input.keyword}${input.angle ? ` — ${input.angle}` : ""}: Số liệu thực tế`,
            ]
          : [
              `${input.keyword} Case Study: Real Results & Implementation Metrics`,
              `How ${input.keyword} Performed${input.angle ? ` (${input.angle})` : ""}`,
            ]
        : isVi
          ? [
              `${input.keyword}: Hướng dẫn chi tiết & Kinh nghiệm thực tế (${year})`,
              `${input.keyword} là gì? Quy trình, bảng giá & lưu ý quan trọng`,
            ]
          : [
              `${input.keyword}: Complete Guide & Best Practices (${year})`,
              `What Is ${input.keyword}? Benefits, Specs & Buying Guide`,
            ];

  if (input.articleType === "news" && headingOutline.length <= 2) {
    headingOutline.push(
      { level: "H2", text: isVi ? "Tóm tắt diễn biến chính" : "Key Developments & Context" },
      { level: "H2", text: isVi ? "Tác động tới thị trường & doanh nghiệp" : "Market & B2B Impact" },
      { level: "H2", text: isVi ? "Khuyến nghị hành động tiếp theo" : "Recommended Next Steps" }
    );
  }

  const schemaRecommendations = [
    `${input.articleType === "news" ? "NewsArticle" : "Article"} (or BlogPosting) with inLanguage: "${input.lang}", author, datePublished, dateModified, image`,
    ...(serp.paaQuestions.length > 0
      ? ["FAQPage (note: Google restricts FAQ rich results to authoritative gov/health sites, still useful for AI/GEO)"]
      : []),
    ...(isMultilingualSite
      ? ["Ensure bidirectional <link rel=\"alternate\" hreflang=\"...\"> links (Polylang / WPML) between translated posts"]
      : []),
    "BreadcrumbList",
  ];

  const requireSources =
    input.requireSources ||
    input.articleType === "news" ||
    input.articleType === "case-study";

  const eeatChecklist = [
    "Include a concise Key Takeaways / TL;DR summary box near the top for AI/GEO citability.",
    ...(input.angle ? [`Stay focused on the intentional angle: "${input.angle}".`] : []),
    ...(requireSources
      ? [
          "Cite verifiable primary sources (official portals, regulations, or industry reports) with external links — never fabricate statistics or dates.",
        ]
      : []),
    "Cite first-hand experience, real metrics, specs, or case examples rather than generic filler.",
    "Add at least 1 structured comparison table or bulleted checklist.",
    "Include author bio/credentials and last-updated date.",
    "Avoid retired schema types (HowTo, SpecialAnnouncement, ClaimReview).",
  ];

  const localizedBriefs: ContentBriefOutput["localizedBriefs"] = [];
  if (input.languages && input.languages.length > 0) {
    for (const target of input.languages) {
      if (
        target.lang.toLowerCase() === input.lang.toLowerCase() &&
        target.country.toLowerCase() === input.country.toLowerCase() &&
        (!target.keyword || target.keyword === input.keyword)
      ) {
        localizedBriefs.push({
          lang: input.lang,
          country: input.country,
          keyword: input.keyword,
          serpSource: serp.serpSource,
          searchIntent,
          targetWordCount,
          recommendedTitlePatterns,
          headingOutline,
          paaQuestions: serp.paaQuestions,
          semanticTerms,
          internalLinkCandidates,
        });
        continue;
      }

      const subBrief = await buildContentBrief({
        keyword: target.keyword ?? input.keyword,
        url: input.url,
        country: target.country,
        lang: target.lang,
        articleType: input.articleType,
        angle: input.angle,
        category: input.category,
        requireSources,
        maxCompetitors: input.maxCompetitors,
        includeGsc: false,
        includeInternalLinks: input.includeInternalLinks,
        baseDir: input.baseDir,
      });
      localizedBriefs.push({
        lang: subBrief.lang,
        country: subBrief.country,
        keyword: subBrief.keyword,
        serpSource: subBrief.serpSource,
        searchIntent: subBrief.searchIntent,
        targetWordCount: subBrief.targetWordCount,
        recommendedTitlePatterns: subBrief.recommendedTitlePatterns,
        headingOutline: subBrief.headingOutline,
        paaQuestions: subBrief.paaQuestions,
        semanticTerms: subBrief.semanticTerms,
        internalLinkCandidates: subBrief.internalLinkCandidates,
      });
    }
  }

  return ContentBriefOutputSchema.parse({
    keyword: input.keyword,
    country: input.country,
    lang: input.lang,
    articleType: input.articleType,
    angle: input.angle ?? null,
    category: input.category ?? null,
    requireSources,
    isMultilingualSite,
    detectedLanguages,
    serpSource: serp.serpSource,
    searchIntent,
    targetWordCount,
    recommendedTitlePatterns,
    headingOutline,
    paaQuestions: serp.paaQuestions,
    semanticTerms,
    gscRelatedQueries: gscRelatedQueries.slice(0, 10),
    internalLinkCandidates,
    schemaRecommendations,
    eeatChecklist,
    competitorsAnalyzed: outlines,
    localizedBriefs,
    runtimeErrors,
  });
}
