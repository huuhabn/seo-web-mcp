import { afterEach, describe, expect, it, vi } from "vitest";
import { buildContentBrief } from "../src/content/brief-builder.js";
import { scoreArticleContent } from "../src/content/scorer.js";
import { discoverContentTrends } from "../src/content/trends-researcher.js";

describe("v1.7.0 SEO Article Writing (Brief & Scorer)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds a structured SEO content brief from manual competitor URLs", async () => {
    const sampleHtml = `
      <!doctype html>
      <html>
        <head>
          <title>Coco Coir Mat Guide</title>
          <script type="application/ld+json">{"@type":"Article"}</script>
        </head>
        <body>
          <main>
            <h1>Coco Coir Mat Guide</h1>
            <h2>Benefits of Coco Coir Mats</h2>
            <h3>Durability & Drainage</h3>
            <h2>How to Install Coir Erosion Control</h2>
            <p>${"Coco coir mat provides natural erosion control and moisture retention. ".repeat(40)}</p>
            <img src="/a.jpg" alt="Coir mat" />
          </main>
        </body>
      </html>
    `;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(sampleHtml, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        })
      )
    );

    const brief = await buildContentBrief({
      keyword: "coco coir mat",
      country: "us",
      lang: "en",
      competitorUrls: ["https://example.com/coir-mat-guide"],
      includeGsc: false,
      includeInternalLinks: false,
    });

    expect(brief.serpSource).toBe("manual");
    expect(brief.competitorsAnalyzed).toHaveLength(1);
    expect(brief.competitorsAnalyzed[0]?.schemaTypes).toContain("Article");
    expect(brief.headingOutline.some((h) => h.level === "H2" && h.text.includes("Benefits"))).toBe(true);
    expect(brief.targetWordCount.recommended).toBeGreaterThanOrEqual(600);
  });

  it("scores a well-structured SEO article high and flags keyword stuffing & retired schemas", () => {
    const goodBody = [
      "## Key Takeaways",
      "- Natural fiber with high durability",
      "- Ideal for slope stabilization",
      "",
      "## Benefits of Coco Coir Mat",
      `A coco coir mat helps prevent soil erosion while supporting vegetation growth. ${"Natural coconut husk fibers retain moisture and allow seedlings to establish strong root systems on steep embankments. ".repeat(30)}`,
      "See our [coir geotextile specs](/products/coir-geotextile) and [installation guide](/guides/install).",
      "![Coco coir mat installation](/images/coir.jpg)",
      "",
      "## Frequently Asked Questions",
      "### How long does a coco coir mat last?",
      "Typically 2 to 5 years depending on climate and weave density.",
    ].join("\n");

    const goodScore = scoreArticleContent({
      keyword: "coco coir mat",
      title: "Coco Coir Mat: Complete Guide & Best Practices (2026)",
      metaDescription:
        "Learn how coco coir mat prevents soil erosion, improves drainage, and supports landscaping projects with specs and installation tips.",
      content: goodBody,
      targetWordCount: 300,
      paaQuestions: ["How long does a coco coir mat last?"],
      jsonLd: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Article",
        headline: "Coco Coir Mat Guide",
      }),
    });

    expect(goodScore.score).toBeGreaterThanOrEqual(85);
    expect(["A", "B"]).toContain(goodScore.grade);
    expect(goodScore.fixes).toHaveLength(0);

    // Now test keyword stuffing + retired HowTo schema
    const badScore = scoreArticleContent({
      keyword: "coco coir mat",
      title: "Short",
      metaDescription: "Too short",
      content: "coco coir mat ".repeat(40),
      targetWordCount: 1200,
      jsonLd: JSON.stringify({ "@type": "HowTo" }),
    });

    expect(badScore.score).toBeLessThan(60);
    expect(badScore.fixes.some((f) => f.includes("stuffing"))).toBe(true);
    expect(badScore.fixes.some((f) => f.includes("HowTo"))).toBe(true);
  });

  it("auto-detects multilingual hreflang alternates and produces localizedBriefs", async () => {
    const prevKey = process.env.SERPER_API_KEY;
    process.env.SERPER_API_KEY = "test-key";
    try {
      const homeHtml = `
      <!doctype html>
      <html lang="en">
        <head>
          <link rel="alternate" hreflang="en" href="https://ecocoir.vn/" />
          <link rel="alternate" hreflang="vi" href="https://ecocoir.vn/vi/" />
        </head>
        <body><h1>Ecocoir</h1></body>
      </html>
    `;
      const compHtml = `
      <!doctype html>
      <html>
        <head><title>Coir Mat</title></head>
        <body><main><h1>Coir Mat</h1><h2>Uses</h2><p>${"Coir mat erosion control. ".repeat(30)}</p></main></body>
      </html>
    `;

      vi.stubGlobal(
        "fetch",
        vi.fn().mockImplementation(async (url: string) => {
          const s = String(url);
          if (s.includes("google.serper.dev")) {
            return new Response(
              JSON.stringify({
                organic: [{ position: 1, link: "https://example.com/coir-vi", title: "Thảm xơ dừa" }],
              }),
              { status: 200 }
            );
          }
          if (s.startsWith("https://ecocoir.vn")) {
            return new Response(homeHtml, { status: 200 });
          }
          return new Response(compHtml, { status: 200 });
        })
      );

      const brief = await buildContentBrief({
        keyword: "coco coir mat",
        url: "https://ecocoir.vn",
        country: "us",
        lang: "en",
        languages: [
          { lang: "en", country: "us", keyword: "coco coir mat" },
          { lang: "vi", country: "vn", keyword: "thảm xơ dừa" },
        ],
        competitorUrls: ["https://example.com/coir"],
        includeGsc: false,
        includeInternalLinks: false,
      });

      expect(brief.isMultilingualSite).toBe(true);
      expect(brief.detectedLanguages.map((d) => d.lang)).toEqual(["en", "vi"]);
      expect(brief.localizedBriefs).toHaveLength(2);
      expect(brief.localizedBriefs[1]?.lang).toBe("vi");
      expect(brief.localizedBriefs[1]?.keyword).toBe("thảm xơ dừa");
    } finally {
      if (prevKey === undefined) delete process.env.SERPER_API_KEY;
      else process.env.SERPER_API_KEY = prevKey;
    }
  });

  it("discovers trending news via Google News RSS and tailors brief for intentional angle & news articleType", async () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Vietnam Coir Exports Rise 18% in 2026 - VietnamPlus</title>
          <link>https://example.com/news/coir-exports</link>
          <pubDate>Sat, 12 Dec 2026 08:00:00 GMT</pubDate>
          <source>VietnamPlus</source>
        </item>
      </channel></rss>`;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (String(url).includes("news.google.com/rss")) {
          return new Response(rssXml, { status: 200, headers: { "Content-Type": "application/xml" } });
        }
        return new Response("<html><head><title>Ref</title></head><body><main><h1>Ref</h1></main></body></html>", { status: 200 });
      })
    );

    const trends = await discoverContentTrends({
      topic: "coco coir",
      country: "vn",
      lang: "vi",
      category: "tin-tuc",
      maxTopics: 5,
    });
    expect(trends.topics).toHaveLength(1);
    expect(trends.topics[0]?.source).toBe("google-news-rss");
    expect(trends.topics[0]?.publisher).toBe("VietnamPlus");

    const newsBrief = await buildContentBrief({
      keyword: "xuất khẩu thảm xơ dừa",
      country: "vn",
      lang: "vi",
      articleType: "news",
      angle: "Cơ hội xuất khẩu sang Hàn Quốc 2026",
      category: "tin-tuc",
      competitorUrls: ["https://example.com/ref"],
      includeGsc: false,
      includeInternalLinks: false,
    });
    expect(newsBrief.articleType).toBe("news");
    expect(newsBrief.requireSources).toBe(true);
    expect(newsBrief.angle).toBe("Cơ hội xuất khẩu sang Hàn Quốc 2026");
    expect(newsBrief.category).toBe("tin-tuc");
    expect(newsBrief.schemaRecommendations[0]).toContain("NewsArticle");

    const missingSourceScore = scoreArticleContent({
      keyword: "xuất khẩu thảm xơ dừa",
      lang: "vi",
      title: "Thảm Xơ Dừa Xuất Khẩu Hàn Quốc 2026: Tiêu Chuẩn Kiểm Dịch",
      metaDescription:
        "Phân tích tiêu chuẩn kiểm dịch thực vật (APQA), độ ẩm dưới 15%, xử lý pallet ISPM 15 khi xuất khẩu thảm xơ dừa sang Hàn Quốc 2026.",
      content: "## Tóm tắt\n- Thông tin cơ bản\n## Nội dung\n## Kết luận",
      targetWordCount: 100,
      requireSources: true,
    });
    expect(missingSourceScore.checks.some((c) => c.id === "external-sources" && !c.passed)).toBe(true);
  });
});
