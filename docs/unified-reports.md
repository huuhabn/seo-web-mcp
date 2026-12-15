# Unified reports

Use `seo-web report export` to render a versioned report. The existing `seo-web export` and `seo_export_report` interfaces continue to serve cached Lighthouse reports in their legacy formats.

```bash
seo-web report export request.json --format json --output report.json
seo-web report export report.json --format html --output report.html
seo-web report export report.json --format pdf --output report.pdf
seo-web report export report.json --format metrics-csv --output metrics.csv
seo-web report export report.json --format issues-csv --output issues.csv
```

The command creates an output file at a new path. Open HTML from the filesystem. The HTML includes its data, styles and controls, and its content security policy prevents network requests. PDF requires a compatible Chromium. You can set `CHROME_PATH` to a verified installation or use the browser installed by Puppeteer. The PDF prints all issue entries, including details. The screen filters apply to the interactive issue list.

## Input

Supply a version 1 report document or a request with `metadata` and an array of `sources`. For a request, insert existing engine output under each source’s `data` key. Source engines include `audit`, `crawl`, `cwv`, `gsc`, `rank`, `comparison`, and `content`. The GSC adapter accepts URL inspections and indexing/rich-result audit groups. The rank adapter accepts rank check outputs. The content adapter accepts content scores. Historical observations come from multiple dated, comparable source results supplied by the caller.

```json
{
  "metadata": {
    "id": "example-december",
    "type": "monthly",
    "project": { "id": null, "site": "https://example.test", "name": "Example project" },
    "generatedAt": "2026-12-31T12:00:00.000Z",
    "scope": {
      "targets": ["https://example.test"],
      "window": { "start": "2026-12-01T00:00:00.000Z", "end": "2026-12-31T00:00:00.000Z" }
    }
  },
  "sources": [
    {
      "engine": "cwv",
      "id": "lab-run-1",
      "observedAt": "2026-12-30T15:00:00.000Z",
      "data": {}
    }
  ]
}
```

Replace the empty `data` object with a valid CWV trace result. Other report types are `technical-audit`, `wordpress-verification`, and `executive-summary`. Optional `metadata.branding` supports `name` and a base64 data URL for a PNG, JPEG or WebP logo. The logo must already be available to the caller. The report does not fetch it.

For fix verification, a comparison source can supply `comparison.baseline` and `comparison.target`. Each describes the actual run with `auditId`, `engineVersion`, `mode`, `device`, `settingsId` and `assessedRules`. Provide the same settings identifier only for equivalent configurations. The report shows verified comparison changes only when the page and settings match and both runs assessed the rule. Legacy outputs without equivalent run context still display their source scores with an explanation.

Run errors originating from providers may be summarized in the report. Inspect authorized raw engine output separately when diagnosing the failure. The report can contain sensitive URLs or issue evidence, so review it before sharing.

## MCP

`seo_unified_report_export` accepts `report` and `format` and returns `id`, `format`, `encoding`, and `content`. Pass the same request or document used by the CLI. Decode PDF content from base64. For large reports, the CLI writes directly to disk. The tool is available in the full MCP tool set.
