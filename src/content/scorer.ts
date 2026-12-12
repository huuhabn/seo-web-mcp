import * as cheerio from "cheerio";
import {
  ContentScoreInputSchema,
  ContentScoreOutputSchema,
  type ContentScoreInput,
  type ContentScoreOutput,
} from "../schemas/content.schema.js";

const RETIRED_SCHEMA_TYPES = new Set([
  "HowTo",
  "SpecialAnnouncement",
  "CourseInfo",
  "EstimatedSalary",
  "LearningVideo",
  "VehicleListing",
  "ClaimReview",
  "PracticeProblem",
]);

function stripHtmlToText(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_`>\[\]()!|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function countOccurrences(haystack: string, needle: string): number {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = haystack.match(new RegExp(escaped, "gi"));
  return matches ? matches.length : 0;
}

function parseStructure(content: string): {
  h1Count: number;
  h2Count: number;
  h3Count: number;
  internalLinksCount: number;
  externalLinksCount: number;
  imagesCount: number;
  imagesMissingAlt: number;
  hasListOrTable: boolean;
} {
  const isHtml = /<(h[1-6]|p|div|article|ul|ol|table|img|a)\b/i.test(content);

  if (isHtml) {
    const $ = cheerio.load(content);
    const h1Count = $("h1").length;
    const h2Count = $("h2").length;
    const h3Count = $("h3").length;
    let internalLinksCount = 0;
    let externalLinksCount = 0;

    $("a[href]").each((_, el) => {
      const href = ($(el).attr("href") ?? "").trim();
      if (!href || href.startsWith("#")) return;
      if (href.startsWith("/") || !/^https?:\/\//i.test(href)) {
        internalLinksCount += 1;
      } else {
        externalLinksCount += 1;
      }
    });

    let imagesCount = 0;
    let imagesMissingAlt = 0;
    $("img").each((_, el) => {
      imagesCount += 1;
      const alt = ($(el).attr("alt") ?? "").trim();
      if (!alt) imagesMissingAlt += 1;
    });

    const hasListOrTable = $("ul, ol, table").length > 0;
    return {
      h1Count,
      h2Count,
      h3Count,
      internalLinksCount,
      externalLinksCount,
      imagesCount,
      imagesMissingAlt,
      hasListOrTable,
    };
  }

  // Markdown parsing
  const lines = content.split(/\r?\n/);
  let h1Count = 0;
  let h2Count = 0;
  let h3Count = 0;
  let hasListOrTable = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^#\s+/.test(trimmed)) h1Count += 1;
    else if (/^##\s+/.test(trimmed)) h2Count += 1;
    else if (/^###\s+/.test(trimmed)) h3Count += 1;
    if (/^([-*+]|\d+\.)\s+/.test(trimmed) || /^\|.+\|$/.test(trimmed)) {
      hasListOrTable = true;
    }
  }

  const mdImages = Array.from(content.matchAll(/!\[([^\]]*)\]\([^)]+\)/g));
  const imagesCount = mdImages.length;
  const imagesMissingAlt = mdImages.filter((m) => !(m[1] ?? "").trim()).length;

  let internalLinksCount = 0;
  let externalLinksCount = 0;
  const mdLinks = Array.from(content.matchAll(/(?<!!)\[[^\]]+\]\(([^)]+)\)/g));
  for (const m of mdLinks) {
    const href = (m[1] ?? "").trim();
    if (!href || href.startsWith("#")) continue;
    if (href.startsWith("/") || !/^https?:\/\//i.test(href)) {
      internalLinksCount += 1;
    } else {
      externalLinksCount += 1;
    }
  }

  return {
    h1Count,
    h2Count,
    h3Count,
    internalLinksCount,
    externalLinksCount,
    imagesCount,
    imagesMissingAlt,
    hasListOrTable,
  };
}

function estimateWordCount(plainText: string, lang: string): number {
  const normalizedLang = lang.toLowerCase();
  if (/^(ja|zh|ko)/.test(normalizedLang)) {
    const cjkChars = (plainText.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? []).length;
    const latinWords = plainText
      .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return Math.round(cjkChars / 2) + latinWords;
  }
  return plainText ? plainText.split(/\s+/).length : 0;
}

export function scoreArticleContent(
  rawInput: ContentScoreInput
): ContentScoreOutput {
  const input = ContentScoreInputSchema.parse(rawInput);
  const plainText = stripHtmlToText(input.content);
  const wordCount = estimateWordCount(plainText, input.lang);

  const kwLower = input.keyword.trim().toLowerCase();
  const kwWords = kwLower.split(/\s+/).length;
  const kwHits = countOccurrences(plainText.toLowerCase(), kwLower);
  const keywordDensityPct =
    wordCount > 0
      ? Number((((kwHits * kwWords) / wordCount) * 100).toFixed(2))
      : 0;

  const structure = parseStructure(input.content);
  const checks: ContentScoreOutput["checks"] = [];
  const fixes: string[] = [];

  const addCheck = (
    id: string,
    category: "onpage" | "structure" | "eeat-geo" | "schema",
    passed: boolean,
    severity: "critical" | "warning" | "info",
    detail: string,
    fixIfFailed?: string
  ) => {
    checks.push({ id, category, passed, severity, detail });
    if (!passed && fixIfFailed) fixes.push(fixIfFailed);
  };

  // 1. Title checks
  const titleLen = input.title.trim().length;
  const titleHasKw = input.title.toLowerCase().includes(kwLower);
  addCheck(
    "title-length",
    "onpage",
    titleLen >= 35 && titleLen <= 65,
    "warning",
    `Title length is ${titleLen} chars (target 35-65).`,
    `Adjust title length to 35-65 characters (currently ${titleLen}).`
  );
  addCheck(
    "title-keyword",
    "onpage",
    titleHasKw,
    "critical",
    titleHasKw
      ? "Primary keyword appears in title."
      : "Primary keyword missing from title.",
    `Include "${input.keyword}" naturally in the title.`
  );

  // 2. Meta description
  const metaLen = input.metaDescription.trim().length;
  addCheck(
    "meta-description",
    "onpage",
    metaLen >= 110 && metaLen <= 165,
    "warning",
    `Meta description length is ${metaLen} chars (target 110-165).`,
    `Write a compelling meta description between 110-165 characters (currently ${metaLen}).`
  );

  // 3. Keyword density & anti-stuffing
  const densityOk = keywordDensityPct >= 0.4 && keywordDensityPct <= 2.5;
  addCheck(
    "keyword-density",
    "onpage",
    densityOk,
    keywordDensityPct > 2.5 ? "critical" : "warning",
    `Keyword density is ${keywordDensityPct}% (${kwHits} occurrences; target 0.4%-2.5%).`,
    keywordDensityPct > 2.5
      ? `Reduce keyword stuffing ("${input.keyword}" density is ${keywordDensityPct}%, keep <= 2.5%).`
      : `Include "${input.keyword}" naturally a few more times (currently ${keywordDensityPct}%).`
  );

  // 4. Heading structure
  addCheck(
    "heading-h1",
    "structure",
    structure.h1Count <= 1,
    "critical",
    `Found ${structure.h1Count} H1 heading(s) in body (expected 0 if CMS title renders H1, or exactly 1).`,
    `Keep at most 1 H1 heading in the article body.`
  );
  addCheck(
    "heading-h2",
    "structure",
    structure.h2Count >= 3,
    "critical",
    `Found ${structure.h2Count} H2 sections (target >= 3).`,
    `Break the article into at least 3 clear H2 sections.`
  );

  // 5. Word count vs benchmark
  const minWords = Math.round(input.targetWordCount * 0.75);
  addCheck(
    "word-count",
    "eeat-geo",
    wordCount >= minWords,
    "warning",
    `Word count is ${wordCount} (target >= ${minWords} vs benchmark ${input.targetWordCount}).`,
    `Expand depth to at least ${minWords} words with concrete examples/data.`
  );

  // 6. Links & media
  addCheck(
    "internal-links",
    "onpage",
    structure.internalLinksCount >= 2,
    "warning",
    `Found ${structure.internalLinksCount} internal link(s) (target >= 2).`,
    `Add at least 2 relevant internal links to existing site pages.`
  );
  if (input.requireSources) {
    addCheck(
      "external-sources",
      "eeat-geo",
      structure.externalLinksCount >= 1,
      "critical",
      `Found ${structure.externalLinksCount} external source link(s) (requireSources=true requires >= 1 verifiable citation).`,
      `Add at least 1 authoritative external source link (e.g., official agency, regulation, or primary report) to support factual claims.`
    );
  }
  addCheck(
    "images-alt",
    "onpage",
    structure.imagesMissingAlt === 0,
    "warning",
    structure.imagesCount === 0
      ? "No images in draft yet (consider adding visual diagrams/photos with alt text)."
      : `${structure.imagesMissingAlt}/${structure.imagesCount} image(s) missing alt text.`,
    structure.imagesMissingAlt > 0
      ? `Add descriptive alt text to ${structure.imagesMissingAlt} image(s).`
      : undefined
  );

  // 7. E-E-A-T & AI/GEO formatting
  addCheck(
    "scannable-structure",
    "eeat-geo",
    structure.hasListOrTable,
    "info",
    structure.hasListOrTable
      ? "Contains structured lists or comparison tables for readability & AI extraction."
      : "No bulleted lists or tables detected.",
    `Add at least 1 structured list or comparison table.`
  );

  if (input.paaQuestions.length > 0) {
    const covered = input.paaQuestions.filter((q) =>
      plainText.toLowerCase().includes(q.toLowerCase().replace(/\?$/, ""))
    ).length;
    addCheck(
      "paa-coverage",
      "eeat-geo",
      covered >= 1,
      "info",
      `Covered ${covered}/${input.paaQuestions.length} PAA question(s).`,
      `Answer at least 1-2 People Also Ask questions in an FAQ section.`
    );
  }

  // 8. JSON-LD validation
  if (input.jsonLd?.trim()) {
    try {
      const parsed = JSON.parse(input.jsonLd) as
        | { "@type"?: string | string[]; inLanguage?: string; "@graph"?: Array<{ "@type"?: string | string[]; inLanguage?: string }> }
        | Array<{ "@type"?: string | string[]; inLanguage?: string }>;
      const items = Array.isArray(parsed)
        ? parsed
        : parsed["@graph"] ?? [parsed];
      const types = items.flatMap((i) =>
        Array.isArray(i?.["@type"])
          ? i["@type"]
          : i?.["@type"]
            ? [i["@type"]]
            : []
      );
      const retired = types.filter((t) => RETIRED_SCHEMA_TYPES.has(t));
      const hasInLanguage = items.some((i) => Boolean(i?.inLanguage?.trim()));
      addCheck(
        "schema-jsonld",
        "schema",
        retired.length === 0 && types.length > 0,
        retired.length > 0 ? "critical" : "info",
        retired.length > 0
          ? `Retired schema type(s) detected: ${retired.join(", ")}.`
          : `Valid JSON-LD detected (${types.join(", ")})${hasInLanguage ? "" : " — tip: add inLanguage for multilingual SEO"}.`,
        retired.length > 0
          ? `Remove retired Google rich result schema (${retired.join(", ")}) and use Article/FAQPage.`
          : undefined
      );
    } catch (err) {
      addCheck(
        "schema-jsonld",
        "schema",
        false,
        "critical",
        `Invalid JSON-LD syntax: ${err instanceof Error ? err.message : String(err)}`,
        `Fix JSON-LD syntax errors before publishing.`
      );
    }
  }

  // Compute 0-100 score
  let score = 100;
  for (const c of checks) {
    if (!c.passed) {
      score -= c.severity === "critical" ? 15 : c.severity === "warning" ? 8 : 4;
    }
  }
  score = Math.max(0, Math.min(100, score));
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D";

  return ContentScoreOutputSchema.parse({
    keyword: input.keyword,
    score,
    grade,
    metrics: {
      wordCount,
      titleLength: titleLen,
      metaLength: metaLen,
      keywordDensityPct,
      h1Count: structure.h1Count,
      h2Count: structure.h2Count,
      h3Count: structure.h3Count,
      internalLinksCount: structure.internalLinksCount,
      externalLinksCount: structure.externalLinksCount,
      imagesCount: structure.imagesCount,
      imagesMissingAlt: structure.imagesMissingAlt,
    },
    checks,
    fixes,
  });
}
