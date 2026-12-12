# Hands-On Demo Guide: Google Search Console API + `seo-web` 

**English** | [Tiếng Việt](../vi/GSC_DEMO.md) | [Docs Index](./README.md)

Combine real Google Search Console (GSC) indexing and Rich Results data with `seo-web`'s live browser diagnostics to pinpoint root causes and repair **"Why pages aren't indexed"** and **"Items are invalid"** across Next.js, Laravel, and WordPress.

---

## 1. GSC Remediation Architecture 

```text
[3 Flexible URL Ingestion Sources]
  ├── 1. GSC Web UI Export (Table.csv from Not Indexed / Invalid Items reports)
  ├── 2. Search Analytics API (Top URLs, >=30% 28d click drops, Keyword Cannibalization)
  └── 3. Sitemaps API (sitemaps.list + sitemap.xml)
                │
                ▼
[seo_gsc_audit_issues / seo_gsc_inspect_urls — 2,000/day Quota Guard + Daily Disk Cache]
  ├── notIndexedGroups[]   ──> Grouped by coverageState (noindex, 404, soft 404, redirect, canonical, robots.txt, crawled not indexed, 5xx)
  └── invalidItemGroups[]  ──> Grouped by richResultType + severity (ERROR/WARNING) + issueMessage
                │
                ▼
[Live Diagnosis & Template / WordPress Repair]
  ├── seo_lighthouse_audit + seo_inspect_issue (dom / ssr-diff / schema jsonPath)
  ├── seo_crawl_audit (linkedFromSample, redirectIssues, orphanPages, duplicates)
  └── Patch Next.js/Laravel templates or WordPress MCP / seo_wp_rest (with Approval Gate)
                │
                ▼
[Live Verification & Executive Matrix]
  ├── seo_compare_audits (noCache: true -> verdict === "improved", regressedCount === 0)
  ├── seo_gsc_sitemaps (action: "submit" when sitemap.xml changed)
  └── seo_export_report (format: "action-plan", gscReportPath -> embeds GSC Fix Matrix)
```

> **Honest Reporting:** Google Search Console API does **not** expose a *"Validate Fix"* button or force instant re-indexing. After verifying fixes live via `seo_compare_audits`, click **"Validate Fix"** in the GSC Web UI and re-check status with `seo_gsc_inspect_urls` after 3–7 days.

---

## 2. Zero-Dependency GSC Authentication Setup

`seo-web` signs RS256 Service Account JWTs natively with `node:crypto` and calls Google's REST endpoints directly — no heavy `googleapis` dependency required.

### Option A: Service Account (Recommended for CI/CD & Multi-Site)

1. In **Google Cloud Console**, enable the **Google Search Console API**, create a Service Account, and download its JSON key.
2. Store the key securely and restrict permissions:

   ```bash
   mkdir -p ~/.config/seo-web
   mv ~/Downloads/<key-file>.json ~/.config/seo-web/gsc-sa.json
   chmod 600 ~/.config/seo-web/gsc-sa.json
   ```

3. In **Google Search Console → Settings → Users and permissions → Add user**, add the Service Account's `client_email`:
   - **Restricted** for read/inspect audits.
   - **Full** if you also want `seo_gsc_sitemaps(action: "submit")`.
4. Export environment variables in `~/.zshrc`:

   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/seo-web/gsc-sa.json"
   export GSC_SITE_URL="sc-domain:example.com"
   # (or URL-prefix property: export GSC_SITE_URL="https://example.com/")
   source ~/.zshrc
   ```

   *(In GitHub Actions or containers, you can pass the inline JSON via `GSC_SERVICE_ACCOUNT_JSON` instead of a file path.)*

### Option B: OAuth 2.0 
   Redirect URI http://localhost:8787/oauth/google/callback

```bash
export GSC_CLIENT_ID="your-client-id.apps.googleusercontent.com"
export GSC_CLIENT_SECRET="your-client-secret"

# 1. Print Google OAuth consent URL
seo-web gsc login

# 2. Exchange ?code=... from callback URL for a refresh token
seo-web gsc login --code "<AUTHORIZATION_CODE>"

# 3. Save refresh token & property in ~/.zshrc
export GSC_REFRESH_TOKEN="<REFRESH_TOKEN>"
export GSC_SITE_URL="https://example.com/"
```

### Verify Connection

```bash
seo-web doctor
```

Confirm `gsc_api` reports `"status": "ok"`.

---

## 3. Quota Guard & Daily Disk Cache

- **Google Limits:** URL Inspection API allows **2,000 requests/day/property** and **600 requests/minute**.
- **Automatic Quota Guard (`src/gsc/quota.ts`):** Tracks live usage in `SEO_CHECK_DATA_DIR/gsc-cache/quota-YYYY-MM-DD.json` and stops cleanly before exceeding limits.
- **Daily Disk Cache:** Every inspected URL is cached per UTC day (`fromCache: true`), costing **0 quota** on repeat runs unless `--no-cache` / `bypassCache: true` is passed.

---

## 4. Zero-Friction Skill Usage & 4 Demo Scenarios

### Simplest Trigger (URL-Only Auto-Start & Grill-to-Decide)

```text
/seo-gsc-fix ecocoir.vn
```

If `gsc_api` is configured, it runs `seo_gsc_audit_issues` + `sitemaps.list` automatically. If credentials or `Table.csv` are missing, it runs a live baseline first and grills you with `[A]/[B]/[C]` choices (provide `Table.csv`, configure Service Account / `seo-web gsc login`, or fix live crawl issues immediately).

### 4 Core Scenarios

1. **Fix *"Pages aren't indexed"* from GSC `Table.csv`:** Group by `coverageState`, sort by `totalImpressions`, diagnose 1–2 representative `sampleUrls` live (`noindex`, `canonical`, `404`, `Soft 404`, `robots.txt`, `Crawled - currently not indexed`), patch the shared template/WP setting, verify with `seo_compare_audits`, and embed the GSC Fix Matrix in `ACTION-PLAN.md`.
2. **Fix *"Items are invalid"* (Rich Results Errors):** Filter `invalidItemGroups` with `severity === "ERROR"`, map Google's `issueMessage` to exact `scriptSelector` and `jsonPath` via `seo_inspect_issue(auditId, "schema-rich-results")`, and drop retired schemas (`deprecatedSchemaWarning`).
3. **Catch 28-Day Traffic Drops & Keyword Cannibalization:** Run `seo_gsc_audit_issues(source: "analytics", includeAnalyticsDrops: true)` to surface URLs down ≥ 30% in clicks and queries split across competing URLs.
4. **Inspect Sitemap Gaps & Re-Submit:**

   ```bash
   seo-web gsc sitemaps --action list
   seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml
   ```

---

## 5. Quick CLI Commands & Troubleshooting

```bash
seo-web gsc inspect https://example.com/p1 https://example.com/p2
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
```

| Issue | Cause | Fix |
| :--- | :--- | :--- |
| `GSC API HTTP 403` | Service Account email not added to GSC property, or only `Restricted` when submitting sitemaps. | Add Service Account under **GSC → Settings → Users and permissions** (`Full` for sitemap submission). |
| `daily quota limit reached` | Hit 2,000 inspections/day/property. | Rely on daily cache (omit `--no-cache`) and inspect 1–2 sample URLs per template group. |
| Empty data / property mismatch | `GSC_SITE_URL` uses `https://.../` when GSC property is `sc-domain:...` (or vice versa). | Match the exact property string shown in GSC UI. |
