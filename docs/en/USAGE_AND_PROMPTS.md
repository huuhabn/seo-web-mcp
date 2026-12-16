# Usage Guide, CLI Reference & Prompt Library

**English** | [Tiếng Việt](../vi/USAGE_AND_PROMPTS.md) | [Docs Index](./README.md)

Setup, CLI reference, MCP integration, and prompt templates for Google Antigravity, OpenAI Codex, Cursor, Claude Code, WordPress MCP, and Google Search Console API.

---

## Platform Guides

| Platform | Guide | Coverage |
| :--- | :--- | :--- |
| Next.js (App Router / TS) | [`NEXTJS_DEMO.md`](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR parity, `next/image`, Lab INP, `app/sitemap.ts`, Git baselines, security headers. |
| Laravel 11+ (Blade / Inertia) | [`LARAVEL_DEMO.md`](./LARAVEL_DEMO.md) | Blade components, Inertia/Livewire SSR, `@push('schema')`, N+1 TTFB + Lab INP, sitemaps, multi-tenant SaaS. |
| WordPress (MCP + REST) | [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, MU-Plugin `seo-mcp-abilities.php`, WP REST fallback (`seo_wp_rest`), Gutenberg/Elementor. |
| Google Search Console | [`GSC_DEMO.md`](./GSC_DEMO.md) | Service Account & OAuth (`gsc login`), Quota Guard, fixing indexing/schema issues, `Table.csv`, 28d drops, cannibalization. |
| Rank Tracking & SEO Writing | [`RANK_AND_WRITE_DEMO.md`](./RANK_AND_WRITE_DEMO.md) | 2-tier rank tracking, Striking Distance, multi-language content brief/scorer, WP draft publishing. |

---

## 1. Installation & Preflight

Requires Node.js >= 22.19.0.

```bash
# Build & link from local source
pnpm install && pnpm build && pnpm cli:link

# Or install globally from npm
pnpm add -g seo-web-mcp   # or: npm install -g seo-web-mcp

# Verify CLI & runtime
seo-web --version && seo-web doctor
```

`seo-web doctor` checks `node_runtime` (`>=22.19`), `chromium_binary`, `data_directory`, `crux_api_key` (optional), and `gsc_api` (optional).

---

## 2. Connecting AI Agents

### Google Antigravity

```bash
agy plugin validate --strict .
agy plugin install .
```

Run `/mcp` to confirm `seo-check` is connected, then invoke `/seo-audit`, `/seo-optimize`, `/seo-wp-optimize`, `/seo-gsc-fix`, `/seo-rank`, or `/seo-write`.

### OpenAI Codex

```bash
seo-web setup codex --scope user --pm pnpm
# (or --pm npm)
```

Invoke `$seo-audit`, `$seo-optimize`, `$seo-wp-optimize`, `$seo-gsc-fix`, `$seo-rank`, or `$seo-write`.

### Cursor

Add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "seo-check": {
      "command": "seo-web",
      "args": ["serve"]
    }
  }
}
```

Add `"--slim"` to `args` to register only `seo_lighthouse_audit` and `seo_inspect_issue`.

### Optional WordPress & GSC Environment Variables

- WordPress 6.9+ (`mcp-adapter`): Install `WordPress/mcp-adapter`, copy `wordpress-plugin/seo-mcp-abilities.php` into `wp-content/mu-plugins/`, and set `WP_MCP_AUTH_TOKEN="Basic <base64>"` (see [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md)).
- WordPress < 6.9 (no plugin needed): Set `WP_SITE_URL` + `WP_MCP_AUTH_TOKEN` (or `WP_USERNAME` + `WP_APP_PASSWORD`) for `seo_wp_rest`.
- Google Search Console API: Set `GSC_SITE_URL` + `GOOGLE_APPLICATION_CREDENTIALS` (or run `seo-web gsc login`, see [`GSC_DEMO.md`](./GSC_DEMO.md)).

---

## 3. MCP Tools & Agent Skills

### Core & Audit Tools

| Tool | Purpose | Mode |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `media-optimization`, `a11y`, `best-practices`) + `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Drill down into cached `auditId` (`dom`, `ssr-diff`, `schema`). | Core (`--slim`) |
| `seo_compare_audits` | Score deltas and `fixed`, `regressed`, `changed`, `unchanged` classification. | Full |
| `seo_cwv_trace` | TTFB, FCP, 4-phase LCP, CLS culprits, Lab INP (`measureInp: true`), render-blocking assets, CrUX p75. | Full |
| `seo_crawl_audit` | Crawl `sitemap.xml` (static or `renderJs: true`): duplicates, orphans, redirects, 4xx/5xx, `hreflang`. | Full |
| `seo_export_report` | Export `auditId` to SARIF 2.1.0, Markdown checklist, P0–P3 `ACTION-PLAN.md`, or HTML. | Full |
| `seo_unified_report_export` | Export a [unified report](../unified-reports.md) as HTML, PDF, CSV, or JSON. | Full |
| `seo_baseline` | Save, list, and diff baselines by Git branch in `.seo-check/baselines/`. | Full |
| `seo_wp_rest` | WordPress REST fallback: `resolve-url`, `update-seo-meta`, `update-media-alt`, `inspect-blocks`. | Full |
| `seo_gsc_inspect_urls` | Quota-guarded batch GSC URL Inspection API (2,000/day/site + daily disk cache). | Full |
| `seo_gsc_audit_issues` | Group indexing and schema issues, detect 28d traffic drops and cannibalization. | Full |
| `seo_gsc_sitemaps` | List, inspect `submitted` vs `indexed` gaps, and resubmit sitemaps. | Full |
| `seo_rank_check` | Check keyword ranks via Live SERP or GSC with 24h cache & JSONL history. | Full |
| `seo_rank_report` | Summarize rank trends, Striking Distance (4–20), AI Overview citations, and Share of Voice. | Full |
| `seo_content_brief` | Build SERP competitor brief with `hreflang` detection, PAA, GSC, and internal links. | Full |
| `seo_content_trends` | Discover trending industry news and rising GSC topics. | Full |
| `seo_content_score` | Offline SEO/E-E-A-T/AI-GEO & JSON-LD quality scorer (0–100). | Full |
| `seo_doctor` | Read-only preflight check for Node.js, Chromium, cache, CrUX, GSC, and SERP keys. | Full |

