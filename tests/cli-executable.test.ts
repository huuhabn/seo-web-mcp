import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCliProgram } from "../src/cli/commands.js";
import { normalizeTargetUrl } from "../src/crawl/url-utils.js";

const ROOT = path.resolve(import.meta.dirname, "..");

describe("seo-web executable CLI & URL-only skill readiness", () => {
  it("declares seo-web as primary bin entry pointing to bin/seo-web.mjs with shebang", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf-8")
    ) as { bin: Record<string, string>; files: string[] };

    expect(pkg.bin["seo-web"]).toBe("./bin/seo-web.mjs");
    expect(pkg.bin["seo-web-mcp"]).toBe("./bin/seo-web.mjs");
    expect(pkg.files).toContain("bin");

    const binPath = path.join(ROOT, "bin", "seo-web.mjs");
    expect(fs.existsSync(binPath)).toBe(true);
    const content = fs.readFileSync(binPath, "utf-8");
    expect(content.startsWith("#!/usr/bin/env node")).toBe(true);
    expect(content).toContain("dist");
  });

  it("normalizes bare domains, localhost, and missing-slash protocol typos", () => {
    expect(normalizeTargetUrl("ecocoir.vn")).toBe("https://ecocoir.vn");
    expect(normalizeTargetUrl("https:ecocoir.vn")).toBe("https://ecocoir.vn");
    expect(normalizeTargetUrl("https:/ecocoir.vn/vi/")).toBe("https://ecocoir.vn/vi/");
    expect(normalizeTargetUrl("localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeTargetUrl("127.0.0.1:8000/blog")).toBe("http://127.0.0.1:8000/blog");
    expect(normalizeTargetUrl("https://ecocoir.vn/")).toBe("https://ecocoir.vn/");
  });

  it("registers program name as 'seo-web' with all 12 CLI subcommands", () => {
    const program = createCliProgram();
    expect(program.name()).toBe("seo-web");

    const cmdNames = program.commands.map((c) => c.name());
    expect(cmdNames).toEqual(
      expect.arrayContaining([
        "serve",
        "audit",
        "inspect",
        "compare",
        "cwv",
        "crawl",
        "export",
        "baseline",
        "wp",
        "gsc",
        "setup",
        "doctor",
      ])
    );
  });

  it("includes URL-Only Auto-Start & Grill-to-Decide protocol in all 4 bundled skills", () => {
    for (const skill of ["seo-audit", "seo-optimize", "seo-wp-optimize", "seo-gsc-fix"]) {
      const md = fs.readFileSync(
        path.join(ROOT, "skills", skill, "SKILL.md"),
        "utf-8"
      );
      expect(md).toContain("URL-Only Auto-Start");
      expect(md).toContain("Grill-to-Decide");
    }
  });
});
