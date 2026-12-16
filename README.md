<div align="center">
  <img src="assets/banner.svg" alt="SEO Web MCP Banner" width="100%" />

  # 🔍 SEO Web MCP
  Automated SEO audit and remediation for AI agents, CI/CD, WordPress, and GSC.

  [![npm version](https://img.shields.io/npm/v/seo-web-mcp)](https://www.npmjs.com/package/seo-web-mcp)
  ![License](https://img.shields.io/badge/license-MIT-green)

  **English** | [Tiếng Việt](./README.vi.md)
</div>

---

MCP Server, CLI, and multi-agent plugin combining Lighthouse 13 with the SEO Pro Engine (`ssr-parity`, `onpage-rich`, `media-optimization`, `ai-geo`), Core Web Vitals CDP tracing, `sitemap.xml` crawling, Git branch baselines, WordPress MCP/REST integration, Google Search Console (GSC) remediation, keyword rank tracking, and multi-language SEO content tools.

Supports `npm` and `pnpm`, packaged for Google Antigravity, OpenAI Codex, Claude Code, Gemini CLI, Cursor, and GitHub Actions CI/CD.

---

## Core Capabilities

- Parallel execution & caching: Runs Lighthouse and HTTP prefetch in parallel with TTL+LRU caching, in-memory LHR cache, idle Chromium auto-reaper (`SEO_CHECK_BROWSER_IDLE_MS`), and bounded 512KB HTML streaming.
- SEO Pro Engine & 6-category `report.html`:
  - `ssr-parity`: Diffs `<title>`, meta description, canonical, JSON-LD, `<h1>`, internal links, and visible text between Raw HTML and Rendered DOM.
  - `onpage-rich`: Checks SERP pixel width, heading hierarchy, Open Graph, Schema.org Rich Results (with image HTTP 200 and deprecated schema guards), `media-optimization`, E-E-A-T signals, and `security-headers`.
  - `ai-geo`: Validates `/llms.txt`, 3-tier AI crawler rules (Search, User-triggered, Training), `Content-Signal`, semantic landmarks, and `WebMCP`.
- Core Web Vitals & Lab INP: 4-phase LCP breakdown, CLS session windows, synthetic Lab INP (`--inp`), render-blocking assets, and optional CrUX p75 field data.
- WordPress MCP & REST fallback: Hardened MU-Plugin (`wordpress-plugin/seo-mcp-abilities.php`) with 6 abilities, post revisions, audit log, 301 redirects, and Yoast/Rank Math/AIOSEO/SEOPress support, plus `seo_wp_rest` fallback for WP < 6.9 and Gutenberg/Elementor inspection.
- Google Search Console (GSC) API: Service Account RS256 JWT + OAuth 2.0 (`gsc login`), daily quota guard (2,000/day, 600/min) with disk cache, `Table.csv` import, 28-day traffic drop & cannibalization detection, and remediation playbooks.
- Keyword rank tracking: 2-tier tracking via GSC Search Analytics or Live SERP APIs (Serper.dev, SerpApi, DataForSEO) with 24h cache, `--dry-run`, JSONL history, Striking Distance (4–20), AI Overview citations, and Share of Voice.
- Multi-language SEO writing: `seo_content_brief` analyzes SERP competitors and `hreflang` locales, `seo_content_score` grades SEO/E-E-A-T/AI-GEO/JSON-LD, and `seo_wp_rest` pushes WordPress drafts.

---

## MCP Tools & Agent Skills

| Tool | Purpose | Mode |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `a11y`, `best-practices`) + `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Drill down into cached `auditId` (`dom`, `ssr-diff`, `schema`). | Core (`--slim`) |
| `seo_compare_audits` | Score deltas and issue diff (`fixed`, `regressed`, `changed`, `unchanged`). | Full |
| `seo_cwv_trace` | Lab TTFB, FCP, 4-phase LCP, CLS culprits, Lab INP, render-blocking assets, CrUX p75. | Full |
| `seo_crawl_audit` | Concurrent `sitemap.xml` crawl (static or `--render-js`): duplicates, orphans, redirects, 4xx/5xx, `hreflang`. | Full |
| `seo_export_report` | Export `auditId` to SARIF 2.1.0, Markdown checklist, P0–P3 `ACTION-PLAN.md`, or HTML. | Full |
| `seo_unified_report_export` | Export a [unified report](docs/unified-reports.md) as HTML, PDF, CSV, or JSON. | Full |
| `seo_baseline` | Save, list, and diff SEO baselines by Git branch in `.seo-check/baselines/`. | Full |
| `seo_wp_rest` | WordPress REST fallback: `resolve-url`, `update-seo-meta`, `update-media-alt`, `inspect-blocks`. | Full |
| `seo_gsc_inspect_urls` | Quota-guarded batch GSC URL Inspection API with daily disk cache. | Full |
| `seo_gsc_audit_issues` | Group indexing and schema issues, detect 28-day drops and cannibalization. | Full |
| `seo_gsc_sitemaps` | List, inspect submitted-vs-indexed gaps, and resubmit sitemaps to GSC. | Full |
| `seo_rank_check` | Check keyword ranks via Live SERP or GSC with 24h cache and JSONL history. | Full |
| `seo_rank_report` | Summarize rank trends, Striking Distance (4–20), AI Overview citations, and Share of Voice. | Full |
| `seo_content_brief` | Build SERP competitor brief with `hreflang` detection, PAA, GSC, and internal links. | Full |
| `seo_content_trends` | Discover trending industry news and rising GSC topics for editorial categories. | Full |
| `seo_content_score` | Offline SEO/E-E-A-T/AI-GEO & JSON-LD quality scorer (0–100) for Markdown/HTML drafts. | Full |
| `seo_doctor` | Read-only preflight check for Node.js, Chromium, cache, CrUX, GSC, and SERP keys. | Full |

Skills (6): `seo-audit` (read-only), `seo-optimize` (codebase fix loop), `seo-wp-optimize` (WordPress repair), `seo-gsc-fix` (GSC remediation), `seo-rank` (rank tracking), `seo-write` (SEO article writer + WP draft).

Agents (2): `seo-auditor` (technical SEO & CWV audit), `seo-strategist` (cannibalization guard, topic clusters & international SEO).

---

## Workflow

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
# Global install (registers seo-web, seo-check, seo-web-mcp)
npm install -g seo-web-mcp
# or
pnpm add -g seo-web-mcp

# Run without global install
npx -y seo-web-mcp doctor
npx -y seo-web-mcp audit https://example.com

# Build & link from local source
pnpm install && pnpm typecheck && pnpm test && pnpm build && pnpm cli:link

# Verify CLI & environment
seo-web --version && seo-web doctor
```

### Multi-Agent & MCP Setup

```bash
# Google Antigravity
seo-web setup antigravity --scope user
# or from local repo:
agy plugin validate --strict . && agy plugin install .

# OpenAI Codex
seo-web setup codex --scope user --pm npm
```

Generic MCP config (`mcp_config.json` / Claude Code / Cursor):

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

### Skill Usage

Pass a domain or URL (e.g. `ecocoir.vn` or `localhost:3000`). The skill normalizes the URL, runs diagnostics first, and asks short `[A]/[B]/[C]` questions only when credentials, routing, or high-risk approvals are needed:

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "coco coir mat"
```

### CLI Examples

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

## Documentation

- [Unified reports](docs/unified-reports.md) covers report inputs and HTML, PDF, CSV and JSON exports.
- Bilingual Index: [`docs/README.md`](./docs/README.md) · English: [`docs/en/README.md`](./docs/en/README.md) · Tiếng Việt: [`docs/vi/README.md`](./docs/vi/README.md)
- CLI, Setup & Prompts: [`docs/en/USAGE_AND_PROMPTS.md`](./docs/en/USAGE_AND_PROMPTS.md)
- Rank Tracking & SEO Writing: [`docs/en/RANK_AND_WRITE_DEMO.md`](./docs/en/RANK_AND_WRITE_DEMO.md)
- Next.js Demo: [`docs/en/NEXTJS_DEMO.md`](./docs/en/NEXTJS_DEMO.md)
- Laravel Demo: [`docs/en/LARAVEL_DEMO.md`](./docs/en/LARAVEL_DEMO.md)
- WordPress Demo: [`docs/en/WORDPRESS_DEMO.md`](./docs/en/WORDPRESS_DEMO.md)
- GSC Remediation Demo: [`docs/en/GSC_DEMO.md`](./docs/en/GSC_DEMO.md)

## License

MIT License.