### Agent Skills

| Scenario | Antigravity | Codex | Behavior |
| :--- | :--- | :--- | :--- |
| Read-only assessment & report | `/seo-audit` | `$seo-audit` | Audit → Inspect → CWV → Crawl → Export `ACTION-PLAN.md`. |
| Optimize local Next.js / Laravel app | `/seo-optimize` | `$seo-optimize` | 6-step loop: Audit → Patch templates → CWV → Crawl → Compare → Export. |
| Optimize live WordPress site | `/seo-wp-optimize` | `$seo-wp-optimize` | Auto-fixes SEO meta & Media `alt`; grills before `post_content`/Elementor/301 edits; purges cache & verifies. |
| Fix Google Search Console issues | `/seo-gsc-fix` | `$seo-gsc-fix` | Ingests GSC API/CSV → Prioritizes by impressions → Diagnoses live → Fixes → Verifies `compare` + `sitemaps.submit`. |
| Track keyword rankings | `/seo-rank` | `$seo-rank` | Checks GSC / Live SERP ranks, Striking Distance, AI Overview, cannibalization & Share of Voice. |
| Write & publish SEO articles | `/seo-write` | `$seo-write` | Builds SERP brief, writes multi-language drafts, scores >=85, pushes WordPress `draft`. |

---

## 4. Common CLI Commands

