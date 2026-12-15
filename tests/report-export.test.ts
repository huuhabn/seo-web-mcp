import { expect, it } from "vitest";
import { buildReportDocument } from "../src/reports/adapters.js";
import { renderReportCsv } from "../src/reports/export.js";
import { audit, inputs, metadata } from "./fixtures/report-sources.js";

it("exports stable CSV headers and escapes formulas, quotes, newlines and missing metrics", () => {
  const report = buildReportDocument(metadata, [
    ...inputs.slice(1),
    { ...inputs[0], data: { ...audit, issues: [
      { ...audit.issues[0], title: '  =Example("cell")\nsecond line' },
      { ...audit.issues[0], title: "\tordinary text" },
    ] } },
  ]);
  const metrics = renderReportCsv(report, "metrics-csv");
  expect(metrics).toContain('"Lab CLS","cdp-lab",0,"unitless","observed"');
  expect(metrics).toContain('"Lab INP","cdp-lab","","ms","unknown"');
  const issues = renderReportCsv(report, "issues-csv");
  expect(issues).toContain('"\'  =Example(""cell"")\nsecond line"');
  expect(issues).toContain('"\'\tordinary text"');
  expect(issues).toMatch(/\r\n$/);
});
