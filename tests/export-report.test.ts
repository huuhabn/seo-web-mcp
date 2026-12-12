import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportSeoReport } from "../src/export/exporter.js";
import type { SarifLog } from "../src/export/sarif-builder.js";
import { saveAuditArtifacts } from "../src/lighthouse/store.js";

function createRichMockLhr(
  url = "https://example.com/products/widget-x"
): LighthouseResult {
  return {
    requestedUrl: url,
    finalDisplayedUrl: url,
    fetchTime: "2026-12-11T08:00:00.000Z",
    configSettings: {
      formFactor: "mobile",
    },
    categories: {
      seo: {
        id: "seo",
        title: "SEO",
        score: 0.74,
        auditRefs: [
          { id: "meta-description", weight: 8 },
          { id: "image-alt", weight: 5 },
          { id: "link-text", weight: 3 },
          { id: "document-title", weight: 5 },
          { id: "robots-txt", weight: 5 },
        ],
      },
      accessibility: {
        id: "accessibility",
        title: "Accessibility",
        score: 0.94,
        auditRefs: [{ id: "html-has-lang", weight: 5 }],
      },
      "ai-geo": {
        id: "ai-geo",
        title: "AI Readiness",
        score: null,
        auditRefs: [{ id: "llms-txt-check", weight: 5 }],
      },
    },
    audits: {
      "meta-description": {
        id: "meta-description",
        title: "Document does not have a meta description",
        description:
          "Meta descriptions may be included in search results. [Learn more](https://developer.chrome.com/docs/lighthouse/seo/meta-description/).",
        score: 0,
        scoreDisplayMode: "binary",
        displayValue: 'Missing <meta name="description">',
      },
      "image-alt": {
        id: "image-alt",
        title: "Image elements do not have [alt] attributes",
        description:
          "Informative elements should aim for short, descriptive alternate text.",
        score: 0,
        scoreDisplayMode: "binary",
        details: {
          type: "table",
          items: [
            {
              node: {
                selector:
                  'section[data-testid="grid"] > article.product-card:nth-of-type(1) > img.flex.px-4.thumb-img',
                snippet:
                  '<img class="flex px-4 thumb-img" src="data:image/png;base64,iVBORw0KGgoAAA">',
                nodeLabel: "Widget 1",
              },
            },
            {
              node: {
                selector:
                  'section[data-testid="grid"] > article.product-card:nth-of-type(2) > img.flex.px-4.thumb-img',
                snippet: '<img class="flex px-4 thumb-img" src="/img/2.webp">',
                nodeLabel: "Widget 2",
              },
            },
            {
              node: {
                selector:
                  'section[data-testid="grid"] > article.product-card:nth-of-type(3) > img.flex.px-4.thumb-img',
                snippet: '<img class="flex px-4 thumb-img" src="/img/3.webp">',
                nodeLabel: "Widget 3",
              },
            },
            {
              node: {
                selector: "footer.site-footer > a.brand-link > img",
                snippet: '<img src="/logo.svg">',
                nodeLabel: "Brand Logo",
              },
            },
          ],
        },
      },
      "link-text": {
        id: "link-text",
        title: "Links do not have descriptive text",
        description:
          "Descriptive link text helps search engines understand your content.",
        score: 0,
        scoreDisplayMode: "binary",
        details: {
          type: "table",
          items: [
            {
              node: {
                selector: "main > a.read-more-link",
                snippet: '<a class="read-more-link" href="/guide">Click here</a>',
                nodeLabel: "Click here",
              },
            },
          ],
        },
      },
      "document-title": {
        id: "document-title",
        title: "Document has a <title> element",
        description: "Title gives screen reader users an overview.",
        score: 1,
        scoreDisplayMode: "binary",
      },
      "html-has-lang": {
        id: "html-has-lang",
        title: "<html> element has a [lang] attribute",
        description: "Valid lang attribute.",
        score: 1,
        scoreDisplayMode: "binary",
      },
      "robots-txt": {
        id: "robots-txt",
        title: "robots.txt is valid",
        score: null,
        scoreDisplayMode: "notApplicable",
      },
      "llms-txt-check": {
        id: "llms-txt-check",
        title: "llms.txt is reachable",
        score: null,
        scoreDisplayMode: "error",
        errorMessage: "HTTP_TIMEOUT after 3000ms",
      },
    },
  } as unknown as LighthouseResult;
}