```bash
# Runtime preflight
seo-web doctor

# Audit (supports bare domains like ecocoir.vn)
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web audit https://example.com --no-cache

# Inspect cached evidence
seo-web inspect <auditId> ssr-meta-parity
seo-web inspect <auditId> schema-rich-results
seo-web inspect <auditId> media-optimization

# Compare audits
seo-web compare <baselineAuditId> <targetAuditId> --fail-on-regression

# Git branch baselines
seo-web baseline save <auditId> --branch main
seo-web baseline diff <newAuditId> --branch main --fail-on-regression
seo-web baseline list

# Core Web Vitals CDP Trace
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500

# Sitemap crawl
seo-web crawl https://example.com --max-pages 50 --concurrency 5 --fail-on-issues
seo-web crawl http://localhost:3000 --render-js --max-pages 20

# WordPress REST fallback
seo-web wp resolve https://my-wp-site.com/sample-post/
seo-web wp inspect-blocks 77 --type posts

# Google Search Console API
seo-web gsc login
seo-web gsc inspect https://example.com/p1 https://example.com/p2
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web gsc sitemaps --action list
seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml

# Export reports
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
seo-web export <auditId> --format markdown -o seo-checklist.md
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
```

---

## 5. Skill Usage & Prompt Templates

### URL-Only Auto-Start

Type one line with a domain or URL:

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "coco coir mat"
```

Grilling: The agent runs diagnostics first and only asks 1–3 `[A]/[B]/[C]` questions when a decision, credential, or approval is required.

### Advanced Prompt Templates

1. Read-Only Audit + Action Plan:
   > Run `seo_lighthouse_audit` on `http://localhost:3000` (mobile, `categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"]`) and `seo_cwv_trace` (`measureInp: true`). Do not edit files. Export `ACTION-PLAN.md` (`format: "action-plan"`) and keep `score: null` runtime errors separate.
2. PR Regression Gate:
   > Run `seo_lighthouse_audit` on `http://localhost:3000` then `seo_baseline(action: "diff", auditId: <newAuditId>, branch: "main")`. If `regressedCount > 0`, list every regression and propose minimal patches.
3. SSR Parity + Schema + Media Fix Loop:
   > Audit `http://localhost:3000/products/widget-x` (`ssr-parity`, `onpage-rich`). Use `seo_inspect_issue` to move CSR-only metadata/JSON-LD to SSR, fix schema `jsonPath` violations, and fix `media-optimization` (`loading="lazy"` above fold, missing dimensions, >200KB non-WebP). Verify `regressedCount === 0` via `seo_compare_audits`.
4. Core Web Vitals:
   > Run `seo_cwv_trace` on `http://localhost:3000` (`mobile`, `slow-4g`, `cpuSlowdown: 4`, `measureInp: true`). Fix `lcpBreakdown`, `inpBreakdown.worstInteraction`, `clsCulprits`, and `renderBlockingResources`, then re-run `seo_cwv_trace` to compare.
5. WordPress Safe Repair:
   > Run `/seo-wp-optimize https://my-wp-site.com/sample-post/`. Auto-fix SEO Title/Meta/Canonical and Media `alt`, run `inspect-blocks`, pause with a diff table before any `post_content`/`_elementor_data`/301 redirect edit, purge cache, and verify with `seo_compare_audits`.
6. GSC Remediation:
   > Run `/seo-gsc-fix sc-domain:example.com` (using `./Table.csv` if available). Prioritize `notIndexedGroups` and `invalidItemGroups` by impressions, verify live root causes, apply fixes, verify with `seo_compare_audits`, resubmit sitemaps if changed, and export `ACTION-PLAN.md` with `--gsc-report`.

---

## 6. Publishing to npm

```bash
pnpm publish:check
npm login
pnpm publish:npm
# or: node scripts/publish-npm.mjs --otp 123456

# Auto-bump version, sync manifests, and publish
pnpm release:patch
pnpm release:minor
pnpm release:major
```

For GitHub Actions publishing with Sigstore provenance, add `NPM_TOKEN` in Repository Settings → Secrets and variables → Actions and push a matching tag (`git tag v1.7.1 && git push origin v1.7.1`).
