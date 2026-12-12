import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  diffAgainstSeoBaseline,
  listSeoBaselines,
  saveSeoBaseline,
} from "../src/baseline/manager.js";
import {
  clearLhrMemoryCache,
  saveAuditArtifacts,
} from "../src/lighthouse/store.js";
import {
  evaluateOnPageRich,
  extractSchemaImageCandidates,
  validateJsonLdBlocks,
  type RenderedPageSnapshot,
} from "../src/plugins/seo-pro/index.js";
import { clearHttpCaches } from "../src/utils/http-cache.js";

function makeSnapshot(
  overrides: Partial<RenderedPageSnapshot> = {}
): RenderedPageSnapshot {
  return {
    finalUrl: "https://saas.test/features",
    title: "Vexaltrix SaaS Automation Platform",
    titlePxWidth: 320,
    metaDescription: "Automate B2B workflows with multi-tenant SaaS infrastructure.",
    metaDescriptionPxWidth: 380,
    canonical: "https://saas.test/features",
    h1Text: "Vexaltrix SaaS Automation",
    headings: [
      {
        level: 1,
        text: "Vexaltrix SaaS Automation",
        selector: "main > h1",
        snippet: "<h1>Vexaltrix SaaS Automation</h1>",
      },
    ],
    jsonLdScripts: [],
    openGraph: {
      "og:title": "Vexaltrix",
      "og:description": "B2B SaaS",
      "og:image": "https://saas.test/og.webp",
      "twitter:card": "summary_large_image",
    },
    internalLinksCount: 10,
    mainTextLength: 1800,
    wordCount: 310,
    htmlLength: 12000,
    landmarks: { hasMain: true, hasArticle: false, hasHeader: true, hasNav: true },
    eeatSignals: {
      hasAuthorSignal: true,
      hasDateSignal: true,
      trustLinksFound: ["about", "contact", "privacy"],
      listOrTableCount: 2,
      conciseAnswerParagraphs: 3,
    },
    agenticSignals: {
      webMcpToolsCount: 0,
      formsCount: 1,
      hasCartOrPriceSignal: false,
      hasPricingNavSignal: true,
    },
    ...overrides,
  };
}

