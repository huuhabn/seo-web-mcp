import { afterEach, describe, expect, it, vi } from "vitest";
import { runSeoCrawlAudit } from "../src/crawl/analyzer.js";

type MockRoute = {
  status: number;
  body?: string;
  headers?: Record<string, string>;
  delayMs?: number;
};

function htmlResponse(html: string, headers: Record<string, string> = {}): MockRoute {
  return {
    status: 200,
    body: html,
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  };
}

function xmlResponse(xml: string): MockRoute {
  return {
    status: 200,
    body: xml,
    headers: { "content-type": "application/xml" },
  };
}

function redirectResponse(status: 301 | 302 | 307 | 308, location: string): MockRoute {
  return {
    status,
    headers: { location },
  };
}

function stubFetchRouter(
  routes: Record<string, MockRoute>,
  hooks?: { onStart?: () => void; onEnd?: () => void }
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      hooks?.onStart?.();
      try {
        const route = routes[url];
        if (!route) {
          return new Response("Not Found", {
            status: 404,
            headers: { "content-type": "text/html" },
          });
        }
        if (route.delayMs) {
          await new Promise((r) => setTimeout(r, route.delayMs));
        }
        return new Response(route.body ?? null, {
          status: route.status,
          headers: route.headers,
        });
      } finally {
        hooks?.onEnd?.();
      }
    })
  );
}

