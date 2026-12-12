<div align="center">
  <img src="assets/banner.svg" alt="SEO Web MCP Banner" width="100%" />

  # 🔍 SEO Web MCP
  **Automated, lightweight, and high-precision SEO audit & remediation for AI agents, CI/CD, WordPress, and GSC.**

  [![npm version](https://img.shields.io/npm/v/seo-web-mcp)](https://www.npmjs.com/package/seo-web-mcp)
  ![Version](https://img.shields.io/badge/version-1.7.1-blue)
  ![License](https://img.shields.io/badge/license-MIT-green)

  **English** | [Tiếng Việt](./README.vi.md)
</div>

---

**High-performance MCP Server, CLI, and Multi-Agent Plugin** combining **Lighthouse 13** with a built-in **SEO Pro Engine** (`ssr-parity`, `onpage-rich`, `media-optimization`, `ai-geo`), Core Web Vitals CDP tracing (LCP, CLS & Lab INP), static + JS-rendered `sitemap.xml` crawling, Git branch baselines, **WordPress MCP + REST API fallback**, **Google Search Console (GSC) API remediation**, and **SARIF 2.1.0 / Markdown / P0–P3 Action-Plan / HTML** reporting.

Supports both **`npm` and `pnpm`**, with strict-validated native packaging for **Google Antigravity**, **OpenAI Codex**, **Claude Code**, **Gemini CLI**, **Cursor**, and **GitHub Actions CI/CD**.

---

## Core Engine & Highlights

- **Parallel Execution & Low-Overhead Performance:** Runs Lighthouse + Chromium in parallel with Raw HTML, security headers, `/robots.txt`, and `/llms.txt` prefetching; in-memory TTL+LRU caches with in-flight coalescing + RAM LHR cache (`<1ms` inspect/compare/export); idle Chromium auto-reaper (`SEO_CHECK_BROWSER_IDLE_MS`); bounded 512KB HTML streaming; and smart CWV layout settle.
- **Full 6-Category `report.html` & SEO Pro Engine:**
  - `ssr-parity` (`ssr-diff`): Diffs `<title>`, meta description, canonical, JSON-LD, `<h1>`, internal links, and visible copy between Raw HTML and Rendered DOM.
  - `onpage-rich` (`schema` & `dom`): Canvas 2D SERP pixel width, heading hierarchy, Open Graph + reachable `og:image`, **2026 Schema.org Rich Results** (`Product`, `Article`, `LocalBusiness`, `SoftwareApplication`, `Event`, `VideoObject`, `JobPosting`, `Review`, `AggregateRating`, `BreadcrumbList`, JSON-LD image HTTP 200 verification, and 2023–2026 deprecated rich result guard), **`media-optimization`** (CLS dimensions, above-the-fold `loading="lazy"`, >200KB legacy formats), **E-E-A-T & citability** (auto-tailored via `meta.siteType`), and zero-latency **`security-headers`**.
  - `ai-geo`: `/llms.txt` validation, 3-tier AI crawler policy (**Search**, **User-triggered**, **Training**) + `Content-Signal` parsing, semantic landmarks, and declarative `WebMCP` detection.
- **Core Web Vitals CDP Trace + Lab INP:** 4-phase LCP breakdown, CLS session windows + shifted nodes, synthetic **Lab INP** (`--inp` with 3-phase breakdown), render-blocking resources, and optional CrUX p75 field data.
- **WordPress MCP + REST Fallback & Block Inspector:** Hardened MU-Plugin (`wordpress-plugin/seo-mcp-abilities.php`: 6 abilities, `edit_posts` transport guard, post revisions, audit log, 301 redirects, Yoast/Rank Math/AIOSEO/SEOPress) plus built-in **WordPress REST API fallback** (`seo_wp_rest`) for WP < 6.9 and Gutenberg/Elementor JSON inspection.
- **Google Search Console (GSC) API Remediation:** Zero-dependency RS256 Service Account JWT + OAuth 2.0 (`gsc login` auto-updates `.env` and auto-refreshes on 401), daily quota guard (2,000/day + 600/min) + disk cache, GSC Web UI `Table.csv` import, 28d traffic drop & keyword cannibalization detection, and automated remediation playbooks for *"Pages aren't indexed"* and *"Items are invalid"*.
- **Keyword Rank Tracking (2-Tier: GSC + Live SERP APIs):** Reuses GSC Search Analytics or queries **Serper.dev**, **SerpApi**, and **DataForSEO** with 24h daily disk cache, `--dry-run` credit estimation, JSONL history snapshots, Striking Distance (4–20) & AI Overview citation tracking, and competitor Share of Voice.
- **Multi-Language SEO Article Writing (Agent-Native + WordPress Draft):** `seo_content_brief` researches SERP competitors (with safe Puppeteer fallback that stops on `/sorry/` CAPTCHA), auto-detects `hreflang` multilingual sites (`localizedBriefs` + language-scoped internal links), and `seo_content_score` grades SEO/E-E-A-T/AI-GEO/JSON-LD before pushing a WordPress `draft` via `seo_wp_rest`.
- **Interactive Terminal UI & Live Processing Effects:** Pretty colored tables/score bars/badges on TTY (with smart `--json` / non-TTY fallback) and step-by-step spinner progress across CLI commands.

---

## 17 MCP Tools & 6 Bundled Agent Skills

| Tool | Purpose | Mode |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `a11y`, `best-practices`) + full 6-category `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Drill-down into cached `auditId` (`dom` pattern grouping, `ssr-diff`, `schema` `jsonPath`). | Core (`--slim`) |
| `seo_compare_audits` | Score deltas & issue diff (`fixed`, `regressed`, `changed`, `unchanged`). | Full |
| `seo_cwv_trace` | Lab TTFB, FCP, 4-phase LCP, CLS culprits, optional synthetic **Lab INP**, render-blocking assets, optional CrUX p75. | Full |
| `seo_crawl_audit` | Concurrent `sitemap.xml` crawl (static HTML or `--render-js` for SPAs): duplicates, orphans, redirect chains/loops, 4xx/5xx, `hreflang`. | Full |
| `seo_export_report` | Export `auditId` to **SARIF 2.1.0**, **Markdown checklist**, **P0–P3 `ACTION-PLAN.md`** (with optional GSC Fix Matrix), or **HTML**. | Full |
| `seo_baseline` | Save, list, and diff compact SEO baselines by **Git branch** in `.seo-check/baselines/`. | Full |
| `seo_wp_rest` | WordPress REST API fallback (WP < 6.9): `resolve-url`, `update-seo-meta`, `update-media-alt`, `inspect-blocks` (Gutenberg/Elementor). | Full |
| `seo_gsc_inspect_urls` | Quota-guarded batch GSC URL Inspection API with daily disk cache. | Full |
| `seo_gsc_audit_issues` | Ingest URLs (CSV / Search Analytics / Sitemaps), group *"Pages aren't indexed"* & *"Items are invalid"*, detect 28d drops & cannibalization. | Full |
| `seo_gsc_sitemaps` | List, inspect submitted-vs-indexed gaps, and re-submit sitemaps to GSC. | Full |
| `seo_rank_check` | Check keyword ranks via Live SERP (Serper/SerpApi/DataForSEO) or GSC, with 24h cache & JSONL history. | Full |
| `seo_rank_report` | Aggregate rank trends, Striking Distance (4–20), AI Overview citations, cannibalization & Share of Voice. | Full |
| `seo_content_brief` | SERP competitor research, `hreflang` multilingual detection, intentional `angle`/`articleType`, PAA, GSC & sitemap links. | Full |
| `seo_content_trends` | Discover trending industry news & rising GSC topics (Serper News, Google News RSS) for editorial categories. | Full |
| `seo_content_score` | Offline SEO/E-E-A-T/AI-GEO & JSON-LD quality scorer (0–100) for Markdown/HTML drafts. | Full |
| `seo_doctor` | Read-only preflight check for Node.js, Chromium, cache dir, CrUX, GSC, and Live SERP API keys. | Full |

**6 Bundled Skills:** `seo-audit` (read-only), `seo-optimize` (6-step codebase fix loop), `seo-wp-optimize` (WordPress MCP / REST safe repair), `seo-gsc-fix` (GSC indexing & invalid items remediation), `seo-rank` (2-tier keyword rank tracking), `seo-write` (multi-language SEO article writer + WP draft).
**2 Specialized Agents:** `seo-auditor` (technical SEO & CWV audit), `seo-strategist` (cannibalization guard, topic cluster ownership & international SEO).

---

## Architecture & Agentic Workflow

```mermaid
flowchart TD
    U["URL / Domain (ecocoir.vn · localhost:3000)"] --> P0

    subgraph P0["Phase 0 · Auto-Diagnostics (Read-Only)"]
        direction LR
        LH["Lighthouse 13 + SEO Pro"] ~~~ CWV["CWV + Lab INP"] ~~~ CR["Sitemap + hreflang"] ~~~ GSC["GSC API / CSV"]
    end

    P0 --> G{"Phase 1 · Grill-to-Decide<br/>+ Cannibalization Guard"}

    G -->|Next.js / Laravel| OPT["seo-optimize"]
    G -->|WordPress| WP["seo-wp-optimize"]
    G -->|GSC & Schema| GFIX["seo-gsc-fix"]

    OPT & WP & GFIX --> V["Phase 2 · Verify (noCache) & Export<br/>ACTION-PLAN.md · SARIF · report.html"]
```

---

## Quick Start

### Install from npm ([`seo-web-mcp`](https://www.npmjs.com/package/seo-web-mcp))

```bash
# Option 1: Install globally from npm (registers `seo-web`, `seo-check`, `seo-web-mcp`)
npm install -g seo-web-mcp
# or with pnpm:
pnpm add -g seo-web-mcp

# Option 2: Run directly without global install (npx / pnpm dlx)
npx -y seo-web-mcp doctor
npx -y seo-web-mcp audit https://example.com

# Option 3: Build & link from local source (works on Node/nvm + pnpm v10+)
pnpm install && pnpm typecheck && pnpm test && pnpm build && pnpm cli:link
# (or with pnpm global store: pnpm add -g link:.)

# Verify executable CLI & runtime environment
seo-web --version && seo-web doctor
```

### Multi-Agent & MCP Setup

```bash
# Google Antigravity (installs plugin + all 4 skills from local or global package)
seo-web setup antigravity --scope user
# or validate & install from local repo:
agy plugin validate --strict . && agy plugin install .

# OpenAI Codex (installs MCP config + all 4 skills via npx / pnpm dlx)
seo-web setup codex --scope user --pm npm
```

Generic MCP client config (`mcp_config.json` / Claude Code / Cursor):

```json
{
  "mcpServers": {
    "seo-web": {
      "command": "npx",
      "args": ["-y", "seo-web-mcp", "serve"]
    }
  }
}
```

### Zero-Friction Skill Usage (URL-Only Auto-Start & Grill-to-Decide)

Just pass a website address — even a bare domain like `ecocoir.vn` or `localhost:3000`. The skill automatically normalizes the URL, runs diagnostic audits first, and only pauses to **grill** you with 1–3 crisp `[A]/[B]/[C]` choices when credentials, stack routing, or high-risk write approvals are needed:

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "coco coir mat"
```

### Run CLI

```bash
seo-web audit localhost:3000
seo-web inspect <auditId> schema-rich-results
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500
seo-web crawl https://example.com --max-pages 50 --concurrency 5 --fail-on-issues
seo-web baseline save <auditId> --branch main
seo-web baseline diff <newAuditId> --branch main --fail-on-regression
seo-web wp inspect-blocks 77 --type posts
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web rank check ecocoir.vn --keywords "coco coir mat,coir erosion control" --dry-run
seo-web rank diff ecocoir.vn --days 28
seo-web content trends "coco coir" --url https://ecocoir.vn --country vn --lang vi --category tin-tuc
seo-web content brief "coco coir mat" --url https://ecocoir.vn --languages "en:us,ko:kr,vi:vn" --type news --angle "B2B export 2026"
seo-web content score ./draft.md --keyword "coco coir mat" --title "Coco Coir Mat Guide" --lang en
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> --rank-report <rankReport.json> -o ACTION-PLAN.md
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
```

## Documentation Hub & Demo

- **Bilingual Documentation Hub:** [`docs/README.md`](./docs/README.md) · **English Index:** [`docs/en/README.md`](./docs/en/README.md) · **Tiếng Việt:** [`docs/vi/README.md`](./docs/vi/README.md)
- **CLI, Multi-Agent Setup & Prompt Library:** [`docs/en/USAGE_AND_PROMPTS.md`](./docs/en/USAGE_AND_PROMPTS.md)
- **Keyword Rank Tracking & SEO Writing Guide:** [`docs/en/RANK_AND_WRITE_DEMO.md`](./docs/en/RANK_AND_WRITE_DEMO.md)
- **Next.js (App Router / TypeScript) Demo Guide:** [`docs/en/NEXTJS_DEMO.md`](./docs/en/NEXTJS_DEMO.md)
- **Laravel 11+ (Blade / Inertia / Multi-Tenant) Demo Guide:** [`docs/en/LARAVEL_DEMO.md`](./docs/en/LARAVEL_DEMO.md)
- **WordPress (MCP + REST Fallback) Demo Guide:** [`docs/en/WORDPRESS_DEMO.md`](./docs/en/WORDPRESS_DEMO.md)
- **Google Search Console (GSC) API Remediation Guide:** [`docs/en/GSC_DEMO.md`](./docs/en/GSC_DEMO.md)

## License

MIT License.
