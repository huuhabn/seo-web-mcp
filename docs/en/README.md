# English Documentation — `seo-web-mcp` (`seo-web` v1.7.0)

**English** | [Tiếng Việt](../vi/README.md) | [Docs Hub](../README.md)

Complete setup, CLI reference, 16 MCP tools, 6 zero-friction **URL-Only Auto-Start & Grill-to-Decide** Agent Skills, and hands-on playbooks for Rank Tracking, Multi-Language SEO Article Writing, Next.js, Laravel, WordPress, and Google Search Console API.

---

## Documentation Guides

| Guide | Focus Areas | Vietnamese Version |
| :--- | :--- | :--- |
| [**Usage Guide, CLI & Prompt Library**](./USAGE_AND_PROMPTS.md) | Installing `seo-web`, connecting Antigravity / Codex / Cursor, 16 MCP tools & 6 skills, CLI cheatsheet, and battle-tested prompts. | [`vi/USAGE_AND_PROMPTS.md`](../vi/USAGE_AND_PROMPTS.md) |
| [**Keyword Rank Tracking & SEO Writing**](./RANK_AND_WRITE_DEMO.md) | 2-tier Rank Tracking (GSC + Serper/SerpApi/DataForSEO), Striking Distance, and Multi-Language SEO Article Brief/Scorer + WP Draft. | [`vi/RANK_AND_WRITE_DEMO.md`](../vi/RANK_AND_WRITE_DEMO.md) |
| [**Next.js (App Router / TS) Demo Guide**](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR Parity (`'use client'`), `next/image` + `media-optimization`, Lab INP (`--inp`), `app/sitemap.ts`, Git Branch Baseline PR gates, Security Headers. | [`vi/NEXTJS_DEMO.md`](../vi/NEXTJS_DEMO.md) |
| [**Laravel 11+ (Blade / Inertia / SaaS) Demo Guide**](./LARAVEL_DEMO.md) | Blade components, Inertia/Livewire SSR, `@push('schema')` (2026 Schema), N+1 TTFB + Lab INP, `spatie/laravel-sitemap`, `SecurityHeadersMiddleware`, Multi-Tenant SaaS. | [`vi/LARAVEL_DEMO.md`](../vi/LARAVEL_DEMO.md) |
| [**WordPress (MCP + REST Fallback) Demo Guide**](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, hardened MU-Plugin `seo-check-abilities.php` (6 abilities + Audit Log + 301 + Yoast/Rank Math/AIOSEO/SEOPress), **WP REST API fallback (`seo_wp_rest`) for WP < 6.9**, Elementor/Gutenberg inspector. | [`vi/WORDPRESS_DEMO.md`](../vi/WORDPRESS_DEMO.md) |
| [**Google Search Console (GSC) API Guide**](./GSC_DEMO.md) | Zero-dependency RS256 Service Account & OAuth `seo-web gsc login`, 2,000/day Quota Guard, fixing *"Pages aren't indexed"* & *"Items are invalid"*, `Table.csv` import, 28d traffic drops & cannibalization. | [`vi/GSC_DEMO.md`](../vi/GSC_DEMO.md) |
| [**Codex MCP Config Example**](./../codex-config.example.toml) | Ready-to-use `~/.codex/config.toml` template for `seo-web` + WordPress MCP. | [`codex-config.example.toml`](../codex-config.example.toml) |

## Zero-Friction Usage (Just Pass a Website URL)

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "coco coir mat"
```
