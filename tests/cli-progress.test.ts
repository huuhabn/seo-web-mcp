import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createCliProgram } from "../src/cli/commands.js";
import {
  createCliSpinner,
  formatElapsedMs,
  formatProgressBar,
  withCliProgress,
} from "../src/cli/progress.js";
import {
  renderContentScoreUi,
  renderDoctorUi,
  renderRankCheckUi,
  shouldPrintJson,
} from "../src/cli/ui.js";

function createMockStream(isTTY: boolean) {
  let buffer = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      buffer += chunk.toString();
      callback();
    },
  }) as unknown as NodeJS.WriteStream;
  (stream as unknown as { isTTY: boolean }).isTTY = isTTY;
  return {
    stream,
    getOutput: () => buffer,
  };
}

describe("CLI progress spinner", () => {
  it("formats elapsed durations cleanly", () => {
    expect(formatElapsedMs(450)).toBe("450ms");
    expect(formatElapsedMs(1250)).toBe("1.3s");
    expect(formatElapsedMs(65_000)).toBe("1m05s");
  });

  it("logs clean milestone lines in non-TTY mode without duplicate updates", () => {
    const { stream, getOutput } = createMockStream(false);
    const spinner = createCliSpinner("Auditing https://example.com", {
      stream,
      isTTY: false,
    });

    spinner.update("Running SEO Pro checks");
    spinner.update("Running SEO Pro checks");
    spinner.succeed();

    const out = getOutput();
    expect(out).toContain("[seo-web] Auditing https://example.com...\n");
    expect(out.match(/\[seo-web\] Running SEO Pro checks\.\.\./g)?.length).toBe(1);
    expect(out).toMatch(/\[seo-web\] ✔ Running SEO Pro checks \(\d+ms|\d+\.\ds\)/);
  });

  it("renders animated spinner and restores cursor in TTY mode", () => {
    const { stream, getOutput } = createMockStream(true);
    const spinner = createCliSpinner("Crawling site", {
      stream,
      isTTY: true,
      useColor: false,
      intervalMs: 10,
    });

    spinner.update("Analyzing pages");
    spinner.fail("Crawl failed");

    const out = getOutput();
    expect(out).toContain("\x1b[?25l");
    expect(out).toContain("Crawling site");
    expect(out).toContain("✖ Crawl failed");
    expect(out.endsWith("\x1b[?25h")).toBe(true);
  });

  it("suppresses all output when quiet is true", () => {
    const { stream, getOutput } = createMockStream(true);
    const spinner = createCliSpinner("Working", {
      stream,
      quiet: true,
    });
    spinner.update("Step 2");
    spinner.succeed();
    expect(getOutput()).toBe("");
  });

  it("withCliProgress succeeds on resolve and fails + rethrows on reject", async () => {
    const okMock = createMockStream(false);
    const value = await withCliProgress(
      "Task A",
      async () => 42,
      { stream: okMock.stream, isTTY: false }
    );
    expect(value).toBe(42);
    expect(okMock.getOutput()).toContain("✔ Task A");

    const errMock = createMockStream(false);
    await expect(
      withCliProgress(
        "Task B",
        async () => {
          throw new Error("boom");
        },
        { stream: errMock.stream, isTTY: false }
      )
    ).rejects.toThrow("boom");
    expect(errMock.getOutput()).toContain("✖ Task B");
  });

  it("registers global --quiet / -q and --json options on seo-web CLI", () => {
    const program = createCliProgram();
    const quietOpt = program.options.find((o) => o.long === "--quiet");
    const jsonOpt = program.options.find((o) => o.long === "--json");
    expect(quietOpt).toBeDefined();
    expect(quietOpt?.short).toBe("-q");
    expect(jsonOpt).toBeDefined();
  });

  it("formats progress bars and renders Pretty Terminal UI for doctor, rank, and content score", () => {
    expect(formatProgressBar(3, 6, 10)).toBe("[█████░░░░░] 3/6");
    expect(shouldPrintJson(true)).toBe(true);

    const docText = renderDoctorUi({
      ready: true,
      version: "1.7.0",
      nodeVersion: "v24.0.0",
      dataDir: "/tmp/seo",
      checks: [{ name: "serp_api", status: "ok", detail: "Serper ready" }],
    });
    expect(docText).toContain("seo-web doctor");
    expect(docText).toContain("serp_api");

    const rankText = renderRankCheckUi({
      domain: "ecocoir.vn",
      checkedAt: "2026-12-12T10:00:00Z",
      providerUsed: "serper",
      country: "vn",
      lang: "vi",
      location: null,
      device: "mobile",
      dryRun: false,
      estimatedCredits: 1,
      cacheHits: 0,
      liveQueriesExecuted: 1,
      snapshotPath: null,
      results: [
        {
          keyword: "thảm xơ dừa",
          provider: "serper",
          liveSerpPosition: 4,
          gscAvgPosition: null,
          url: "https://ecocoir.vn/vi/",
          previousPosition: 7,
          delta: 3,
          fromCache: false,
        },
      ],
      runtimeErrors: [],
    });
    expect(rankText).toContain("thảm xơ dừa");
    expect(rankText).toContain("#4");

    const scoreText = renderContentScoreUi({
      keyword: "coco coir mat",
      score: 92,
      grade: "A",
      metrics: {
        wordCount: 1200,
        titleLength: 55,
        metaLength: 145,
        keywordDensityPct: 1.2,
        h1Count: 1,
        h2Count: 4,
        h3Count: 2,
        internalLinksCount: 3,
        externalLinksCount: 1,
        imagesCount: 2,
        imagesMissingAlt: 0,
      },
      checks: [
        {
          id: "title-keyword",
          category: "onpage",
          passed: true,
          severity: "critical",
          detail: "Primary keyword appears in title.",
        },
      ],
      fixes: [],
    });
    expect(scoreText).toContain("92/100");
    expect(scoreText).toContain("[A]");
  });
});
