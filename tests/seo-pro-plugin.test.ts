import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportSeoReport } from "../src/export/exporter.js";
import { saveAuditArtifacts } from "../src/lighthouse/store.js";
import { inspectSeoIssue } from "../src/normalizer/inspector.js";
import { normalizeLhrToAuditOutput } from "../src/normalizer/lhr-normalizer.js";
import {
  evaluateAiGeo,
  evaluateOnPageRich,
  evaluateSsrParity,
  isBotBlockedByRobots,
  mergeCustomEvaluationsIntoLhr,
  validateJsonLdBlocks,
  type RenderedPageSnapshot,
} from "../src/plugins/seo-pro/index.js";

function createSampleRenderedSnapshot(
  overrides: Partial<RenderedPageSnapshot> = {}
): RenderedPageSnapshot {
  return {
    finalUrl: "https://shop.test/products/widget-x",
    title: "Widget X Pro - Ultra Long Marketing Title Exceeding Google Mobile SERP Width Limit",
    titlePxWidth: 645,
    metaDescription: "Buy Widget X Pro with 24-month warranty and fast shipping.",
    metaDescriptionPxWidth: 420,
    canonical: "https://shop.test/products/widget-x",
    h1Text: "Widget X Pro",
    headings: [
      {
        level: 1,
        text: "Widget X Pro",
        selector: "main > h1.product-title",
        snippet: '<h1 class="product-title">Widget X Pro</h1>',
      },
      {
        level: 3,
        text: "Specifications",
        selector: "main > section.specs > h3.spec-heading",
        snippet: '<h3 class="spec-heading">Specifications</h3>',
      },
    ],
    jsonLdScripts: [
      {
        selector: 'script[type="application/ld+json"]:nth-of-type(1)',
        raw: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Product",
          name: "Widget X Pro",
          offers: {
            "@type": "Offer",
            price: 450000,
            availability: "in_stock",
          },
        }),
      },
    ],
    openGraph: {
      "og:title": "Widget X Pro",
      "og:description": "Buy Widget X Pro",
      "og:image": "https://shop.test/images/og-missing.jpg",
    },
    internalLinksCount: 12,
    mainTextLength: 850,
    wordCount: 140,
    htmlLength: 14_000,
    landmarks: {
      hasMain: true,
      hasArticle: false,
      hasHeader: true,
      hasNav: true,
    },
    eeatSignals: {
      hasAuthorSignal: false,
      hasDateSignal: false,
      trustLinksFound: ["about", "contact", "privacy"],
      listOrTableCount: 2,
      conciseAnswerParagraphs: 2,
    },
    agenticSignals: {
      webMcpToolsCount: 0,
      formsCount: 1,
      hasCartOrPriceSignal: true,
      hasPricingNavSignal: false,
    },
    ...overrides,
  };
}

