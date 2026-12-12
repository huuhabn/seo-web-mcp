import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWordPressRestAction } from "../src/wordpress/client.js";
import {
  inspectElementorData,
  inspectGutenbergContent,
} from "../src/wordpress/inspector.js";

describe("P2 WordPress REST API Fallback & Block Inspector (v1.5.0)", () => {
  beforeEach(() => {
    process.env.WP_SITE_URL = "https://wp-demo.test";
    process.env.WP_MCP_AUTH_TOKEN = "Basic dGVzdDp0b2tlbg==";
  });

  afterEach(() => {
    delete process.env.WP_SITE_URL;
    delete process.env.WP_MCP_AUTH_TOKEN;
    vi.unstubAllGlobals();
  });

  it("inspects Gutenberg blocks and Elementor JSON for missing alt and heading defects", () => {
    const gutenberg = [
      '<!-- wp:heading {"level":1} --><h1>Duplicate Hero H1</h1><!-- /wp:heading -->',
      '<!-- wp:heading {"level":4} --><h4>Skipped H4</h4><!-- /wp:heading -->',
      '<!-- wp:image {"id":12} --><figure class="wp-block-image"><img src="/wp-content/uploads/a.jpg" alt=""/></figure><!-- /wp:image -->',
    ].join("\n");

    const gbFindings = inspectGutenbergContent(gutenberg);
    expect(gbFindings.map((f) => f.issue)).toEqual(
      expect.arrayContaining([
        "duplicate_h1",
        "skipped_heading_level",
        "missing_alt",
      ])
    );

    const elementor = JSON.stringify([
      {
        id: "sec01",
        elType: "section",
        elements: [
          {
            id: "wid_h1",
            elType: "widget",
            widgetType: "heading",
            settings: { header_size: "h1", title: "Secondary H1 Widget" },
          },
          {
            id: "wid_img",
            elType: "widget",
            widgetType: "image",
            settings: {
              image: { id: 99, url: "https://wp-demo.test/wp-content/uploads/hero.webp", alt: "" },
            },
          },
        ],
      },
    ]);

    const elFindings = inspectElementorData(elementor);
    expect(elFindings).toHaveLength(2);
    expect(elFindings[0]).toMatchObject({
      builder: "elementor",
      location: "elementor > #sec01 > #wid_h1",
      issue: "duplicate_h1",
    });
    expect(elFindings[1]).toMatchObject({
      builder: "elementor",
      location: "elementor > #sec01 > #wid_img",
      issue: "missing_alt",
    });
  });

  it("executes resolve-url, update-seo-meta (AIOSEO/SEOPress/Yoast/Rank Math), update-media-alt, and inspect-blocks via WP REST API", async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        calls.push({
          url,
          method: init?.method ?? "GET",
          body: typeof init?.body === "string" ? init.body : undefined,
        });

        if (url.includes("/wp-json/wp/v2/media?search=")) {
          return new Response(
            JSON.stringify([
              {
                id: 412,
                source_url: "https://wp-demo.test/wp-content/uploads/2026/hero.webp",
                alt_text: "",
              },
            ]),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.includes("/wp-json/wp/v2/posts?slug=")) {
          return new Response(
            JSON.stringify([
              {
                id: 77,
                type: "post",
                status: "publish",
                link: "https://wp-demo.test/seo-guide/",
                title: { rendered: "SEO Guide" },
              },
            ]),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.endsWith("/wp-json/wp/v2/posts/77") && init?.method === "POST") {
          return new Response(
            JSON.stringify({ id: 77, type: "post", status: "publish" }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.endsWith("/wp-json/wp/v2/media/412") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              id: 412,
              alt_text: "Hero technical SEO banner",
              source_url: "https://wp-demo.test/wp-content/uploads/2026/hero.webp",
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.includes("/wp-json/wp/v2/posts/77?context=edit")) {
          return new Response(
            JSON.stringify({
              id: 77,
              type: "post",
              title: { raw: "SEO Guide" },
              content: {
                raw: '<!-- wp:image --><img src="/a.jpg" alt="" /><!-- /wp:image -->',
              },
              meta: {
                _elementor_data: JSON.stringify([
                  {
                    id: "e1",
                    elType: "widget",
                    widgetType: "heading",
                    settings: { header_size: "h3", title: "Skipped H3" },
                  },
                ]),
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        return new Response("Not Found", { status: 404 });
      })
    );

    const resolvedPost = await runWordPressRestAction({
      action: "resolve-url",
      url: "https://wp-demo.test/seo-guide/",
    });
    expect(resolvedPost).toMatchObject({ found: true, id: 77, type: "post" });

    // Resized thumbnail URL resolves to original media attachment ID
    const resolvedMedia = await runWordPressRestAction({
      action: "resolve-url",
      url: "https://wp-demo.test/wp-content/uploads/2026/hero-768x432.webp",
    });
    expect(resolvedMedia).toMatchObject({ found: true, id: 412, type: "attachment" });

    const metaRes = await runWordPressRestAction({
      action: "update-seo-meta",
      postId: 77,
      seoPlugin: "auto",
      seoTitle: "Technical SEO Guide 2026",
      metaDesc: "Complete WordPress SEO guide.",
    });
    expect(metaRes.updatedFields).toEqual(
      expect.arrayContaining([
        "_yoast_wpseo_title",
        "rank_math_title",
        "_aioseo_title",
        "_seopress_titles_title",
      ])
    );

    const altRes = await runWordPressRestAction({
      action: "update-media-alt",
      attachmentId: 412,
      altText: "Hero technical SEO banner",
    });
    expect(altRes).toMatchObject({
      attachmentId: 412,
      altText: "Hero technical SEO banner",
    });

    const blocksRes = await runWordPressRestAction({
      action: "inspect-blocks",
      postId: 77,
    });
    expect(blocksRes).toMatchObject({
      postId: 77,
      hasElementorData: true,
      totalFindings: 2,
    });
    expect(calls.length).toBeGreaterThanOrEqual(5);
  });
});
