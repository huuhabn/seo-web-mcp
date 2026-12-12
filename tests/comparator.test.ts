import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveAuditArtifacts } from "../src/lighthouse/store.js";
import { compareSeoAudits } from "../src/normalizer/comparator.js";

interface MockAuditSpec {
  id: string;
  title: string;
  score: number | null;
  weight: number;
  category?: "seo" | "accessibility";
  scoreDisplayMode?: "binary" | "numeric" | "error" | "notApplicable";
  itemCount?: number;
}

function createMockLhr(params: {
  url: string;
  seoScore: number | null;
  a11yScore?: number | null;
  audits: MockAuditSpec[];
}): LighthouseResult {
  const seoRefs: Array<{ id: string; weight: number }> = [];
  const a11yRefs: Array<{ id: string; weight: number }> = [];
  const auditsObj: Record<string, unknown> = {};

  for (const a of params.audits) {
    const cat = a.category ?? "seo";
    if (cat === "seo") seoRefs.push({ id: a.id, weight: a.weight });
    else a11yRefs.push({ id: a.id, weight: a.weight });

    auditsObj[a.id] = {
      id: a.id,
      title: a.title,
      score: a.score,
      scoreDisplayMode: a.scoreDisplayMode ?? "binary",
      details:
        a.itemCount && a.itemCount > 0
          ? {
              type: "table",
              items: Array.from({ length: a.itemCount }, () => ({})),
            }
          : undefined,
    };
  }

  return {
    requestedUrl: params.url,
    finalDisplayedUrl: params.url,
    categories: {
      seo: {
        id: "seo",
        title: "SEO",
        score: params.seoScore,
        auditRefs: seoRefs,
      },
      ...(params.a11yScore !== undefined
        ? {
            accessibility: {
              id: "accessibility",
              title: "Accessibility",
              score: params.a11yScore,
              auditRefs: a11yRefs,
            },
          }
        : {}),
    },
    audits: auditsObj,
  } as unknown as LighthouseResult;
}

describe("compareSeoAudits", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-check-cmp-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("detects fixed issues, reduced affected counts, and returns verdict 'improved'", async () => {
    const baseId = "aud_20261211_aa0001";
    const targetId = "aud_20261211_aa0002";

    await saveAuditArtifacts(
      baseId,
      createMockLhr({
        url: "https://example.com/product",
        seoScore: 0.72,
        audits: [
          { id: "meta-description", title: "Missing meta description", score: 0, weight: 8, itemCount: 1 },
          { id: "image-alt", title: "Images missing alt", score: 0, weight: 5, itemCount: 10 },
          { id: "canonical", title: "Invalid canonical", score: 0, weight: 5, itemCount: 1 },
        ],
      }),
      undefined,
      tempDir
    );

    await saveAuditArtifacts(
      targetId,
      createMockLhr({
        url: "https://example.com/product",
        seoScore: 0.91,
        audits: [
          { id: "meta-description", title: "Missing meta description", score: 1, weight: 8 },
          { id: "image-alt", title: "Images missing alt", score: 0.5, weight: 5, itemCount: 3 },
          { id: "canonical", title: "Invalid canonical", score: 0, weight: 5, itemCount: 1 },
        ],
      }),
      undefined,
      tempDir
    );

    const diff = await compareSeoAudits(
      { baselineAuditId: baseId, targetAuditId: targetId, maxItemsPerBucket: 10 },
      tempDir
    );

    expect(diff.verdict).toBe("improved");
    expect(diff.urls.samePage).toBe(true);
    expect(diff.scoreDeltas.seo).toEqual({ baseline: 72, target: 91, delta: 19 });
    expect(diff.summary).toEqual({
      fixedCount: 1,
      regressedCount: 0,
      improvedCount: 1,
      worsenedCount: 0,
      unchangedCount: 1,
    });
    expect(diff.fixed[0]?.issueId).toBe("meta-description");
    expect(diff.changed[0]).toMatchObject({
      issueId: "image-alt",
      baselineCount: 10,
      targetCount: 3,
      countDelta: -7,
      baselineSeverity: "critical",
      targetSeverity: "warning",
    });
  });

  it("returns verdict 'mixed' when one issue is fixed while a new regression appears", async () => {
    const baseId = "aud_20261211_bb0001";
    const targetId = "aud_20261211_bb0002";

    await saveAuditArtifacts(
      baseId,
      createMockLhr({
        url: "https://example.com/blog",
        seoScore: 0.85,
        audits: [
          { id: "document-title", title: "Missing title", score: 0, weight: 8, itemCount: 1 },
          { id: "is-crawlable", title: "Blocked from indexing", score: 1, weight: 10 },
        ],
      }),
      undefined,
      tempDir
    );

    await saveAuditArtifacts(
      targetId,
      createMockLhr({
        url: "https://example.com/blog",
        seoScore: 0.85,
        audits: [
          { id: "document-title", title: "Missing title", score: 1, weight: 8 },
          { id: "is-crawlable", title: "Blocked from indexing", score: 0, weight: 10, itemCount: 1 },
        ],
      }),
      undefined,
      tempDir
    );

    const diff = await compareSeoAudits(
      { baselineAuditId: baseId, targetAuditId: targetId, maxItemsPerBucket: 10 },
      tempDir
    );

    expect(diff.verdict).toBe("mixed");
    expect(diff.fixed.map((i) => i.issueId)).toEqual(["document-title"]);
    expect(diff.regressed.map((i) => i.issueId)).toEqual(["is-crawlable"]);
    expect(diff.regressed[0]?.targetSeverity).toBe("critical");
  });

  it("preserves null scores without coercing them to 0 and rejects malformed auditId", async () => {
    const baseId = "aud_20261211_cc0001";
    const targetId = "aud_20261211_cc0002";

    await saveAuditArtifacts(
      baseId,
      createMockLhr({ url: "https://example.com", seoScore: null, audits: [] }),
      undefined,
      tempDir
    );
    await saveAuditArtifacts(
      targetId,
      createMockLhr({ url: "https://example.com", seoScore: 0.9, audits: [] }),
      undefined,
      tempDir
    );

    const diff = await compareSeoAudits(
      { baselineAuditId: baseId, targetAuditId: targetId, maxItemsPerBucket: 10 },
      tempDir
    );

    expect(diff.scoreDeltas.seo).toEqual({ baseline: null, target: 90, delta: null });
    expect(diff.verdict).toBe("unchanged");

    await expect(
      compareSeoAudits(
        { baselineAuditId: "../etc/passwd", targetAuditId: targetId, maxItemsPerBucket: 10 },
        tempDir
      )
    ).rejects.toThrow(/Invalid auditId format/);
  });
});
