# Usage Guide, CLI Reference & Prompt Library (`seo-web` v1.6.1)

**English** | [Tiếng Việt](../vi/USAGE_AND_PROMPTS.md) | [Docs Index](./README.md)

Complete guide to installing `seo-web`, running local & CI/CD audits, publishing to npm, and using token-efficient workflows with **Google Antigravity**, **OpenAI Codex**, **Cursor**, **Claude Code**, **WordPress MCP**, and **Google Search Console API**.

---

## Framework, CMS & Platform Demo Guides

| Platform | Guide | Core Coverage |
| :--- | :--- | :--- |
| **Next.js (App Router / TS)** | [`NEXTJS_DEMO.md`](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR Parity (`'use client'`), `next/image` + `media-optimization`, Lab INP (`--inp`), `app/sitemap.ts`, Git Baseline PR gates, Security Headers. |
| **Laravel 11+ (Blade / Inertia / SaaS)** | [`LARAVEL_DEMO.md`](./LARAVEL_DEMO.md) | Blade layouts/components, Inertia/Livewire SSR, `@push('schema')` (2026 Schema), N+1 TTFB + Lab INP, `spatie/laravel-sitemap`, `SecurityHeadersMiddleware`, Multi-Tenant SaaS. |
| **WordPress (MCP + REST Fallback)** | [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, MU-Plugin `seo-check-abilities.php` (6 abilities + audit log + 301 + AIOSEO/SEOPress), **WP REST fallback (`seo_wp_rest`) for WP < 6.9**, Elementor/Gutenberg inspector. |
| **Google Search Console (GSC) API** | [`GSC_DEMO.md`](./GSC_DEMO.md) | RS256 Service Account / OAuth `gsc login`, 2,000/day Quota Guard, *"Pages aren't indexed"* & *"Items are invalid"*, `Table.csv` import, traffic drops & cannibalization, `seo-gsc-fix`. |

---

## 1. Installation & Runtime Preflight (`doctor`)

Requires **Node.js >= 22.19.0**.

```bash
# Option 1: Build & link the `seo-web` executable from local source (works with nvm & pnpm v10+)
pnpm install && pnpm build && pnpm cli:link
# (or with pnpm global store: pnpm add -g link:.)

# Option 2: Install globally from npm
# pnpm add -g seo-web-mcp   (or: npm install -g seo-web-mcp)

# Verify `seo-web` is available on PATH and check runtime readiness
seo-web --version && seo-web doctor
```

`seo-web doctor` verifies 5 checks: `node_runtime` (`>=22.19`), `chromium_binary`, `data_directory`, `crux_api_key` (optional), and `gsc_api` (optional).

---

## 2. Connecting AI Coding Agents

### Google Antigravity

```bash
agy plugin validate --strict .
agy plugin install .
```

Run `/mcp` to confirm `seo-check` is connected, then invoke `/seo-audit`, `/seo-optimize`, `/seo-wp-optimize`, or `/seo-gsc-fix`.

### OpenAI Codex

```bash
# Writes ~/.codex/config.toml and installs all 4 skills into ~/.agents/skills/
seo-web setup codex --scope user --pm pnpm
# (or --pm npm)
```

Invoke `$seo-audit`, `$seo-optimize`, `$seo-wp-optimize`, or `$seo-gsc-fix` in Codex CLI, Desktop, or IDE.

### Cursor

Add to `.cursor/mcp.json`:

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

*(Add `"--slim"` to `args` if you only want the 2 core tools: `seo_lighthouse_audit` and `seo_inspect_issue`.)*

### Optional WordPress & GSC Environment Variables

- **WordPress 6.9+ (`mcp-adapter`):** Install `WordPress/mcp-adapter`, copy `wordpress-plugin/seo-check-abilities.php` into `wp-content/mu-plugins/`, and set `WP_MCP_AUTH_TOKEN="Basic <base64>"` (see [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md)).
- **WordPress < 6.9 (no plugin needed):** Set `WP_SITE_URL` + `WP_MCP_AUTH_TOKEN` (or `WP_USERNAME` + `WP_APP_PASSWORD`) to use `seo_wp_rest`.
- **Google Search Console API:** Set `GSC_SITE_URL` + `GOOGLE_APPLICATION_CREDENTIALS` (or run `seo-web gsc login`, see [`GSC_DEMO.md`](./GSC_DEMO.md)).

---

## 3. 12 MCP Tools & 4 Bundled Agent Skills

### 12 MCP Tools

| Tool | Core Purpose | Mode |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `media-optimization`, `a11y`, `best-practices`) + full 6-category `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Drill down into a cached `auditId` via 3 evidence views: `dom` (`patternSelector` + `semanticClasses`), `ssr-diff`, and `schema` (`jsonPath`). | Core (`--slim`) |
| `seo_compare_audits` | Compute score deltas and classify `fixed`, `regressed`, `changed`, and `unchanged` issues. | Full |
| `seo_cwv_trace` | Measure TTFB, FCP, 4-phase LCP + DOM culprit, CLS session windows + shifted nodes, **Lab INP** (`measureInp: true`), render-blocking resources, and CrUX p75. | Full |
| `seo_crawl_audit` | Crawl `sitemap.xml` (static HTML or **`renderJs: true`** for SPAs) for duplicate Title/Desc/H1, orphan pages, redirect chains/loops, 4xx/5xx, and `hreflang`. | Full |
| `seo_export_report` | Export `auditId` to **SARIF 2.1.0**, **Markdown checklist**, **P0–P3 `ACTION-PLAN.md`** (with optional `gscReportPath` matrix), or **HTML**. | Full |
| `seo_baseline` | Save (`save`), list (`list`), and diff (`diff`) compact baselines by **Git branch** in `.seo-check/baselines/`. | Full |
| `seo_wp_rest` | WordPress REST API fallback (WP < 6.9): `resolve-url`, `update-seo-meta` (Yoast/Rank Math/AIOSEO/SEOPress), `update-media-alt`, `inspect-blocks` (Gutenberg/Elementor). | Full |
| `seo_gsc_inspect_urls` | Quota-guarded batch GSC URL Inspection API (2,000/day/site + daily disk cache). | Full |
| `seo_gsc_audit_issues` | Ingest URLs from GSC CSV / Search Analytics / Sitemaps, group *"Pages aren't indexed"* & *"Items are invalid"*, detect 28d traffic drops & cannibalization. | Full |
| `seo_gsc_sitemaps` | List, inspect `submitted` vs `indexed` gaps, and re-submit sitemaps to GSC. | Full |
| `seo_doctor` | Read-only preflight check for Node.js, Chromium, cache dir, `CRUX_API_KEY`, and `GSC API`. | Full |

### 4 Agent Skills

| Scenario | Antigravity | Codex | Behavior |
| :--- | :--- | :--- | :--- |
| Fast read-only assessment & report | `/seo-audit` | `$seo-audit` | Read-only: Audit → Inspect → CWV → Crawl → Export `ACTION-PLAN.md`. |
| Optimizing a local Next.js / Laravel codebase | `/seo-optimize` | `$seo-optimize` | 6-step loop: Audit → Inspect & patch templates → CWV → Crawl → Compare → Export (auto-detects WordPress and offers handoff). |
| Optimizing a live WordPress site | `/seo-wp-optimize` | `$seo-wp-optimize` | Auto-fixes Yoast/Rank Math/AIOSEO/SEOPress meta & Media `alt`; grills before high-risk edits (`post_content`/Elementor/301); purges cache & verifies. |
| Fixing real Google Search Console issues | `/seo-gsc-fix` | `$seo-gsc-fix` | Ingests GSC API/CSV → Prioritizes by impressions → Diagnoses live → Fixes code/WP → Verifies `compare` + `sitemaps.submit` → Guides *Validate Fix*. |

---

## 4. Common CLI Commands (`seo-web` v1.6.1)

```bash
# Runtime preflight (Node, Chromium, Cache, CrUX, GSC)
seo-web doctor

# Full SEO + SEO Pro audit (accepts bare domains too: `seo-web audit ecocoir.vn`)
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web audit https://example.com --no-cache

# Drill down into cached evidence (dom, ssr-diff, schema)
seo-web inspect <auditId> ssr-meta-parity
seo-web inspect <auditId> schema-rich-results
seo-web inspect <auditId> media-optimization

# Regression diff between two audits
seo-web compare <baselineAuditId> <targetAuditId> --fail-on-regression

# Git branch baselines (.seo-check/baselines/)
seo-web baseline save <auditId> --branch main
seo-web baseline diff <newAuditId> --branch main --fail-on-regression
seo-web baseline list

# Core Web Vitals CDP Trace (LCP + CLS + Lab INP)
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500

# Sitemap crawl (static HTML or --render-js for SPAs)
seo-web crawl https://example.com --max-pages 50 --concurrency 5 --fail-on-issues
seo-web crawl http://localhost:3000 --render-js --max-pages 20

# WordPress REST API fallback (WP < 6.9)
seo-web wp resolve https://my-wp-site.com/sample-post/
seo-web wp inspect-blocks 77 --type posts

# Google Search Console API
seo-web gsc login
seo-web gsc inspect https://example.com/p1 https://example.com/p2
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web gsc sitemaps --action list
seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml

# Export reports (SARIF 2.1.0, Markdown checklist, P0-P3 ACTION-PLAN with optional GSC matrix, HTML)
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
seo-web export <auditId> --format markdown -o seo-checklist.md
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
```

---

## 5. Simplest Usage (URL-Only) & Advanced Prompt Library

### Default Zero-Friction Usage (URL-Only Auto-Start & Grill-to-Decide)

Just type **one line** with a website address (bare domains like `ecocoir.vn`, typos like `https:ecocoir.vn`, or `localhost:3000` are normalized automatically):

```text
/seo-audit ecocoir.vn          # Auto-runs audit + CWV + crawl + exports ACTION-PLAN.md
/seo-optimize localhost:3000   # Auto-audits, detects stack (grills to switch if WordPress is detected)
/seo-wp-optimize ecocoir.vn    # Auto-audits + fixes safe meta/alt; grills if WP token missing or high-risk diff needs approval
/seo-gsc-fix ecocoir.vn        # Auto-checks GSC API/quota; grills cleanly if credentials or Table.csv are missing
```

> **How Grilling Works:** The agent gathers real diagnostic evidence first, then asks at most **1–3 crisp `[A]/[B]/[C]` multiple-choice questions** (with `[A]` marked as the recommended default) only when a genuine decision, credential, or approval is required. Reply with `"A"` or `"1A 2C"` to continue immediately.

### Advanced Prompt Templates

1. **Read-Only Audit + P0–P3 Action Plan:**
   > Run `seo_lighthouse_audit` on `http://localhost:3000` (mobile, `categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"]`) and `seo_cwv_trace` (`measureInp: true`). Do not edit files. Export `ACTION-PLAN.md` (`format: "action-plan"`) and keep `score: null` runtime errors separated.
2. **PR Regression Gate Against `main` Baseline:**
   > Run `seo_lighthouse_audit` on `http://localhost:3000` then call `seo_baseline(action: "diff", auditId: <newAuditId>, branch: "main")`. If `regressedCount > 0`, list every new regression and propose minimal patches.
3. **SSR Parity + 2026 Schema + Media Optimization Fix Loop:**
   > Audit `http://localhost:3000/products/widget-x` (`ssr-parity`, `onpage-rich`). Use `seo_inspect_issue` to move CSR-only metadata/JSON-LD to SSR, fix schema `jsonPath` violations (removing deprecated `HowTo`/etc.), and fix `media-optimization` (`loading="lazy"` above fold, missing `width`/`height`, >200KB non-WebP). Verify `regressedCount === 0` via `seo_compare_audits`.
4. **Core Web Vitals (LCP, CLS & Lab INP):**
   > Run `seo_cwv_trace` on `http://localhost:3000` (`mobile`, `slow-4g`, `cpuSlowdown: 4`, `measureInp: true`). Fix the `lcpBreakdown` bottleneck, `inpBreakdown.worstInteraction`, `clsCulprits`, and `renderBlockingResources`, then re-run `seo_cwv_trace` to compare before vs after.
5. **WordPress Safe Repair (MCP or REST Fallback):**
   > Run `/seo-wp-optimize https://my-wp-site.com/sample-post/`. Auto-fix SEO Title/Meta/Canonical and Media Library `alt`, run `inspect-blocks` for Gutenberg/Elementor issues, pause with a diff table before any `post_content`/`_elementor_data`/301 redirect edit, purge cache, and verify with `seo_compare_audits`.
6. **GSC Indexing & Invalid Items Remediation:**
   > Run `/seo-gsc-fix sc-domain:example.com` (using `./Table.csv` if available). Prioritize `notIndexedGroups` and `invalidItemGroups` by impressions, verify root causes live, apply template/WP fixes, verify with `seo_compare_audits`, re-submit sitemaps if changed, and export `ACTION-PLAN.md` with `--gsc-report`.

---

## 6. Publishing to npm (Local & GitHub Actions)

```bash
# 1. Dry-run verification (sync version, typecheck, 10 test suites, build, pack, dry-run)
pnpm publish:check

# 2. Authenticate once & publish (supports 2FA via --otp)
npm login
pnpm publish:npm
# or: node scripts/publish-npm.mjs --otp 123456

# 3. Auto-bump version, sync all plugin manifests, and publish
pnpm release:patch
pnpm release:minor
pnpm release:major
```

For automated GitHub Actions publishing with Sigstore provenance, add `NPM_TOKEN` in **Repository Settings → Secrets and variables → Actions** and push a matching tag (`git tag v1.6.1 && git push origin v1.6.1`).
