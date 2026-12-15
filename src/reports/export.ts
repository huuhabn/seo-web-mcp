import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { browserPool } from "../browser/browser-pool.js";
import { ReportDocumentSchema, type ReportDocument } from "./document.js";

export const REPORT_FORMATS = ["html", "pdf", "metrics-csv", "issues-csv", "json"] as const;
export type ReportFormat = typeof REPORT_FORMATS[number];

let assets: Promise<[string, string]> | undefined;

function loadAssets() {
  assets ??= Promise.all([
    fs.readFile(new URL("../report-ui/report.js", import.meta.url), "utf8"),
    fs.readFile(new URL("../report-ui/report.css", import.meta.url), "utf8"),
  ]).catch(error => {
    assets = undefined;
    throw new Error("Report UI assets are unavailable. Build the package before exporting.", { cause: error });
  });
  return assets;
}

function digest(text: string) {
  return createHash("sha256").update(text).digest("base64");
}

export async function renderReportHtml(input: unknown): Promise<string> {
  const report = ReportDocumentSchema.parse(input);
  const [javascript, stylesheet] = await loadAssets();
  const script = javascript.replace(/<\/script/gi, "<\\/script");
  const style = stylesheet.replace(/<\/style/gi, "<\\/style");
  const data = JSON.stringify(report).replaceAll("<", "\\u003c");
  const policy = [
    "default-src 'none'", "base-uri 'none'", "form-action 'none'", "img-src data:",
    `script-src 'sha256-${digest(script)}'`, `style-src 'sha256-${digest(style)}'`,
  ].join("; ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>SEO Web MCP report</title><style>${style}</style></head>
<body><div id="report"></div><script id="report-data" type="application/json">${data}</script><script>${script}</script></body></html>`;
}

type Cell = string | number | null;
function csvCell(value: Cell) {
  if (value === null) return '""';
  if (typeof value === "number") return String(value);
  const safe = /^[\u0000-\u0020\s]*[=+\-@\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function csv(headers: string[], rows: Cell[][]) {
  return [headers, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function renderReportCsv(input: unknown, format: "metrics-csv" | "issues-csv"): string {
  const report = ReportDocumentSchema.parse(input);
  if (format === "metrics-csv") {
    return csv(["run", "section", "metric", "label", "source", "value", "unit", "availability",
      "observedAt", "windowStart", "windowEnd", "dimensions"],
    report.sections.flatMap(section => section.metrics.map(metric => [
      section.sourceRunId, section.kind, metric.key, metric.label, metric.source,
      metric.value, metric.unit, metric.availability, metric.observedAt, metric.window?.start ?? null,
      metric.window?.end ?? null, JSON.stringify(metric.dimensions),
    ])));
  }
  return csv(["run", "section", "rule", "title", "severity", "category", "status",
    "confidence", "affectedCount", "affectedUrls", "evidenceIds", "recommendedAction"],
  report.sections.flatMap(section => section.issues.map(issue => [
    section.sourceRunId, section.kind, issue.ruleId, issue.title, issue.severity, issue.category, issue.status,
    issue.confidence, issue.affectedCount, JSON.stringify(issue.affectedUrls),
    JSON.stringify(issue.evidenceIds), issue.recommendedAction,
  ])));
}

export async function exportUnifiedReport(report: ReportDocument, format: ReportFormat): Promise<string | Uint8Array> {
  switch (format) {
    case "json":
      return JSON.stringify(ReportDocumentSchema.parse(report), null, 2) + "\n";
    case "metrics-csv":
    case "issues-csv":
      return renderReportCsv(report, format);
    case "html":
      return renderReportHtml(report);
    case "pdf": {
      const html = await renderReportHtml(report);
      return browserPool.withIsolatedPage(async page => {
        await page.setOfflineMode(true);
        await page.setContent(html);
        await page.waitForSelector("footer");
        await page.emulateMediaType("print");
        return page.pdf({ format: "a4", preferCSSPageSize: true, printBackground: true });
      });
    }
  }
}
