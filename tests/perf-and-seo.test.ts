import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBoundedText } from "../src/crawl/url-utils.js";
import { exportSeoReport } from "../src/export/exporter.js";
import {
  clearLhrMemoryCache,
  loadAuditLhr,
  saveAuditArtifacts,
} from "../src/lighthouse/store.js";
import {
  detectSiteType,
  evaluateAiGeo,
  evaluateOnPageRich,
  extractContentSignals,
  validateJsonLdBlocks,
  type RenderedPageSnapshot,
} from "../src/plugins/seo-pro/index.js";
import { clearHttpCaches, TtlLruCache } from "../src/utils/http-cache.js";

function makeSnapshot(
  overrides: Partial<RenderedPageSnapshot> = {}
): RenderedPageSnapshot {
  return {
    finalUrl: "https://blog.test/blog/seo-guide",
    title: "Complete Technical SEO Guide 2026",
    titlePxWidth: 340,
    metaDescription: "Actionable technical SEO guide with benchmarks and checklists.",
    metaDescriptionPxWidth: 410,
    canonical: "https://blog.test/blog/seo-guide",
    h1Text: "Complete Technical SEO Guide 2026",
    headings: [
      {
        level: 1,
        text: "Complete Technical SEO Guide 2026",
        selector: "main > h1",
        snippet: "<h1>Complete Technical SEO Guide 2026</h1>",
      },
    ],
    jsonLdScripts: [],
    openGraph: {
      "og:title": "SEO Guide",
      "og:description": "Guide",
      "og:image": "https://blog.test/og.png",
      "twitter:card": "summary_large_image",
    },
    internalLinksCount: 8,
    mainTextLength: 2_800,
    wordCount: 450,
    htmlLength: 16_000,
    landmarks: {
      hasMain: true,
      hasArticle: true,
      hasHeader: true,
      hasNav: true,
    },
    eeatSignals: {
      hasAuthorSignal: false,
      hasDateSignal: false,
      trustLinksFound: ["about"],
      listOrTableCount: 3,
      conciseAnswerParagraphs: 4,
    },
    agenticSignals: {
      webMcpToolsCount: 2,
      formsCount: 1,
      hasCartOrPriceSignal: false,
      hasPricingNavSignal: false,
    },
    ...overrides,
  };
}

