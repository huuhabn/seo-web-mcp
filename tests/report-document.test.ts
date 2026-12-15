import { describe, expect, it } from "vitest";
import { buildReportDocument } from "../src/reports/adapters.js";
import { ReportDocumentSchema } from "../src/reports/document.js";
import { reportHistory } from "../src/reports/history.js";
import { audit, comparison, cwv, gsc, inputs, metadata, observedAt, rankLive } from "./fixtures/report-sources.js";

describe("unified reports", () => {
  it("validates all source fixture documents without mutating their data", () => {
    const before = structuredClone(inputs);
    const report = buildReportDocument(metadata, inputs);
    expect(ReportDocumentSchema.parse(JSON.parse(JSON.stringify(report)))).toEqual(report);
    expect(inputs).toEqual(before);
    expect(report.sources).toHaveLength(7);
    expect(report.coverage).toBe("partial");
    expect(report.runtimeErrors.map(error => error.sourceRunId)).toEqual([audit.auditId, "gsc-1", "rank-live"]);
    expect(report.recommendations).toEqual([{ sourceRunId: audit.auditId, issueRuleId: "document-title", action: "Add a descriptive title." }]);
  });

  it("preserves metric source, scope, time and availability", () => {
    const report = buildReportDocument(metadata, inputs);
    const metrics = report.sections.flatMap(part => part.metrics);
    expect(metrics.find(metric => metric.key === "audit.a11y")).toMatchObject({ availability: "missing", value: null });
    expect(metrics.find(metric => metric.key === "lab.cls")).toMatchObject({ source: "cdp-lab", availability: "observed", value: 0, observedAt });
    expect(metrics.find(metric => metric.key === "lab.inp")).toMatchObject({ availability: "unknown", value: null });
    expect(metrics.find(metric => metric.key === "crux.lcp")).toMatchObject({
      source: "crux", value: 2600, window: null, observedAt: null, dimensions: { scope: "origin" },
    });
    expect(metrics.find(metric => metric.key === "rank.gsc-position")).toMatchObject({ source: "gsc", value: 4.25, observedAt: null });
    expect(metrics.filter(metric => metric.key === "rank.live-position").map(metric => metric.value)).toEqual([3, null]);
    expect(report.sections.find(part => part.kind === "comparison")?.metrics.some(metric => metric.key.endsWith(".delta"))).toBe(false);
  });

  it("keeps an empty inspection unavailable and accepts optional field data", () => {
    const report = buildReportDocument(metadata, [
      { engine: "gsc", id: "empty", data: { ...gsc, inspectedCount: 0, results: [] } },
      { engine: "cwv", id: "lab", data: { ...cwv, cruxFieldData: null } },
    ]);
    expect(report.sources[0].coverage).toBe("unavailable");
    expect(report.sections[1].metrics.every(metric => metric.source === "cdp-lab")).toBe(true);
  });

  it("rejects invalid inputs, run references and numeric values for unavailable metrics", () => {
    expect(() => buildReportDocument(metadata, [])).toThrow();
    expect(() => buildReportDocument(metadata, [{ engine: "audit", id: "bad", data: { scores: { seo: 101 } } }])).toThrow();
    expect(() => buildReportDocument(metadata, [inputs[0], inputs[0]])).toThrow("Identifiers must be unique.");
    const report = buildReportDocument(metadata, inputs);
    expect(ReportDocumentSchema.safeParse({
      ...report, runtimeErrors: [{ sourceRunId: "missing-run", message: "Invalid reference" }],
    }).success).toBe(false);
    const metrics = [{ ...report.sections[0].metrics[0], availability: "missing", value: 0 }];
    expect(ReportDocumentSchema.safeParse({
      ...report, sections: [{ ...report.sections[0], metrics }],
    }).success).toBe(false);
    expect(() => buildReportDocument(metadata, [{
      engine: "rank", id: "mixed-source",
      data: { ...rankLive, results: [{ ...rankLive.results[0], gscAvgPosition: 7 }] },
    }])).toThrow("Rank observation does not match its provider.");
  });

  it("reports a fix only for equivalent, assessed runs", () => {
    const settings = { engineVersion: "13.8.0", mode: "navigation", device: "mobile", settingsId: "standard",
      assessedRules: ["document-title"] } as const;
    const baseline = { ...settings, assessedRules: [...settings.assessedRules], auditId: comparison.baselineAuditId };
    const target = { ...baseline, auditId: comparison.targetAuditId };
    const resolve = (target: typeof baseline) => buildReportDocument(metadata, [{
      engine: "comparison", id: "comparison", data: comparison, comparison: { baseline, target },
    }]).sections[0];
    const equivalent = resolve(target);
    expect(equivalent.issues[0]).toMatchObject({ ruleId: "document-title", status: "fixed", affectedCount: 0 });
    expect(equivalent.metrics.find(metric => metric.key === "compare.seo.delta")).toMatchObject({ value: 20 });
    expect(resolve({ ...target, assessedRules: [] }).issues).toEqual([]);
    const incompatible = resolve({ ...target, settingsId: "custom" });
    expect(incompatible.issues).toEqual([]);
    expect(incompatible.metrics.some(metric => metric.key.endsWith(".delta"))).toBe(false);
  });

  it("builds history from matching source, unit and scope without aggregating values", () => {
    const data = buildReportDocument(metadata, [
      inputs[0],
      { ...inputs[0], id: "second", observedAt: "2026-12-02T12:00:00.000Z",
        data: { ...audit, scores: { seo: 80 } } },
      { ...inputs[0], id: "desktop", observedAt: "2026-12-02T12:00:00.000Z",
        data: { ...audit, meta: { ...audit.meta, device: "desktop" }, scores: { seo: 99 } } },
    ]);
    expect(reportHistory(data).map(points => points.map(point => point.value))).toEqual([[75, 80]]);
  });

  it("separates technical readiness and observed search citations", () => {
    const report = buildReportDocument(metadata, [
      { ...inputs[0], data: { ...audit, scores: { seo: 75, "ai-geo": 44 } } },
      { engine: "rank", id: "rank-live", data: rankLive },
    ]);
    const readiness = report.sections.find(part => part.kind === "ai-geo");
    const rank = report.sections.find(part => part.kind === "rank");
    expect(readiness?.metrics[0]).toMatchObject({ source: "seo-pro", value: 44 });
    expect(readiness?.notes).toEqual([]);
    expect(rank?.notes).toContain("AI Overview observed for “sample item”. Target citation: observed.");
  });

  it("reports content scores as heuristics and preserves individual checks", () => {
    const report = buildReportDocument(metadata, [{ engine: "content", id: "content", data: {
      keyword: "sample item", score: 73, grade: "B",
      metrics: { wordCount: 420, titleLength: 30, metaLength: 125, keywordDensityPct: 1, h1Count: 1, h2Count: 2,
        h3Count: 0, internalLinksCount: 2, externalLinksCount: 1, imagesCount: 1, imagesMissingAlt: 1 },
      checks: [{ id: "image-alt", category: "onpage", passed: false, severity: "warning", detail: "One image has no alt text." }],
      fixes: ["Add alt text where appropriate."],
    } }]);
    expect(report.sections[0]).toMatchObject({ kind: "content",
      metrics: [{ source: "content-heuristic", value: 73 }, { source: "content-heuristic", value: 420 }],
      issues: [{ ruleId: "image-alt", evidenceIds: ["content:content:evidence:1"] }],
    });
    expect(report.evidence[0].detail).toBe("One image has no alt text.");
  });

  it("validates GSC audit issue groups and excludes unsafe logo URLs", () => {
    const report = buildReportDocument(metadata, [{ engine: "gsc", id: "gsc-audit", data: {
      gscAuditId: "gsc-audit", siteUrl: "sc-domain:example.test", generatedAt: observedAt, sourcesUsed: ["sitemap"],
      summary: { urlsInspected: 2, notIndexedUrlsCount: 1, invalidItemGroupsCount: 0 },
      notIndexedGroups: [{ coverageState: "Crawled - currently not indexed", count: 1,
        sampleUrls: ["https://example.test/guide"],
        remediation: { fixSteps: ["Review the indexing signals."], rootCauseSummary: "URL not indexed." } }],
      invalidItemGroups: [],
    } }]);
    expect(report.sections[0].issues[0]).toMatchObject({ ruleId: "gsc.indexing", affectedCount: 1 });
    expect(report.recommendations[0].action).toBe("Review the indexing signals.");
    for (const logo of ["https://example.test/logo.svg", "data:image/svg+xml;base64,PHN2Zz4="]) {
      expect(ReportDocumentSchema.safeParse({ ...report, branding: { logo } }).success).toBe(false);
    }
  });
});
