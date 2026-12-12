import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildActionPlanReport } from "../src/export/action-plan-builder.js";
import type { ExportableAuditData } from "../src/export/extract-issues.js";
import { buildRankReport, runRankCheck } from "../src/rank/analyzer.js";
import { getRankProviderCreditsUsedToday } from "../src/rank/quota-cache.js";

describe("v1.7.0 Keyword Rank Tracking", () => {
  let tmpDir: string;
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-rank-test-"));
    process.env = { ...originalEnv };
    delete process.env.SERPER_API_KEY;
    delete process.env.SERPAPI_KEY;
    delete process.env.DATAFORSEO_AUTH;
    delete process.env.GSC_SITE_URL;
    delete process.env.GSC_ACCESS_TOKEN;
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("checks ranks via Serper, caches 24h, computes delta on second run, and tracks Share of Voice", async () => {
    process.env.SERPER_API_KEY = "test-serper-key";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          organic: [
            { position: 1, link: "https://comp.com/coir", title: "Comp" },
            { position: 6, link: "https://ecocoir.vn/coir-mat", title: "Ecocoir" },
          ],
          peopleAlsoAsk: [{ question: "What is coco coir mat?" }],
          aiOverview: {
            references: [{ link: "https://ecocoir.vn/coir-mat" }],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    // Dry run estimates 1 credit without calling fetch
    const dry = await runRankCheck({
      domain: "ecocoir.vn",
      keywords: ["coco coir mat"],
      country: "us",
      lang: "en",
      dryRun: true,
      baseDir: tmpDir,
    });
    expect(dry.dryRun).toBe(true);
    expect(dry.estimatedCredits).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();

    // First live run hits Serper and writes cache + JSONL history
    const run1 = await runRankCheck({
      domain: "ecocoir.vn",
      keywords: ["coco coir mat"],
      country: "us",
      lang: "en",
      competitors: ["comp.com"],
      baseDir: tmpDir,
    });
    expect(run1.providerUsed).toBe("serper");
    expect(run1.liveQueriesExecuted).toBe(1);
    expect(run1.results[0]?.liveSerpPosition).toBe(6);
    expect(run1.results[0]?.gscAvgPosition).toBeNull();
    expect(run1.results[0]?.serpFeatures?.aiOverviewCited).toBe(true);
    expect(run1.results[0]?.competitorPositions?.["comp.com"]).toBe(1);
    expect(await getRankProviderCreditsUsedToday("serper", tmpDir)).toBe(1);

    // Second run on same day hits 24h cache (0 extra credits)
    const run2 = await runRankCheck({
      domain: "ecocoir.vn",
      keywords: ["coco coir mat"],
      country: "us",
      lang: "en",
      competitors: ["comp.com"],
      baseDir: tmpDir,
    });
    expect(run2.cacheHits).toBe(1);
    expect(run2.liveQueriesExecuted).toBe(0);
    expect(run2.results[0]?.fromCache).toBe(true);
    expect(run2.results[0]?.delta).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Report aggregates Striking Distance (pos 6) & Share of Voice
    const report = await buildRankReport({
      domain: "ecocoir.vn",
      days: 28,
      competitors: ["comp.com"],
      includeGscCannibalization: false,
      baseDir: tmpDir,
    });
    expect(report.summary.strikingDistanceCount).toBe(1);
    expect(report.summary.aiOverviewCitedCount).toBe(1);
    expect(report.shareOfVoice).toHaveLength(2);
    expect(report.shareOfVoice[1]?.top3Count).toBe(1);

    // Embeds into ACTION-PLAN.md
    const auditData: ExportableAuditData = {
      url: "https://ecocoir.vn",
      device: "mobile",
      passedCount: 10,
      issues: [],
      runtimeErrors: [],
    };
    const plan = buildActionPlanReport("aud_20261212_abcdef", auditData, undefined, report);
    expect(plan.markdown).toContain("Keyword Ranking & Striking Distance Opportunities");
    expect(plan.markdown).toContain("coco coir mat");
  });

  it("supports SerpApi and DataForSEO providers and isolates HTTP 429 in runtimeErrors", async () => {
    process.env.SERPAPI_KEY = "test-serpapi";
    const serpApiMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          organic_results: [
            { position: 2, link: "https://ecocoir.vn/vi/tham-xo-dua", title: "Tham" },
          ],
          related_questions: [{ question: "Thảm xơ dừa bền không?" }],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", serpApiMock);

    const resSerpApi = await runRankCheck({
      domain: "ecocoir.vn",
      keywords: ["thảm xơ dừa"],
      provider: "serpapi",
      baseDir: tmpDir,
    });
    expect(resSerpApi.providerUsed).toBe("serpapi");
    expect(resSerpApi.results[0]?.liveSerpPosition).toBe(2);

    // DataForSEO HTTP 402/429 must go to runtimeErrors, not position: null
    process.env.DATAFORSEO_AUTH = "user:pass";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Payment Required", { status: 402 }))
    );

    const resDfs = await runRankCheck({
      domain: "ecocoir.vn",
      keywords: ["coir geotextile"],
      provider: "dataforseo",
      baseDir: tmpDir,
    });
    expect(resDfs.results).toHaveLength(0);
    expect(resDfs.runtimeErrors).toHaveLength(1);
    expect(resDfs.runtimeErrors[0]?.statusCode).toBe(402);
  });

  it("supports GSC Rank Mode with delta and cannibalization detection", async () => {
    process.env.GSC_SITE_URL = "sc-domain:ecocoir.vn";
    process.env.GSC_ACCESS_TOKEN = "mock-token";

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          dimensions?: string[];
        };
        if (body.dimensions?.includes("page")) {
          return new Response(
            JSON.stringify({
              rows: [
                {
                  keys: ["coir mat", "https://ecocoir.vn/coir-mat"],
                  clicks: 40,
                  impressions: 500,
                  position: 7.2,
                },
                {
                  keys: ["coir mat", "https://ecocoir.vn/blog/coir-mat"],
                  clicks: 5,
                  impressions: 120,
                  position: 14.5,
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            rows: [{ keys: ["coir mat"], position: 11.4 }],
          }),
          { status: 200 }
        );
      })
    );

    const gscCheck = await runRankCheck({
      domain: "ecocoir.vn",
      provider: "gsc",
      baseDir: tmpDir,
    });
    expect(gscCheck.providerUsed).toBe("gsc");
    expect(gscCheck.results[0]?.gscAvgPosition).toBeCloseTo(8.6, 1);
    expect(gscCheck.results[0]?.liveSerpPosition).toBeNull();
    expect(gscCheck.results[0]?.delta).toBeGreaterThan(0);

    const report = await buildRankReport({
      domain: "ecocoir.vn",
      days: 28,
      includeGscCannibalization: true,
      baseDir: tmpDir,
    });
    expect(report.summary.cannibalizedCount).toBe(1);
    expect(report.cannibalized[0]?.query).toBe("coir mat");
  });
});
