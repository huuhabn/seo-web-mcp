# Google Search Console API + `seo-web`

**English** | [Tiếng Việt](../vi/GSC_DEMO.md) | [Docs Index](./README.md)

Combine Google Search Console (GSC) indexing and Rich Results data with live browser diagnostics to fix "Why pages aren't indexed" and "Items are invalid" across Next.js, Laravel, and WordPress.

---

## 1. Architecture

```text
[3 URL Ingestion Sources]
  ├── 1. GSC Web UI Export (Table.csv)
  ├── 2. Search Analytics API (Top URLs, >=30% 28d drops, Cannibalization)
  └── 3. Sitemaps API (sitemaps.list + sitemap.xml)
                │
                ▼
[seo_gsc_audit_issues / seo_gsc_inspect_urls — 2,000/day Quota Guard + Disk Cache]
  ├── notIndexedGroups[]   ──> Grouped by coverageState (noindex, 404, soft 404, redirect, canonical, robots.txt, 5xx)
  └── invalidItemGroups[]  ──> Grouped by richResultType + severity (ERROR/WARNING) + issueMessage
                │
                ▼
[Live Diagnosis & Repair]
  ├── seo_lighthouse_audit + seo_inspect_issue (dom / ssr-diff / schema jsonPath)
  ├── seo_crawl_audit (linkedFromSample, redirectIssues, orphanPages, duplicates)
  └── Patch Next.js/Laravel templates or WordPress MCP / seo_wp_rest (with Approval Gate)
                │
                ▼
[Verification & Export]
  ├── seo_compare_audits (noCache: true -> regressedCount === 0)
  ├── seo_gsc_sitemaps (action: "submit" if sitemap.xml changed)
  └── seo_export_report (format: "action-plan", gscReportPath -> GSC Fix Matrix)
```

Note: The GSC API does not expose a "Validate Fix" endpoint. After verifying fixes live with `seo_compare_audits`, click "Validate Fix" in the GSC Web UI and re-check with `seo_gsc_inspect_urls` after 3–7 days.

---

## 2. Authentication Setup

`seo-web` signs RS256 Service Account JWTs natively with `node:crypto` without requiring `googleapis`.

### Option A: Service Account (Recommended for CI/CD)

1. In Google Cloud Console, enable the Google Search Console API, create a Service Account, and download its JSON key.
2. Store the key securely:

   ```bash
   mkdir -p ~/.config/seo-web
   mv ~/Downloads/<key-file>.json ~/.config/seo-web/gsc-sa.json
   chmod 600 ~/.config/seo-web/gsc-sa.json
   ```

3. In Google Search Console → Settings → Users and permissions → Add user, add the Service Account's `client_email`:
   - Restricted: read/inspect audits.
   - Full: required for `seo_gsc_sitemaps(action: "submit")`.
4. Export environment variables in `~/.zshrc`:

   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/seo-web/gsc-sa.json"
   export GSC_SITE_URL="sc-domain:example.com"
   # or URL-prefix: export GSC_SITE_URL="https://example.com/"
   source ~/.zshrc
   ```

   In CI/CD, you can pass inline JSON via `GSC_SERVICE_ACCOUNT_JSON`.

### Option B: OAuth 2.0

Redirect URI: `http://localhost:8787/oauth/google/callback`

```bash
export GSC_CLIENT_ID="your-client-id.apps.googleusercontent.com"
export GSC_CLIENT_SECRET="your-client-secret"

seo-web gsc login
seo-web gsc login --code "<AUTHORIZATION_CODE>"

export GSC_REFRESH_TOKEN="<REFRESH_TOKEN>"
export GSC_SITE_URL="https://example.com/"
```

### Verify Connection

```bash
seo-web doctor
```

Confirm `gsc_api` reports `"status": "ok"`.

---

## 3. Quota Guard & Daily Cache

- Google limits: 2,000 requests/day/property and 600 requests/minute for URL Inspection API.
- Quota Guard (`src/gsc/quota.ts`): Tracks usage in `SEO_CHECK_DATA_DIR/gsc-cache/quota-YYYY-MM-DD.json` and stops before exceeding limits.
- Daily Disk Cache: Inspected URLs are cached per UTC day (`fromCache: true`), costing 0 quota on repeat runs unless `--no-cache` is passed.

---

## 4. Usage & Scenarios

```text
/seo-gsc-fix ecocoir.vn
```

1. Fix "Pages aren't indexed" (`Table.csv`): Group by `coverageState`, sort by `totalImpressions`, diagnose 1–2 `sampleUrls` live, patch shared templates/WP, verify with `seo_compare_audits`, and embed the GSC Fix Matrix in `ACTION-PLAN.md`.
2. Fix "Items are invalid": Filter `invalidItemGroups` (`severity === "ERROR"`), map `issueMessage` to `scriptSelector` and `jsonPath` via `seo_inspect_issue`, and drop retired schemas.
3. Catch 28-day drops & cannibalization: Run `seo_gsc_audit_issues(source: "analytics", includeAnalyticsDrops: true)`.
4. Inspect sitemap gaps & resubmit:

   ```bash
   seo-web gsc sitemaps --action list
   seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml
   ```

---

## 5. Quick CLI & Troubleshooting

```bash
seo-web gsc inspect https://example.com/p1 https://example.com/p2
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
```

| Issue | Cause | Fix |
| :--- | :--- | :--- |
| `GSC API HTTP 403` | Service Account missing from GSC property, or only `Restricted` when submitting sitemaps. | Add Service Account under GSC → Settings → Users and permissions (`Full` for sitemap submission). |
| `daily quota limit reached` | Hit 2,000 inspections/day/property. | Use daily cache (omit `--no-cache`) and inspect 1–2 sample URLs per template. |
| Empty data / property mismatch | `GSC_SITE_URL` uses `https://.../` while property is `sc-domain:...` (or vice versa). | Match the exact property string in GSC UI. |
