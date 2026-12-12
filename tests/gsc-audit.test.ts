import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportSeoReport } from "../src/export/exporter.js";
import { clearGscTokenCache } from "../src/gsc/auth.js";
import {
  runGscAuditIssues,
  runGscInspectUrls,
  runGscSitemaps,
} from "../src/gsc/client.js";
import { parseGscExportCsv } from "../src/gsc/csv-parser.js";
import {
  consumeGscInspectionQuota,
  resetMinuteQuotaTracker,
} from "../src/gsc/quota.js";
import {
  clearLhrMemoryCache,
  saveAuditArtifacts,
} from "../src/lighthouse/store.js";

describe("P2.5 Google Search Console (GSC) API Audit & Remediation (v1.6.0)", () => {
  let tempDir: string;

  beforeEach(async () => {
    clearGscTokenCache();
    clearLhrMemoryCache();
    resetMinuteQuotaTracker();
    process.env.GSC_ACCESS_TOKEN = "mock_gsc_token";
    process.env.GSC_SITE_URL = "sc-domain:example.test";
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-check-gsc-"));
  });

  afterEach(async () => {
    delete process.env.GSC_ACCESS_TOKEN;
    delete process.env.GSC_SITE_URL;
    vi.unstubAllGlobals();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("parses GSC Web UI exported Table.csv files (BOM, quoted cells, deduplication)", () => {
    const csv = [
      "\uFEFFURL,Last crawled,Reason",
      `https://example.test/p1,2026-12-01,"Excluded by 'noindex' tag"`,
      "https://example.test/p2,2026-12-02,Not found (404)",
      "https://example.test/p1,2026-12-01,Duplicate entry",
      "not-a-valid-url,2026-12-02,Ignore",
    ].join("\n");

    const parsed = parseGscExportCsv(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      url: "https://example.test/p1",
      lastCrawled: "2026-12-01",
    });
    expect(parsed[1]?.url).toBe("https://example.test/p2");
  });

  it("enforces daily URL Inspection quota guard", async () => {
    const site = "sc-domain:quota.test";
    const r1 = await consumeGscInspectionQuota(site, tempDir, 2);
    expect(r1).toEqual({ usedToday: 1, dailyLimit: 2, remainingToday: 1 });
    const r2 = await consumeGscInspectionQuota(site, tempDir, 2);
    expect(r2).toEqual({ usedToday: 2, dailyLimit: 2, remainingToday: 0 });
    await expect(consumeGscInspectionQuota(site, tempDir, 2)).rejects.toThrow(
      /daily quota limit reached/
    );
  });

  it("audits GSC CSV + Search Analytics drops/cannibalization + URL Inspection (not indexed & invalid items), caches results, and embeds matrix in action-plan", async () => {
    const csvPath = path.join(tempDir, "Table.csv");
    await fs.writeFile(
      csvPath,
      [
        "URL,Last crawled",
        "https://example.test/noindex-page,2026-12-05",
        "https://example.test/product-invalid,2026-12-06",
      ].join("\n"),
      "utf-8"
    );

    let inspectCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();

        if (url.includes("urlInspection/index:inspect")) {
          inspectCalls += 1;
          const body = JSON.parse(String(init?.body ?? "{}")) as {
            inspectionUrl?: string;
          };

          if (body.inspectionUrl?.includes("noindex-page")) {
            return new Response(
              JSON.stringify({
                inspectionResult: {
                  indexStatusResult: {
                    verdict: "NEUTRAL",
                    coverageState: "Excluded by 'noindex' tag",
                    robotsTxtState: "ALLOWED",
                    indexingState: "BLOCKED_BY_META_TAG",
                    pageFetchState: "SUCCESSFUL",
                    userCanonical: "https://example.test/noindex-page",
                    googleCanonical: "https://example.test/noindex-page",
                  },
                },
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }

          return new Response(
            JSON.stringify({
              inspectionResult: {
                indexStatusResult: {
                  verdict: "PASS",
                  coverageState: "Submitted and indexed",
                  robotsTxtState: "ALLOWED",
                },
                richResultsResult: {
                  verdict: "FAIL",
                  detectedItems: [
                    {
                      richResultType: "Product snippets",
                      items: [
                        {
                          name: "Widget X",
                          issues: [
                            {
                              severity: "ERROR",
                              issueMessage: 'Missing field "priceCurrency"',
                            },
                          ],
                        },
                      ],
                    },
                    {
                      richResultType: "HowTo",
                      items: [
                        {
                          name: "Guide",
                          issues: [
                            {
                              severity: "WARNING",
                              issueMessage: "Missing optional field",
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.includes("/searchAnalytics/query")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as {
            dimensions?: string[];
            startDate?: string;
          };
          if (body.dimensions?.includes("query")) {
            return new Response(
              JSON.stringify({
                rows: [
                  {
                    keys: ["seo audit tool", "https://example.test/noindex-page"],
                    clicks: 12,
                    impressions: 300,
                    position: 6.2,
                  },
                  {
                    keys: ["seo audit tool", "https://example.test/product-invalid"],
                    clicks: 8,
                    impressions: 180,
                    position: 9.4,
                  },
                ],
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }

          // Distinguish recent vs previous 28d by startDate comparison
          const isPrev =
            body.startDate &&
            body.startDate < new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
          return new Response(
            JSON.stringify({
              rows: isPrev
                ? [
                    {
                      keys: ["https://example.test/noindex-page"],
                      clicks: 100,
                      impressions: 2000,
                    },
                  ]
                : [
                    {
                      keys: ["https://example.test/noindex-page"],
                      clicks: 20,
                      impressions: 500,
                    },
                    {
                      keys: ["https://example.test/product-invalid"],
                      clicks: 50,
                      impressions: 1200,
                    },
                  ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.includes("/sitemaps")) {
          if (init?.method === "PUT") {
            return new Response(null, { status: 204 });
          }
          return new Response(
            JSON.stringify({
              sitemap: [
                {
                  path: "https://example.test/sitemap.xml",
                  warnings: 0,
                  errors: 0,
                  contents: [{ type: "web", submitted: 100, indexed: 82 }],
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        return new Response("Not Found", { status: 404 });
      })
    );

    // 1. Run full GSC Audit from CSV + Analytics
    const report = await runGscAuditIssues(
      {
        source: "auto",
        gscCsvPath: csvPath,
        maxInspectUrls: 10,
        concurrency: 2,
        includeAnalyticsDrops: true,
        saveReport: true,
        outputDir: path.join(tempDir, "gsc-out"),
      },
      tempDir
    );

    expect(report.summary.urlsInspected).toBe(2);
    expect(report.summary.notIndexedUrlsCount).toBe(1);
    expect(report.notIndexedGroups[0]).toMatchObject({
      coverageState: "Excluded by 'noindex' tag",
      count: 1,
      totalImpressions: 500,
    });
    expect(report.notIndexedGroups[0]?.remediation.priority).toBe("P0");

    expect(report.invalidItemGroups).toHaveLength(2);
    expect(report.invalidItemGroups[0]).toMatchObject({
      richResultType: "Product snippets",
      severity: "ERROR",
      issueMessage: 'Missing field "priceCurrency"',
    });
    expect(
      report.invalidItemGroups.find((i) => i.richResultType === "HowTo")
        ?.remediation.deprecatedSchemaWarning
    ).toContain("HowTo");

    expect(report.trafficDrops[0]).toMatchObject({
      url: "https://example.test/noindex-page",
      clicksDeltaPct: -80,
    });
    expect(report.cannibalization[0]?.query).toBe("seo audit tool");
    expect(inspectCalls).toBe(2);

    // 2. Second inspect call hits daily disk cache (0 additional API calls!)
    const cachedRun = await runGscInspectUrls(
      {
        urls: ["https://example.test/noindex-page"],
      },
      tempDir
    );
    expect(cachedRun.cacheHits).toBe(1);
    expect(inspectCalls).toBe(2);

    // 3. Sitemaps list & submit
    const smList = await runGscSitemaps({ action: "list" });
    expect(smList).toMatchObject({
      action: "list",
      count: 1,
    });
    const smSubmit = await runGscSitemaps({
      action: "submit",
      feedpath: "https://example.test/sitemap.xml",
    });
    expect(smSubmit).toMatchObject({ action: "submit", submitted: true });

    // 4. Export ACTION-PLAN.md embedding GSC Fix Matrix
    const auditId = "aud_20261211_990011";
    await saveAuditArtifacts(
      auditId,
      {
        requestedUrl: "https://example.test/",
        finalDisplayedUrl: "https://example.test/",
        fetchTime: "2026-12-11T15:00:00.000Z",
        configSettings: { formFactor: "mobile" },
        categories: {
          seo: { id: "seo", title: "SEO", score: 1, auditRefs: [] },
        },
        audits: {},
      } as unknown as LighthouseResult,
      undefined,
      tempDir
    );

    const exported = await exportSeoReport(
      {
        auditId,
        format: "action-plan",
        gscReportPath: report.artifactPath,
        includeContent: true,
      },
      tempDir
    );
    expect(exported.content).toContain("## GSC Indexing & Invalid Items Fix Matrix");
    expect(exported.content).toContain("Excluded by 'noindex' tag");
    expect(exported.content).toContain("Product snippets");
  });
});