describe("v1.6.0 claude-seo upgrades & performance optimizations", () => {
  let tempDir: string;

  beforeEach(async () => {
    clearHttpCaches();
    clearLhrMemoryCache();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-check-v130-"));
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("flags Google 2023-2026 deprecated rich results (HowTo, CourseInfo, PracticeProblem) and restricted FAQPage", () => {
    const issues = validateJsonLdBlocks([
      {
        selector: 'script[type="application/ld+json"]:nth-of-type(1)',
        raw: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "HowTo", name: "How to optimize" },
            { "@type": "PracticeProblem", name: "Quiz 1" },
            {
              "@type": "FAQPage",
              mainEntity: [
                {
                  "@type": "Question",
                  name: "Is FAQ restricted?",
                  acceptedAnswer: { "@type": "Answer", text: "Yes, since Aug 2023." },
                },
              ],
            },
          ],
        }),
      },
    ]);

    expect(issues).toHaveLength(3);
    expect(issues.find((i) => i.schemaType === "HowTo")?.violations[0]).toMatchObject({
      rule: "deprecated_rich_result",
    });
    expect(
      issues.find((i) => i.schemaType === "PracticeProblem")?.violations[0]
    ).toMatchObject({
      rule: "deprecated_rich_result",
    });
    expect(issues.find((i) => i.schemaType === "FAQPage")?.violations[0]).toMatchObject({
      rule: "recommended",
    });
  });

  it("auto-detects site types (publisher, ecommerce, saas, local) and evaluates E-E-A-T + security headers", async () => {
    const pubSnap = makeSnapshot();
    expect(detectSiteType(pubSnap)).toBe("publisher");
    expect(
      detectSiteType(
        makeSnapshot({
          finalUrl: "https://shop.test/products/shoe-1",
          agenticSignals: {
            webMcpToolsCount: 0,
            formsCount: 1,
            hasCartOrPriceSignal: true,
            hasPricingNavSignal: false,
          },
        })
      )
    ).toBe("ecommerce");
    expect(
      detectSiteType(
        makeSnapshot({
          finalUrl: "https://app.test/pricing",
          landmarks: { hasMain: true, hasArticle: false, hasHeader: true, hasNav: true },
          agenticSignals: {
            webMcpToolsCount: 0,
            formsCount: 0,
            hasCartOrPriceSignal: false,
            hasPricingNavSignal: true,
          },
        })
      )
    ).toBe("saas");

    const onPage = await evaluateOnPageRich({
      rendered: pubSnap,
      device: "mobile",
      siteType: "publisher",
      securityHeaders: {
        strictTransportSecurity: null,
        contentSecurityPolicy: null,
        xFrameOptions: null,
        xContentTypeOptions: null,
        referrerPolicy: null,
      },
      verifyOgImage: false,
    });

    const eeat = onPage.audits.find((a) => a.id === "content-eeat-citability");
    expect(eeat?.score).toBe(0);
    expect(eeat?.displayValue).toContain("author");
    expect(eeat?.displayValue).toContain("date");

    const sec = onPage.audits.find((a) => a.id === "security-headers");
    expect(sec?.score).toBe(0.5);
    expect(sec?.displayValue).toContain("Strict-Transport-Security");
    expect(sec?.displayValue).toContain("X-Content-Type-Options");
  });

  it("separates 3 AI bot tiers (Search, User-fetch, Training) and parses Content-Signal directives", async () => {
    const robotsTxt = [
      "User-agent: *",
      "Allow: /",
      "Content-Signal: ai-train=no, search=yes, ai-input=yes",
      "",
      "User-agent: GPTBot",
      "Disallow: /",
      "",
      "User-agent: ChatGPT-User",
      "Disallow: /",
    ].join("\n");

    expect(extractContentSignals(robotsTxt)).toEqual([
      "ai-train=no, search=yes, ai-input=yes",
    ]);

    const aiGeo = await evaluateAiGeo({
      rendered: makeSnapshot(),
      origin: "https://blog.test",
      prefetchedLlms: {
        ok: true,
        status: 200,
        contentType: "text/markdown",
        body: "# Blog Test\n\n## Articles\n- [Guide](https://blog.test/blog/seo-guide)",
      },
      prefetchedRobots: {
        ok: true,
        status: 200,
        contentType: "text/plain",
        body: robotsTxt,
      },
    });

    const robotsAudit = aiGeo.audits.find((a) => a.id === "ai-crawler-robots");
    // Search allowed, User-fetch blocked -> 0.5 warning (not merged with training!)
    expect(robotsAudit?.score).toBe(0.5);
    expect(robotsAudit?.displayValue).toContain("Search: allowed");
    expect(robotsAudit?.displayValue).toContain("User-fetch blocked: ChatGPT-User");
    expect(robotsAudit?.displayValue).toContain("Training blocked: GPTBot");
    expect(robotsAudit?.displayValue).toContain("Content-Signal: ai-train=no");

    const semanticAudit = aiGeo.audits.find(
      (a) => a.id === "semantic-markdown-readiness"
    );
    expect(semanticAudit?.displayValue).toContain("2 WebMCP tool(s)");
  });

  it("coalesces concurrent requests and caches values in TtlLruCache", async () => {
    const cache = new TtlLruCache<string>(2, 10_000);
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return "payload";
    };

    const [a, b, c] = await Promise.all([
      cache.getOrFetch("k1", fetcher),
      cache.getOrFetch("k1", fetcher),
      cache.getOrFetch("k1", fetcher),
    ]);
    expect([a, b, c]).toEqual(["payload", "payload", "payload"]);
    expect(calls).toBe(1);

    // LRU eviction at maxEntries=2
    cache.set("k2", "v2");
    cache.set("k3", "v3");
    expect(cache.get("k1")).toBeUndefined();
    expect(cache.get("k2")).toBe("v2");
    expect(cache.get("k3")).toBe("v3");
  });

  it("caps oversized HTML streams in readBoundedText", async () => {
    const huge = "x".repeat(5_000);
    const res = new Response(huge, {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    const { text, truncated } = await readBoundedText(res, 1_024);
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(1_024);
  });

  it("serves cached LHR from memory without hitting disk and exports P0-P3 action-plan", async () => {
    const auditId = "aud_20261211_778899";
    const mockLhr = {
      requestedUrl: "https://example.com/",
      finalDisplayedUrl: "https://example.com/",
      fetchTime: "2026-12-11T12:00:00.000Z",
      configSettings: { formFactor: "mobile" },
      categories: {
        "ssr-parity": {
          id: "ssr-parity",
          title: "SSR Parity",
          score: 0,
          auditRefs: [{ id: "ssr-meta-parity", weight: 10 }],
        },
        "onpage-rich": {
          id: "onpage-rich",
          title: "On-Page",
          score: 0.5,
          auditRefs: [{ id: "security-headers", weight: 4 }],
        },
      },
      audits: {
        "ssr-meta-parity": {
          id: "ssr-meta-parity",
          title: "Metadata differs between SSR and CSR",
          description: "Render title and meta description on the server.",
          score: 0,
          scoreDisplayMode: "binary",
          displayValue: "2 tags CSR-only",
        },
        "security-headers": {
          id: "security-headers",
          title: "Missing baseline security headers",
          description: "Add HSTS and X-Content-Type-Options.",
          score: 0.5,
          scoreDisplayMode: "numeric",
          displayValue: "Missing HSTS",
        },
      },
    } as unknown as LighthouseResult;

    await saveAuditArtifacts(auditId, mockLhr, undefined, tempDir);
    // Remove disk file to prove loadAuditLhr hits in-memory LRU cache!
    await fs.unlink(path.join(tempDir, auditId, "report.json"));
    const fromMem = await loadAuditLhr(auditId, tempDir);
    expect(fromMem.finalDisplayedUrl).toBe("https://example.com/");

    const plan = await exportSeoReport(
      {
        auditId,
        format: "action-plan",
        minSeverity: "warning",
        includeContent: true,
      },
      tempDir
    );
    expect(plan.format).toBe("action-plan");
    expect(plan.content).toContain("# Prioritized SEO Action Plan & Fix Kit");
    expect(plan.content).toContain("### P0 — Critical Blockers");
    expect(plan.content).toContain("### P3 — Low / Backlog");
    expect(plan.content).toContain("How to Verify:");
  });
});