describe("seo_export_report", () => {
  let tempDir: string;
  const auditId = "aud_20261211_ab12cd";

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-check-export-"));
    await saveAuditArtifacts(
      auditId,
      createRichMockLhr(),
      "<!doctype html><html><body>Mock Lighthouse HTML</body></html>",
      tempDir
    );
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe("SARIF 2.1.0 format", () => {
    it("generates valid SARIF 2.1.0 with rules, grouped DOM results, logicalLocations, and deterministic partialFingerprints", async () => {
      const res = await exportSeoReport(
        {
          auditId,
          format: "sarif",
          minSeverity: "warning",
          sourceFile: "src/app/products/[slug]/page.tsx",
          includeContent: false,
        },
        tempDir
      );

      expect(res.content).toBeUndefined();
      expect(res.format).toBe("sarif");
      expect(res.rulesExported).toBe(3);
      expect(res.resultsExported).toBe(4);
      expect(res.bytes).toBeGreaterThan(0);

      const raw = await fs.readFile(res.outputPath, "utf-8");
      const sarif = JSON.parse(raw) as SarifLog;

      expect(sarif.$schema).toBe("https://json.schemastore.org/sarif-2.1.0.json");
      expect(sarif.version).toBe("2.1.0");
      expect(sarif.runs).toHaveLength(1);

      const run = sarif.runs[0];
      expect(run.tool.driver.name).toBe("seo-web-mcp");

      const rulesById = new Map(run.tool.driver.rules.map((r) => [r.id, r]));
      expect(rulesById.get("meta-description")).toMatchObject({
        id: "meta-description",
        name: "MetaDescription",
        defaultConfiguration: { level: "error" },
      });
      expect(rulesById.has("llms-txt-check")).toBe(false);

      const imgResults = run.results.filter((r) => r.ruleId === "image-alt");
      expect(imgResults).toHaveLength(2);
      const gridResult = imgResults.find((r) => r.properties.affectedCount === 3);
      expect(gridResult).toBeDefined();
      expect(gridResult!.message.text).toContain("[data-uri-omitted]");
      expect(gridResult!.properties.semanticClasses).toEqual([
        "product-card",
        "thumb-img",
      ]);

      const hashes = run.results.map(
        (r) => r.partialFingerprints.primaryLocationLineHash
      );
      for (const h of hashes) {
        expect(h).toMatch(/^[a-f0-9]{32}$/);
      }
      expect(new Set(hashes).size).toBe(hashes.length);
    });

    it("sanitizes unsafe sourceFile paths and falls back cleanly from URL pathname", async () => {
      const resUnsafe = await exportSeoReport(
        {
          auditId,
          format: "sarif",
          minSeverity: "critical",
          sourceFile: "\\..\\..\\src\\app\\layout.tsx",
          includeContent: true,
        },
        tempDir
      );
      const sarifUnsafe = JSON.parse(resUnsafe.content!) as SarifLog;
      const uri1 =
        sarifUnsafe.runs[0].results[0].locations[0].physicalLocation
          .artifactLocation.uri;
      expect(uri1).toBe("src/app/layout.tsx");

      const resFallback = await exportSeoReport(
        {
          auditId,
          format: "sarif",
          minSeverity: "critical",
          includeContent: true,
        },
        tempDir
      );
      const sarifFallback = JSON.parse(resFallback.content!) as SarifLog;
      expect(
        sarifFallback.runs[0].results[0].locations[0].physicalLocation
          .artifactLocation.uri
      ).toBe("routes/products/widget-x.html");
    });
  });

  describe("Markdown checklist format", () => {
    it("renders score badges, severity headings, collapsible <details> patterns, and runtime errors", async () => {
      const customPath = path.join(tempDir, "pr-output", "seo-checklist.md");
      const res = await exportSeoReport(
        {
          auditId,
          format: "markdown",
          minSeverity: "warning",
          outputPath: customPath,
          includeContent: true,
        },
        tempDir
      );

      const md = res.content!;
      expect(md).toContain("## SEO Audit Checklist");
      expect(md).toContain("| `seo` | 🟡 **74**/100 |");
      expect(md).toContain("| `a11y` | 🟢 **94**/100 |");
      expect(md).toContain("| `ai-geo` | ⚪ N/A (Error) |");
      expect(md).toContain("### 🔴 Critical Issues");
      expect(md).toContain("### 🟡 Warnings");
      expect(md).toContain("<summary>Inspect 2 component pattern(s)</summary>");
      expect(md).toContain("### ⚠️ Runtime Errors (Not Scored)");
    });
  });

  describe("HTML export and validation", () => {
    it("copies cached report.html and rejects malformed auditId", async () => {
      const outHtml = path.join(tempDir, "exported", "audit.html");
      const res = await exportSeoReport(
        {
          auditId,
          format: "html",
          minSeverity: "warning",
          outputPath: outHtml,
          includeContent: false,
        },
        tempDir
      );
      expect(res.outputPath).toBe(outHtml);
      const copied = await fs.readFile(outHtml, "utf-8");
      expect(copied).toContain("Mock Lighthouse HTML");

      await expect(
        exportSeoReport(
          {
            auditId: "../../etc/passwd",
            format: "sarif",
            minSeverity: "warning",
            includeContent: false,
          },
          tempDir
        )
      ).rejects.toThrow(/Invalid auditId format/);
    });

    it("embeds Index Coverage Ratio and Keyword Cannibalization Guard in action-plan when gscReportPath is provided", async () => {
      const gscReportPath = path.join(tempDir, "gsc.json");
      await fs.writeFile(
        gscReportPath,
        JSON.stringify({
          gscAuditId: "gsc_test_1",
          siteUrl: "https://example.com/",
          generatedAt: "2026-12-12T00:00:00.000Z",
          sourcesUsed: ["analytics"],
          quota: { usedToday: 10, dailyLimit: 2000, remainingToday: 1990 },
          summary: {
            urlsInspected: 20,
            notIndexedUrlsCount: 5,
            notIndexedGroupsCount: 0,
            invalidItemGroupsCount: 0,
            trafficDropsCount: 0,
            cannibalizationQueriesCount: 1,
          },
          notIndexedGroups: [],
          invalidItemGroups: [],
          trafficDrops: [],
          cannibalization: [
            {
              query: "coir mats",
              urls: [
                { url: "https://example.com/coir-mats/", clicks: 18, impressions: 300, position: 4.2 },
                { url: "https://example.com/blog/coir-mats/", clicks: 2, impressions: 120, position: 11.8 },
              ],
            },
          ],
          note: "Click Validate Fix in GSC Web UI.",
        }),
        "utf-8"
      );

      const res = await exportSeoReport(
        {
          auditId,
          format: "action-plan",
          minSeverity: "warning",
          gscReportPath,
          includeContent: true,
        },
        tempDir
      );

      expect(res.content).toContain("**Index Coverage Ratio:** 75% (15/20)");
      expect(res.content).toContain("### Keyword Cannibalization Guard");
      expect(res.content).toContain("`coir mats`");
      expect(res.content).toContain("`https://example.com/coir-mats/`");
    });
  });
});
