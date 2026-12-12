import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createCliProgram } from "../src/cli/commands.js";
import {
  createCliSpinner,
  formatElapsedMs,
  withCliProgress,
} from "../src/cli/progress.js";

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

  it("registers global --quiet / -q option on seo-web CLI", () => {
    const program = createCliProgram();
    const quietOpt = program.options.find((o) => o.long === "--quiet");
    expect(quietOpt).toBeDefined();
    expect(quietOpt?.short).toBe("-q");
  });
});