describe("SEO Pro Engine v1.6.0 (ssr-parity, onpage-rich, ai-geo)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-check-pro-"));
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("detects CSR-only metadata, JSON-LD, H1, and main text in evaluateSsrParity", () => {
    const rawHtml = `
      <!doctype html>
      <html>
        <head><title>App Loading...</title></head>
        <body><div id="root"></div></body>
      </html>
    `;
    const rendered = createSampleRenderedSnapshot();

    const evalResult = evaluateSsrParity({ rawHtml, rendered });
    expect(evalResult.id).toBe("ssr-parity");

    const metaAudit = evalResult.audits.find((a) => a.id === "ssr-meta-parity");
    expect(metaAudit?.score).toBe(0);
    expect(metaAudit?.details?.seoEvidenceType).toBe("ssr-diff");
    expect(metaAudit?.details?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "title", diffKind: "changed_by_js" }),
        expect.objectContaining({
          field: 'meta[name="description"]',
          diffKind: "missing_in_ssr",
        }),
        expect.objectContaining({
          field: 'link[rel="canonical"]',
          diffKind: "missing_in_ssr",
        }),
      ])
    );

    const schemaAudit = evalResult.audits.find((a) => a.id === "ssr-schema-parity");
    expect(schemaAudit?.score).toBe(0);

    const contentAudit = evalResult.audits.find((a) => a.id === "ssr-content-parity");
    expect(contentAudit?.score).toBe(0);
    expect(contentAudit?.details?.items.length).toBeGreaterThanOrEqual(2);
  });

  it("validates Schema.org Rich Results (@graph, Product, Article, syntax errors)", () => {
    const issues = validateJsonLdBlocks([
      {
        selector: 'script[type="application/ld+json"]:nth-of-type(1)',
        raw: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Product",
              name: "Widget X",
              offers: {
                "@type": "Offer",
                price: 199000,
                availability: "in_stock",
              },
            },
            {
              "@type": "Article",
              headline: "Launch Post",
            },
          ],
        }),
      },
      {
        selector: 'script[type="application/ld+json"]:nth-of-type(2)',
        raw: "{ bad json",
      },
    ]);

    expect(issues).toHaveLength(3);
    const productIssue = issues.find((i) => i.schemaType === "Product");
    expect(productIssue?.violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          jsonPath: "$.@graph[0].offers.priceCurrency",
          rule: "required_for_rich_result",
        }),
        expect.objectContaining({
          jsonPath: "$.@graph[0].offers.availability",
          rule: "invalid_enum",
        }),
      ])
    );

    const articleIssue = issues.find((i) => i.schemaType === "Article");
    expect(articleIssue?.violations.map((v) => v.jsonPath)).toEqual(
      expect.arrayContaining([
        "$.@graph[1].image",
        "$.@graph[1].datePublished",
        "$.@graph[1].author",
      ])
    );

    const syntaxIssue = issues.find((i) => i.schemaType === "InvalidJSON");
    expect(syntaxIssue?.violations[0]?.rule).toBe("syntax_error");
  });

  it("evaluates onpage-rich (pixel width, heading skip, broken og:image) and ai-geo (llms.txt + robots.txt)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/og-missing.jpg")) {
          return new Response(null, { status: 404 });
        }
        if (url.endsWith("/llms.txt")) {
          return new Response(
            "# Shop Test\n\n> Modern store\n\n## Docs\n- [Catalog](https://shop.test/products)",
            { status: 200, headers: { "content-type": "text/markdown" } }
          );
        }
        if (url.endsWith("/robots.txt")) {
          return new Response(
            "User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /",
            { status: 200, headers: { "content-type": "text/plain" } }
          );
        }
        return new Response("Not found", { status: 404 });
      })
    );

    const rendered = createSampleRenderedSnapshot();
    const onPage = await evaluateOnPageRich({
      rendered,
      device: "mobile",
      siteType: "ecommerce",
      verifyOgImage: true,
      noCache: true,
    });

    const titleAudit = onPage.audits.find((a) => a.id === "title-pixel-width");
    expect(titleAudit?.score).toBe(0.5);
    expect(titleAudit?.displayValue).toContain("645px");

    const headingAudit = onPage.audits.find((a) => a.id === "heading-hierarchy");
    expect(headingAudit?.score).toBe(0.5);
    expect(headingAudit?.details?.items).toHaveLength(1);
    expect(Array.isArray(headingAudit?.details?.headings)).toBe(true);

    const ogAudit = onPage.audits.find((a) => a.id === "social-open-graph");
    expect(ogAudit?.score).toBe(0);
    expect(ogAudit?.displayValue).toContain("twitter:card");
    expect(ogAudit?.displayValue).toContain("HTTP 404");

    const aiGeo = await evaluateAiGeo({
      rendered,
      origin: "https://shop.test",
      noCache: true,
    });
    expect(aiGeo.audits.find((a) => a.id === "llms-txt-validity")?.score).toBe(1);
    expect(aiGeo.audits.find((a) => a.id === "ai-crawler-robots")?.score).toBe(0);
    expect(
      aiGeo.audits.find((a) => a.id === "semantic-markdown-readiness")?.score
    ).toBe(1);
  });

  it("correctly parses robots.txt specificity for AI bots", () => {
    const robots = [
      "User-agent: *",
      "Disallow: /",
      "",
      "User-agent: OAI-SearchBot",
      "Allow: /",
    ].join("\n");
    expect(isBotBlockedByRobots(robots, "OAI-SearchBot")).toBe(false);
    expect(isBotBlockedByRobots(robots, "PerplexityBot")).toBe(true);
  });

  it("merges custom categories into LHR so normalizer, inspector (ssr-diff & schema), and exporter work end-to-end", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/llms.txt")) {
          throw new Error("HTTP_TIMEOUT after 4000ms");
        }
        if (url.endsWith("/robots.txt")) {
          return new Response("User-agent: *\nAllow: /", { status: 200 });
        }
        return new Response(null, { status: 404 });
      })
    );

    const rendered = createSampleRenderedSnapshot();
    const ssrEval = evaluateSsrParity({
      rawHtml: "<html><head></head><body><div id='app'></div></body></html>",
      rendered,
    });
    const onPageEval = await evaluateOnPageRich({
      rendered,
      device: "mobile",
      siteType: "ecommerce",
      verifyOgImage: true,
      noCache: true,
    });
    const aiGeoEval = await evaluateAiGeo({
      rendered,
      origin: "https://shop.test",
      noCache: true,
    });

    const baseLhr = {
      requestedUrl: rendered.finalUrl,
      finalDisplayedUrl: rendered.finalUrl,
      fetchTime: "2026-12-11T10:00:00.000Z",
      configSettings: { formFactor: "mobile" },
      categories: {
        seo: {
          id: "seo",
          title: "SEO",
          score: 1,
          auditRefs: [{ id: "document-title", weight: 5 }],
        },
      },
      audits: {
        "document-title": {
          id: "document-title",
          title: "Document has a <title> element",
          score: 1,
          scoreDisplayMode: "binary",
        },
      },
    } as unknown as LighthouseResult;

    mergeCustomEvaluationsIntoLhr(baseLhr, [ssrEval, onPageEval, aiGeoEval]);

    const auditId = "aud_20261211_123456";
    await saveAuditArtifacts(auditId, baseLhr, undefined, tempDir);

    const normalized = normalizeLhrToAuditOutput({
      auditId,
      lhr: baseLhr,
      input: {
        url: rendered.finalUrl,
        mode: "navigation",
        device: "mobile",
        categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"],
        minSeverity: "warning",
        maxIssues: 20,
        saveReport: true,
        noCache: false,
      },
      durationMs: 1200,
      httpStatus: 200,
      redirectHops: 1,
    });

    expect(normalized.meta.httpStatus).toBe(200);
    expect(normalized.meta.redirectHops).toBe(1);
    expect(normalized.scores.seo).toBe(100);
    expect(normalized.scores["ssr-parity"]).toBe(0);
    expect(normalized.runtimeErrors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          issueId: "llms-txt-validity",
          category: "ai-geo",
        }),
      ])
    );

    // Inspector returns evidenceType: "ssr-diff"
    const ssrInspect = await inspectSeoIssue(
      {
        auditId,
        issueId: "ssr-meta-parity",
        groupByPattern: true,
        page: 1,
        pageSize: 5,
        includeSnippet: true,
      },
      tempDir
    );
    expect(ssrInspect.evidenceType).toBe("ssr-diff");
    if (ssrInspect.evidenceType === "ssr-diff") {
      expect(ssrInspect.items.length).toBeGreaterThanOrEqual(2);
    }

    // Inspector returns evidenceType: "schema"
    const schemaInspect = await inspectSeoIssue(
      {
        auditId,
        issueId: "schema-rich-results",
        groupByPattern: true,
        page: 1,
        pageSize: 5,
        includeSnippet: true,
      },
      tempDir
    );
    expect(schemaInspect.evidenceType).toBe("schema");
    if (schemaInspect.evidenceType === "schema") {
      expect(schemaInspect.items[0]?.schemaType).toBe("Product");
      expect(schemaInspect.items[0]?.violations.length).toBeGreaterThanOrEqual(2);
    }

    // Exporter handles ssr-diff and schema issues into SARIF 2.1.0 & Markdown
    const sarifOut = await exportSeoReport(
      {
        auditId,
        format: "sarif",
        minSeverity: "warning",
        includeContent: true,
      },
      tempDir
    );
    expect(sarifOut.rulesExported).toBeGreaterThanOrEqual(4);
    expect(sarifOut.content).toContain("ssr-meta-parity");
    expect(sarifOut.content).toContain("schema-rich-results");

    const mdOut = await exportSeoReport(
      {
        auditId,
        format: "markdown",
        minSeverity: "warning",
        includeContent: true,
      },
      tempDir
    );
    expect(mdOut.content).toContain("`ssr-parity`");
    expect(mdOut.content).toContain("`onpage-rich`");
    expect(mdOut.content).toContain("llms-txt-validity");
  });
});