describe("P1 Core Engine Upgrades (v1.4.0)", () => {
  let tempDir: string;

  beforeEach(async () => {
    clearHttpCaches();
    clearLhrMemoryCache();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-check-p1-"));
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("validates expanded Schema.org Rich Results types (LocalBusiness, SoftwareApplication, Event, VideoObject, JobPosting, Review, AggregateRating)", () => {
    const issues = validateJsonLdBlocks([
      {
        selector: 'script[type="application/ld+json"]:nth-of-type(1)',
        raw: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "LocalBusiness", name: "Coffee Lab" },
            { "@type": "SoftwareApplication", name: "Vexaltrix CLI" },
            { "@type": "Event", name: "Dev Summit 2026" },
            { "@type": "VideoObject", name: "Product Demo" },
            { "@type": "JobPosting", title: "Senior Engineer" },
            { "@type": "Review", author: { "@type": "Person", name: "An" } },
            { "@type": "AggregateRating", ratingValue: 4.8 },
          ],
        }),
      },
    ]);

    expect(issues).toHaveLength(7);
    expect(
      issues.find((i) => i.schemaType === "LocalBusiness")?.violations.map((v) => v.jsonPath)
    ).toEqual(
      expect.arrayContaining([
        "$.@graph[0].address",
        "$.@graph[0].telephone",
        "$.@graph[0].geo",
        "$.@graph[0].openingHoursSpecification",
      ])
    );
    expect(
      issues.find((i) => i.schemaType === "SoftwareApplication")?.violations.map((v) => v.jsonPath)
    ).toEqual(expect.arrayContaining(["$.@graph[1].offers"]));
    expect(
      issues.find((i) => i.schemaType === "Event")?.violations.map((v) => v.jsonPath)
    ).toEqual(expect.arrayContaining(["$.@graph[2].startDate", "$.@graph[2].location"]));
    expect(
      issues.find((i) => i.schemaType === "VideoObject")?.violations.map((v) => v.jsonPath)
    ).toEqual(
      expect.arrayContaining([
        "$.@graph[3].description",
        "$.@graph[3].thumbnailUrl",
        "$.@graph[3].uploadDate",
      ])
    );
    expect(
      issues.find((i) => i.schemaType === "JobPosting")?.violations.map((v) => v.jsonPath)
    ).toEqual(
      expect.arrayContaining([
        "$.@graph[4].description",
        "$.@graph[4].datePosted",
        "$.@graph[4].hiringOrganization",
        "$.@graph[4].jobLocation",
      ])
    );
    expect(
      issues.find((i) => i.schemaType === "Review")?.violations.map((v) => v.jsonPath)
    ).toEqual(
      expect.arrayContaining([
        "$.@graph[5].itemReviewed",
        "$.@graph[5].reviewRating.ratingValue",
      ])
    );
    expect(
      issues.find((i) => i.schemaType === "AggregateRating")?.violations.map((v) => v.jsonPath)
    ).toEqual(expect.arrayContaining(["$.@graph[6].ratingCount"]));
  });

  it("verifies HTTP 200 for JSON-LD schema images and detects media-optimization defects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("broken-schema-img.jpg")) {
          return new Response(null, { status: 404 });
        }
        return new Response(null, {
          status: 200,
          headers: { "content-type": "image/webp" },
        });
      })
    );

    const snap = makeSnapshot({
      jsonLdScripts: [
        {
          selector: 'script[type="application/ld+json"]:nth-of-type(1)',
          raw: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Organization",
            name: "Vexaltrix",
            url: "https://saas.test",
            logo: "https://saas.test/broken-schema-img.jpg",
          }),
        },
      ],
      mediaAssets: [
        {
          selector: "section.hero > img.hero-banner",
          snippet: '<img class="hero-banner" src="/hero.jpg" loading="lazy">',
          src: "https://saas.test/hero.jpg",
          hasWidthAttr: false,
          hasHeightAttr: false,
          loadingAttr: "lazy",
          isAboveFold: true,
          naturalWidth: 1600,
          naturalHeight: 900,
          transferSizeBytes: 340 * 1024,
        },
        {
          selector: "footer > img.badge",
          snippet: '<img class="badge" src="/badge.webp" width="120" height="40">',
          src: "https://saas.test/badge.webp",
          hasWidthAttr: true,
          hasHeightAttr: true,
          loadingAttr: "lazy",
          isAboveFold: false,
          naturalWidth: 120,
          naturalHeight: 40,
          transferSizeBytes: 12 * 1024,
        },
      ],
    });

    expect(extractSchemaImageCandidates(snap.jsonLdScripts)).toHaveLength(1);

    const onPage = await evaluateOnPageRich({
      rendered: snap,
      device: "mobile",
      siteType: "saas",
      verifyOgImage: true,
      verifySchemaImages: true,
      noCache: true,
    });

    const schemaAudit = onPage.audits.find((a) => a.id === "schema-rich-results");
    expect(schemaAudit?.score).toBe(0);
    expect(schemaAudit?.details?.seoEvidenceType).toBe("schema");

    const mediaAudit = onPage.audits.find((a) => a.id === "media-optimization");
    expect(mediaAudit?.score).toBe(0);
    expect(mediaAudit?.details?.items).toHaveLength(1);
    const firstMedia = mediaAudit?.details?.items[0] as { text?: string };
    expect(firstMedia.text).toContain('loading="lazy"');
    expect(firstMedia.text).toContain("width/height");
    expect(firstMedia.text).toContain("WebP/AVIF");
  });

  it("saves, lists, and diffs Git branch baselines cleanly", async () => {
    const dataDir = path.join(tempDir, "data");
    const baselineDir = path.join(tempDir, "baselines");

    const baseId = "aud_20261211_aa1101";
    const prId = "aud_20261211_aa1102";

    await saveAuditArtifacts(
      baseId,
      {
        requestedUrl: "https://saas.test/",
        finalDisplayedUrl: "https://saas.test/",
        configSettings: { formFactor: "mobile" },
        categories: {
          seo: {
            id: "seo",
            title: "SEO",
            score: 0.9,
            auditRefs: [
              { id: "meta-description", weight: 8 },
              { id: "image-alt", weight: 5 },
            ],
          },
        },
        audits: {
          "meta-description": {
            id: "meta-description",
            title: "Missing meta description",
            score: 1,
            scoreDisplayMode: "binary",
          },
          "image-alt": {
            id: "image-alt",
            title: "Images missing alt",
            score: 0,
            scoreDisplayMode: "binary",
            details: { type: "table", items: [{}, {}] },
          },
        },
      } as unknown as LighthouseResult,
      undefined,
      dataDir
    );

    await saveAuditArtifacts(
      prId,
      {
        requestedUrl: "https://saas.test/",
        finalDisplayedUrl: "https://saas.test/",
        configSettings: { formFactor: "mobile" },
        categories: {
          seo: {
            id: "seo",
            title: "SEO",
            score: 0.7,
            auditRefs: [
              { id: "meta-description", weight: 8 },
              { id: "image-alt", weight: 5 },
            ],
          },
        },
        audits: {
          "meta-description": {
            id: "meta-description",
            title: "Missing meta description",
            score: 0,
            scoreDisplayMode: "binary",
            details: { type: "table", items: [{}] },
          },
          "image-alt": {
            id: "image-alt",
            title: "Images missing alt",
            score: 1,
            scoreDisplayMode: "binary",
          },
        },
      } as unknown as LighthouseResult,
      undefined,
      dataDir
    );

    const saved = await saveSeoBaseline({
      auditId: baseId,
      branch: "main",
      baselineDir,
      dataDir,
    });
    expect(saved.snapshot.branch).toBe("main");
    expect(saved.snapshot.scores.seo).toBe(90);

    const list = await listSeoBaselines(baselineDir);
    expect(list).toHaveLength(1);
    expect(list[0]?.branch).toBe("main");

    const diff = await diffAgainstSeoBaseline({
      targetAuditId: prId,
      branch: "main",
      baselineDir,
      dataDir,
    });
    expect(diff.verdict).toBe("mixed");
    expect(diff.scoreDeltas.seo).toEqual({ baseline: 90, target: 70, delta: -20 });
    expect(diff.fixed.map((f) => f.issueId)).toEqual(["image-alt"]);
    expect(diff.regressed.map((r) => r.issueId)).toEqual(["meta-description"]);
  });
});