describe("runSeoCrawlAudit", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("detects duplicate metadata (ignoring noindex/canonical), orphan pages, redirect chains, loops, and broken links", async () => {
    const origin = "https://example.test";
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>${origin}/</loc></url>
        <url><loc>${origin}/product-a</loc></url>
        <url><loc>${origin}/product-b</loc></url>
        <url><loc>${origin}/noindex-dup</loc></url>
        <url><loc>${origin}/canonical-dup</loc></url>
        <url><loc>${origin}/orphan-page</loc></url>
        <url><loc>${origin}/old-promo</loc></url>
        <url><loc>${origin}/loop-a</loc></url>
        <url><loc>${origin}/broken-link</loc></url>
      </urlset>`;

    stubFetchRouter({
      [`${origin}/robots.txt`]: {
        status: 200,
        body: `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml`,
        headers: { "content-type": "text/plain" },
      },
      [`${origin}/sitemap.xml`]: xmlResponse(sitemapXml),
      [`${origin}/`]: htmlResponse(`
        <html>
          <head>
            <title>Home Page</title>
            <meta name="description" content="Home description">
          </head>
          <body>
            <h1>Welcome</h1>
            <a href="/product-a">Product A</a>
            <a href="/product-b">Product B</a>
            <a href="/noindex-dup">Noindex Dup</a>
            <a href="/canonical-dup">Canonical Dup</a>
            <a href="/final-promo">Final Promo</a>
            <a href="/broken-link">Broken</a>
          </body>
        </html>
      `),
      [`${origin}/product-a`]: htmlResponse(`
        <html>
          <head>
            <title>Shared Product Title</title>
            <meta name="description" content="Shared Meta Description">
          </head>
          <body><h1>Shared Heading</h1></body>
        </html>
      `),
      [`${origin}/product-b`]: htmlResponse(`
        <html>
          <head>
            <title>Shared Product Title</title>
            <meta name="description" content="Shared Meta Description">
          </head>
          <body><h1>Shared Heading</h1></body>
        </html>
      `),
      [`${origin}/noindex-dup`]: htmlResponse(`
        <html>
          <head>
            <meta name="robots" content="noindex, follow">
            <title>Shared Product Title</title>
            <meta name="description" content="Shared Meta Description">
          </head>
          <body><h1>Shared Heading</h1></body>
        </html>
      `),
      [`${origin}/canonical-dup`]: htmlResponse(`
        <html>
          <head>
            <link rel="canonical" href="${origin}/product-a">
            <title>Shared Product Title</title>
            <meta name="description" content="Shared Meta Description">
          </head>
          <body><h1>Shared Heading</h1></body>
        </html>
      `),
      [`${origin}/orphan-page`]: htmlResponse(`
        <html>
          <head>
            <title>Orphan Unique Title</title>
            <meta name="description" content="Orphan unique desc">
          </head>
          <body><h1>Orphan H1</h1></body>
        </html>
      `),
      [`${origin}/old-promo`]: redirectResponse(301, "/mid-promo"),
      [`${origin}/mid-promo`]: redirectResponse(302, "/final-promo"),
      [`${origin}/final-promo`]: htmlResponse(`
        <html>
          <head>
            <title>Final Promo</title>
            <meta name="description" content="Promo details">
          </head>
          <body><h1>Promo</h1></body>
        </html>
      `),
      [`${origin}/loop-a`]: redirectResponse(301, "/loop-b"),
      [`${origin}/loop-b`]: redirectResponse(301, "/loop-a"),
      [`${origin}/broken-link`]: {
        status: 404,
        body: "Not Found",
        headers: { "content-type": "text/html" },
      },
    });

    const result = await runSeoCrawlAudit({
      startUrl: `${origin}/`,
      maxPages: 30,
      concurrency: 4,
      delayMs: 0,
      followInternalLinks: true,
      maxGroupsPerIssue: 10,
      maxUrlsPerGroup: 5,
      saveReport: false,
    });

    expect(result.meta.partialCrawl).toBe(false);
    expect(result.meta.sitemapSources).toEqual([`${origin}/sitemap.xml`]);

    expect(result.summary.duplicateTitleGroups).toBe(1);
    expect(result.issues.duplicates.titles[0]).toMatchObject({
      value: "Shared Product Title",
      count: 2,
    });
    expect(result.issues.duplicates.titles[0].urls.sort()).toEqual([
      `${origin}/product-a`,
      `${origin}/product-b`,
    ]);
    expect(result.summary.duplicateDescriptionGroups).toBe(1);
    expect(result.summary.duplicateH1Groups).toBe(1);

    expect(result.issues.orphanPages.isPartialWarning).toBe(false);
    expect(result.issues.orphanPages.urls).toEqual([`${origin}/orphan-page`]);

    expect(result.summary.redirectIssuesCount).toBe(2);
    const chain = result.issues.redirectIssues.find((r) => r.kind === "chain");
    expect(chain).toMatchObject({
      startUrl: `${origin}/old-promo`,
      hopCount: 2,
      finalUrl: `${origin}/final-promo`,
    });
    const loop = result.issues.redirectIssues.find((r) => r.kind === "loop");
    expect(loop).toMatchObject({
      startUrl: `${origin}/loop-a`,
      kind: "loop",
    });

    expect(result.summary.brokenPagesCount).toBe(1);
    expect(result.issues.brokenPages[0]).toMatchObject({
      url: `${origin}/broken-link`,
      status: 404,
      linkedFromSample: [`${origin}/`],
    });
  });

  it("detects all 4 hreflang mismatch kinds", async () => {
    const origin = "https://i18n.test";
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>${origin}/en</loc></url>
        <url><loc>${origin}/vi</loc></url>
        <url><loc>${origin}/ja</loc></url>
        <url><loc>${origin}/fr</loc></url>
      </urlset>`;

    stubFetchRouter({
      [`${origin}/robots.txt`]: { status: 404 },
      [`${origin}/sitemap.xml`]: xmlResponse(sitemapXml),
      [`${origin}/en`]: htmlResponse(`
        <html>
          <head>
            <title>English</title>
            <link rel="alternate" hreflang="en" href="${origin}/en">
            <link rel="alternate" hreflang="vi" href="${origin}/vi">
            <link rel="alternate" hreflang="english_bad" href="${origin}/en">
            <link rel="alternate" hreflang="fr" href="${origin}/fr">
          </head>
          <body><h1>EN</h1></body>
        </html>
      `),
      [`${origin}/vi`]: htmlResponse(`
        <html>
          <head>
            <title>Tiếng Việt</title>
            <link rel="alternate" hreflang="ja" href="${origin}/ja">
          </head>
          <body><h1>VI</h1></body>
        </html>
      `),
      [`${origin}/ja`]: htmlResponse(`
        <html>
          <head>
            <title>日本語</title>
            <link rel="alternate" hreflang="ja" href="${origin}/ja">
            <link rel="alternate" hreflang="vi" href="${origin}/vi">
          </head>
          <body><h1>JA</h1></body>
        </html>
      `),
      [`${origin}/fr`]: { status: 404, body: "Missing" },
    });

    const result = await runSeoCrawlAudit({
      startUrl: `${origin}/en`,
      maxPages: 10,
      concurrency: 3,
      delayMs: 0,
      followInternalLinks: false,
      maxGroupsPerIssue: 10,
      maxUrlsPerGroup: 5,
      saveReport: false,
    });

    const issues = result.issues.hreflangIssues;
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: `${origin}/en`,
          kind: "invalid_code",
          hreflang: "english_bad",
        }),
        expect.objectContaining({
          url: `${origin}/en`,
          kind: "missing_return_link",
          hreflang: "vi",
          targetUrl: `${origin}/vi`,
        }),
        expect.objectContaining({
          url: `${origin}/en`,
          kind: "target_error",
          hreflang: "fr",
          targetUrl: `${origin}/fr`,
        }),
        expect.objectContaining({
          url: `${origin}/vi`,
          kind: "missing_self_reference",
        }),
      ])
    );

    expect(issues.filter((i) => i.url === `${origin}/ja`)).toHaveLength(0);
  });

  it("enforces concurrency cap and flags partialCrawl when sitemap exceeds maxPages", async () => {
    const origin = "https://scale.test";
    const urls = Array.from({ length: 10 }, (_, i) => `${origin}/p${i + 1}`);
    const sitemapXml = `<urlset>${urls
      .map((u) => `<url><loc>${u}</loc></url>`)
      .join("")}</urlset>`;

    const routes: Record<string, MockRoute> = {
      [`${origin}/robots.txt`]: { status: 404 },
      [`${origin}/sitemap.xml`]: xmlResponse(sitemapXml),
    };
    for (const u of urls) {
      routes[u] = {
        ...htmlResponse(
          `<html><head><title>${u}</title></head><body><h1>${u}</h1></body></html>`
        ),
        delayMs: 15,
      };
    }

    let inFlight = 0;
    let maxInFlight = 0;
    stubFetchRouter(routes, {
      onStart: () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
      },
      onEnd: () => {
        inFlight -= 1;
      },
    });

    const result = await runSeoCrawlAudit({
      startUrl: `${origin}/p1`,
      maxPages: 4,
      concurrency: 2,
      delayMs: 0,
      followInternalLinks: false,
      maxGroupsPerIssue: 10,
      maxUrlsPerGroup: 5,
      saveReport: false,
    });

    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(result.meta.totalUrlsInSitemap).toBe(10);
    expect(result.meta.pagesCrawled).toBe(4);
    expect(result.meta.partialCrawl).toBe(true);
    expect(result.issues.orphanPages.isPartialWarning).toBe(true);
  });

  it("detects html_lang_mismatch against self-referencing hreflang and counts queryParamUrlsCount", async () => {
    const origin = "https://lang.test";
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>${origin}/en</loc></url>
        <url><loc>${origin}/vi</loc></url>
        <url><loc>${origin}/vi?sort=asc</loc></url>
      </urlset>`;

    stubFetchRouter({
      [`${origin}/robots.txt`]: { status: 404 },
      [`${origin}/sitemap.xml`]: xmlResponse(sitemapXml),
      [`${origin}/en`]: htmlResponse(`
        <html lang="en-US">
          <head>
            <title>English Page</title>
            <link rel="alternate" hreflang="en" href="${origin}/en" />
            <link rel="alternate" hreflang="vi" href="${origin}/vi" />
          </head>
          <body><h1>EN</h1></body>
        </html>
      `),
      [`${origin}/vi`]: htmlResponse(`
        <html lang="en">
          <head>
            <title>Vietnamese Page</title>
            <link rel="alternate" hreflang="en" href="${origin}/en" />
            <link rel="alternate" hreflang="vi" href="${origin}/vi" />
          </head>
          <body><h1>VI</h1></body>
        </html>
      `),
      [`${origin}/vi?sort=asc`]: htmlResponse(`
        <html lang="vi">
          <head><title>Sorted</title></head>
          <body><h1>Sorted</h1></body>
        </html>
      `),
    });

    const result = await runSeoCrawlAudit({
      startUrl: `${origin}/en`,
      maxPages: 10,
      concurrency: 2,
      delayMs: 0,
      followInternalLinks: false,
      saveReport: false,
    });

    const mismatches = result.issues.hreflangIssues.filter(
      (i) => i.kind === "html_lang_mismatch"
    );
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]?.url).toBe(`${origin}/vi`);
    expect(mismatches[0]?.detail).toContain('lang="en"');
    expect(result.summary.queryParamUrlsCount).toBe(1);
  });
});
