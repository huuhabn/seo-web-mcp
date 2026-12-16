# Unified reports

Use `seo-web report export` to build a versioned report from saved SEO results. The existing `seo-web export` command and `seo_export_report` MCP tool serve cached Lighthouse reports.

## Generate a report

Save the [example request](#example-request) as `request.json`, then run these commands with a build that includes unified reports. From a source checkout, run `pnpm install --frozen-lockfile` and `pnpm build`, then replace `seo-web` with `node bin/seo-web.mjs`.

```bash
seo-web report export request.json --format json --output report.json
seo-web report export report.json --format html --output report.html
seo-web report export report.json --format pdf --output report.pdf
seo-web report export report.json --format metrics-csv --output metrics.csv
seo-web report export report.json --format issues-csv --output issues.csv
```

Choose a new output path for each export. HTML includes its data, styles, and controls and renders offline. Opening it directly from disk requires a browser that allows local file URLs. PDF requires Chromium. Use the browser installed by Puppeteer or set `CHROME_PATH` to your Chromium executable. PDF includes all issue entries and details. Screen filters apply to the interactive HTML view.

## Input

Supply a version 1 report document or a request with `metadata` and an array of `sources`. Put each source's saved output under `data`.

| Engine | Input |
| --- | --- |
| `audit` | Normalized Lighthouse and SEO Pro audit result |
| `crawl` | Site crawl audit result |
| `cwv` | Core Web Vitals trace result |
| `gsc` | URL Inspection result or Search Console audit with indexing and rich-result groups |
| `rank` | Rank check result |
| `comparison` | Audit comparison result |
| `content` | Content score result |

Report types are `technical-audit`, `wordpress-verification`, `monthly`, and `executive-summary`. Supply multiple dated, comparable observations to show history. For branding, set `metadata.branding.name` and optionally provide a base64 data URL for a PNG, JPEG, or WebP logo as `metadata.branding.logo`.

### Example request

This synthetic technical audit example runs without fetching a site.

```json
{
  "metadata": {
    "id": "example-audit",
    "type": "technical-audit",
    "project": { "id": null, "site": "https://example.test", "name": "Example project" },
    "generatedAt": "2026-12-31T12:00:00.000Z",
    "scope": {
      "targets": ["https://example.test"],
      "window": null
    }
  },
  "sources": [
    {
      "engine": "audit",
      "id": "aud_20261230_a1b2c3",
      "observedAt": "2026-12-30T15:00:00.000Z",
      "data": {
        "auditId": "aud_20261230_a1b2c3",
        "meta": {
          "finalUrl": "https://example.test",
          "mode": "navigation",
          "device": "mobile",
          "httpStatus": 200,
          "redirectHops": 0,
          "durationMs": 800
        },
        "scores": { "seo": 75, "a11y": null },
        "stats": { "passed": 3, "critical": 0, "warning": 0, "errors": 0 },
        "issues": []
      }
    }
  ]
}
```

## Verify a fix

For fix verification, a comparison source can supply `comparison.baseline` and `comparison.target`. Each describes the actual run with `auditId`, `engineVersion`, `mode`, `device`, `settingsId` and `assessedRules`. Provide the same settings identifier only for equivalent configurations. The report shows verified comparison changes only when the page and settings match and both runs assessed the rule. Legacy outputs without equivalent run context still display their source scores with an explanation.

Run errors originating from providers may be summarized in the report. Inspect authorized raw engine output separately when diagnosing the failure. The report can contain sensitive URLs or issue evidence, so review it before sharing.

## MCP

`seo_unified_report_export` accepts `report` and `format` and returns `id`, `format`, `encoding`, and `content`. Pass the same request or document used by the CLI. Decode PDF content from base64. For large reports, the CLI writes directly to disk. The tool is available in the full MCP tool set.
