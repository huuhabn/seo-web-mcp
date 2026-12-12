# Contributing to SEO Web MCP

Thank you for your interest in contributing to **SEO Web MCP** (`seo-web-mcp`)!

## Prerequisites

- **Node.js** `>= 22.19.0`
- **pnpm** (`corepack enable` or `npm install -g pnpm`)
- **Chrome / Chromium** (auto-resolved via Puppeteer or `CHROME_PATH`)

## Local Development Setup

```bash
git clone https://github.com/huuhabn/seo-web-mcp.git
cd seo-web-mcp
pnpm install
```

### Verification Commands

Before opening a pull request, please make sure all checks pass:

```bash
pnpm typecheck   # TypeScript strict check (tsc --noEmit)
pnpm test        # Unit tests (vitest run)
pnpm build       # Compile dist/ and sync executable permissions
```

If you modified skills, agents, or plugin manifests, also verify plugin packaging:

```bash
agy plugin validate .
```

## Project Structure

- `src/plugins/seo-pro/` — SEO Pro Engine (`ssr-parity`, `onpage-rich`, `ai-geo`)
- `src/crawl/` — Sitemap & concurrent HTML/JS crawler (`hreflang`, duplicates, orphans, redirects)
- `src/cwv/` — Core Web Vitals CDP tracer (LCP 4-phase, CLS, Lab INP, CrUX)
- `src/gsc/` — Google Search Console API client, CSV parser & remediation
- `src/wordpress/` — WordPress REST API fallback & Gutenberg/Elementor block inspector
- `src/export/` — SARIF 2.1.0, Markdown, `ACTION-PLAN.md`, and HTML exporters
- `skills/` & `agents/` — Multi-agent skills (`seo-audit`, `seo-optimize`, `seo-wp-optimize`, `seo-gsc-fix`) and agents (`seo-auditor`, `seo-strategist`)
- `wordpress-plugin/` — Hardened WordPress MU-Plugin (`seo-check-abilities.php`)

## Pull Request Guidelines

1. Keep changes focused and well-scoped.
2. Add or update unit tests under `tests/` for any new rule, schema, or CLI/MCP behavior.
3. Never commit `.env` files, OAuth tokens, or local `.seo-check/` report artifacts.
4. Use conventional commit prefixes (`feat:`, `fix:`, `docs:`, `chore:`, `test:`).

## Reporting Issues

Please open an issue at [github.com/huuhabn/seo-web-mcp/issues](https://github.com/huuhabn/seo-web-mcp/issues) with:
- Node.js version and OS
- Command or MCP tool invoked
- Minimal reproduction URL or test case
