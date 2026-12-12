import * as cheerio from "cheerio";
import { isSameOrigin, normalizeUrlForGraph } from "../../crawl/url-utils.js";
import type {
  CustomAuditEntry,
  CustomCategoryEvaluation,
  RenderedPageSnapshot,
  SsrDiffEvidenceItem,
} from "./types.js";

function cleanText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.replace(/\s+/g, " ").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeCanonical(
  raw: string | null,
  baseUrl: string
): string | null {
  if (!raw) return null;
  return normalizeUrlForGraph(raw, baseUrl) ?? raw.trim();
}

export function evaluateSsrParity(params: {
  rawHtml: string | null;
  rendered: RenderedPageSnapshot;
  rawFetchError?: string;
}): CustomCategoryEvaluation {
  const { rawHtml, rendered, rawFetchError } = params;

  if (rawHtml === null) {
    const errMsg =
      rawFetchError ?? "Failed to fetch raw HTML response for SSR/CSR parity check.";
    return {
      id: "ssr-parity",
      title: "SSR / CSR Rendering Parity",
      audits: [
        {
          id: "ssr-meta-parity",
          title: "Critical SEO metadata matches between Raw HTML and Rendered DOM",
          description:
            "Compare <title>, meta description, and canonical tags before and after JavaScript execution.",
          score: null,
          scoreDisplayMode: "error",
          errorMessage: errMsg,
          weight: 10,
        },
        {
          id: "ssr-schema-parity",
          title: "JSON-LD Structured Data is rendered in initial SSR HTML",
          description:
            "Ensure application/ld+json blocks are present in the server response rather than injected client-side.",
          score: null,
          scoreDisplayMode: "error",
          errorMessage: errMsg,
          weight: 8,
        },
        {
          id: "ssr-content-parity",
          title: "Primary H1, main content, and internal links exist in SSR HTML",
          description:
            "Avoid hiding primary content and navigation behind client-side JavaScript rendering.",
          score: null,
          scoreDisplayMode: "error",
          errorMessage: errMsg,
          weight: 8,
        },
      ],
    };
  }

  const $ = cheerio.load(rawHtml);
  const rawTitle = cleanText($("head > title").first().text());
  const rawDesc = cleanText(
    $('meta[name="description" i]').first().attr("content")
  );
  const rawCanonicalRaw = cleanText(
    $('link[rel="canonical" i]').first().attr("href")
  );
  const rawCanonical = normalizeCanonical(rawCanonicalRaw, rendered.finalUrl);
  const renderedCanonical = normalizeCanonical(
    rendered.canonical,
    rendered.finalUrl
  );

  // 1. ssr-meta-parity
  const metaDiffs: SsrDiffEvidenceItem[] = [];

  if (!rawTitle && rendered.title) {
    metaDiffs.push({
      field: "title",
      diffKind: "missing_in_ssr",
      rawHtml: null,
      renderedDom: rendered.title,
      hydrationHint:
        "Document <title> is injected client-side. Render it in the initial SSR HTML (e.g., generateMetadata or server layout head).",
    });
  } else if (rawTitle && rendered.title && rawTitle !== rendered.title) {
    metaDiffs.push({
      field: "title",
      diffKind: "changed_by_js",
      rawHtml: rawTitle,
      renderedDom: rendered.title,
      hydrationHint:
        "Client-side JS mutates <title> after load. Align server-rendered <title> with the final client title.",
    });
  }

  if (!rawDesc && rendered.metaDescription) {
    metaDiffs.push({
      field: 'meta[name="description"]',
      diffKind: "missing_in_ssr",
      rawHtml: null,
      renderedDom: rendered.metaDescription,
      hydrationHint:
        'Meta description is CSR-only. Render <meta name="description"> directly in SSR HTML.',
    });
  } else if (
    rawDesc &&
    rendered.metaDescription &&
    rawDesc !== rendered.metaDescription
  ) {
    metaDiffs.push({
      field: 'meta[name="description"]',
      diffKind: "changed_by_js",
      rawHtml: rawDesc,
      renderedDom: rendered.metaDescription,
      hydrationHint:
        "Client-side JS rewrites meta description after hydration. Render the final description on the server.",
    });
  }

  if (!rawCanonical && renderedCanonical) {
    metaDiffs.push({
      field: 'link[rel="canonical"]',
      diffKind: "missing_in_ssr",
      rawHtml: null,
      renderedDom: renderedCanonical,
      hydrationHint:
        'Canonical link tag is injected client-side. Emit <link rel="canonical"> in the server HTML response.',
    });
  } else if (
    rawCanonical &&
    renderedCanonical &&
    rawCanonical !== renderedCanonical
  ) {
    metaDiffs.push({
      field: 'link[rel="canonical"]',
      diffKind: "changed_by_js",
      rawHtml: rawCanonical,
      renderedDom: renderedCanonical,
      hydrationHint:
        "Canonical URL differs between SSR HTML and Rendered DOM, creating conflicting indexing signals.",
    });
  }

  const metaAudit: CustomAuditEntry = {
    id: "ssr-meta-parity",
    title: "Critical SEO metadata matches between Raw HTML and Rendered DOM",
    description:
      "Render <title>, meta description, and canonical tags directly in the server HTML response instead of injecting or mutating them with client-side JS.",
    score: metaDiffs.length === 0 ? 1 : 0,
    scoreDisplayMode: "binary",
    weight: 10,
    renderOrigin: metaDiffs.length > 0 ? "csr-only" : "ssr",
    displayValue:
      metaDiffs.length > 0
        ? `${metaDiffs.length} metadata tag(s) differ between SSR and CSR`
        : undefined,
    ...(metaDiffs.length > 0
      ? {
          details: {
            type: "list",
            seoEvidenceType: "ssr-diff",
            renderOrigin: "csr-only",
            items: metaDiffs,
          },
        }
      : {}),
  };

  // 2. ssr-schema-parity
  const rawJsonLd = $('script[type="application/ld+json" i]')
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(Boolean);
  const schemaDiffs: SsrDiffEvidenceItem[] = [];

  if (rendered.jsonLdScripts.length > rawJsonLd.length) {
    const rawSet = new Set(rawJsonLd.map((s) => s.replace(/\s+/g, "")));
    for (const script of rendered.jsonLdScripts) {
      const compact = script.raw.replace(/\s+/g, "");
      if (compact && !rawSet.has(compact)) {
        schemaDiffs.push({
          field: script.selector,
          diffKind: "missing_in_ssr",
          rawHtml: null,
          renderedDom: script.raw.slice(0, 200),
          hydrationHint:
            'JSON-LD structured data is injected client-side. Render <script type="application/ld+json"> inside the SSR HTML response.',
        });
      }
    }
  }

  const schemaAudit: CustomAuditEntry = {
    id: "ssr-schema-parity",
    title: "JSON-LD Structured Data is rendered in initial SSR HTML",
    description:
      "Emit JSON-LD scripts in server-rendered HTML so search and AI crawlers parse structured data without waiting for JS hydration.",
    score:
      rendered.jsonLdScripts.length === 0 && rawJsonLd.length === 0
        ? null
        : schemaDiffs.length === 0
          ? 1
          : 0,
    scoreDisplayMode:
      rendered.jsonLdScripts.length === 0 && rawJsonLd.length === 0
        ? "notApplicable"
        : "binary",
    weight: 8,
    renderOrigin: schemaDiffs.length > 0 ? "csr-only" : "ssr",
    displayValue:
      schemaDiffs.length > 0
        ? `${schemaDiffs.length} JSON-LD block(s) injected CSR-only`
        : undefined,
    ...(schemaDiffs.length > 0
      ? {
          details: {
            type: "list",
            seoEvidenceType: "ssr-diff",
            renderOrigin: "csr-only",
            items: schemaDiffs,
          },
        }
      : {}),
  };

  // 3. ssr-content-parity
  const contentDiffs: SsrDiffEvidenceItem[] = [];
  const rawH1 = cleanText($("h1").first().text());
  if (!rawH1 && rendered.h1Text) {
    contentDiffs.push({
      field: "h1",
      diffKind: "missing_in_ssr",
      rawHtml: null,
      renderedDom: rendered.h1Text,
      hydrationHint:
        "Primary <h1> heading is rendered client-side only. Render the main heading on the server.",
    });
  }

  // Count internal links in Raw HTML
  let rawOrigin = "";
  try {
    rawOrigin = new URL(rendered.finalUrl).origin;
  } catch {
    rawOrigin = "";
  }
  const rawLinks = new Set<string>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
    const norm = normalizeUrlForGraph(href, rendered.finalUrl);
    if (norm && rawOrigin && isSameOrigin(norm, rawOrigin)) {
      rawLinks.add(norm);
    }
  });

  if (rendered.internalLinksCount >= 5) {
    const linkRatio = rawLinks.size / rendered.internalLinksCount;
    if (linkRatio < 0.3) {
      contentDiffs.push({
        field: "a[href] (internal links)",
        diffKind: "missing_in_ssr",
        rawHtml: `${rawLinks.size} internal links in SSR HTML`,
        renderedDom: `${rendered.internalLinksCount} internal links in Rendered DOM`,
        hydrationHint:
          "Over 70% of internal links are injected client-side. Server-render primary navigation and listing links.",
      });
    }
  }

  // Measure main visible text in Raw HTML
  const $clean = cheerio.load(rawHtml);
  $clean("script, style, noscript, svg, template").remove();
  const rawMainEl = $clean("main").length
    ? $clean("main")
    : $clean("article").length
      ? $clean("article")
      : $clean("body");
  const rawTextLen = rawMainEl.text().replace(/\s+/g, " ").trim().length;

  if (rendered.mainTextLength >= 200) {
    const textRatio = rawTextLen / rendered.mainTextLength;
    if (textRatio < 0.4) {
      contentDiffs.push({
        field: "main (body text)",
        diffKind: "missing_in_ssr",
        rawHtml: `${rawTextLen} chars in SSR HTML`,
        renderedDom: `${rendered.mainTextLength} chars in Rendered DOM (${Math.round(textRatio * 100)}% SSR coverage)`,
        hydrationHint:
          "Primary page copy is mostly fetched and rendered client-side. Move core data fetching to SSR/SSG.",
      });
    }
  }

  const contentAudit: CustomAuditEntry = {
    id: "ssr-content-parity",
    title: "Primary H1, main content, and internal links exist in SSR HTML",
    description:
      "Ensure the primary heading, core body content, and crawlable links are present in the initial server HTML response.",
    score: contentDiffs.length === 0 ? 1 : 0,
    scoreDisplayMode: "binary",
    weight: 8,
    renderOrigin: contentDiffs.length > 0 ? "csr-only" : "ssr",
    displayValue:
      contentDiffs.length > 0
        ? `${contentDiffs.length} SSR content parity issue(s)`
        : undefined,
    ...(contentDiffs.length > 0
      ? {
          details: {
            type: "list",
            seoEvidenceType: "ssr-diff",
            renderOrigin: "csr-only",
            items: contentDiffs,
          },
        }
      : {}),
  };

  return {
    id: "ssr-parity",
    title: "SSR / CSR Rendering Parity",
    audits: [metaAudit, schemaAudit, contentAudit],
  };
}
