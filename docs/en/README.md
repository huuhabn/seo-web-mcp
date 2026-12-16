# English Documentation — `seo-web-mcp`

**English** | [Tiếng Việt](../vi/README.md) | [Docs Hub](../README.md)

Setup, CLI reference, 18 MCP tools, 6 Agent Skills, and practical guides for Rank Tracking, SEO Writing, Next.js, Laravel, WordPress, and Google Search Console.

---

## Guides

| Guide | Focus | Vietnamese |
| :--- | :--- | :--- |
| [Usage Guide, CLI & Prompts](./USAGE_AND_PROMPTS.md) | Installation, Antigravity / Codex / Cursor setup, MCP tools, skills, CLI reference, and prompts. | [`vi/USAGE_AND_PROMPTS.md`](../vi/USAGE_AND_PROMPTS.md) |
| [Rank Tracking & SEO Writing](./RANK_AND_WRITE_DEMO.md) | 2-tier rank tracking (GSC + Live SERP), Striking Distance, and multi-language article brief/scorer + WP draft. | [`vi/RANK_AND_WRITE_DEMO.md`](../vi/RANK_AND_WRITE_DEMO.md) |
| [Next.js Demo](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR parity, `next/image`, Lab INP, `app/sitemap.ts`, Git baselines, security headers. | [`vi/NEXTJS_DEMO.md`](../vi/NEXTJS_DEMO.md) |
| [Laravel Demo](./LARAVEL_DEMO.md) | Blade components, Inertia/Livewire SSR, `@push('schema')`, N+1 TTFB + Lab INP, sitemaps, multi-tenant SaaS. | [`vi/LARAVEL_DEMO.md`](../vi/LARAVEL_DEMO.md) |
| [WordPress Demo](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, MU-Plugin `seo-mcp-abilities.php`, WP REST fallback (`seo_wp_rest`), Gutenberg/Elementor. | [`vi/WORDPRESS_DEMO.md`](../vi/WORDPRESS_DEMO.md) |
| [GSC API Guide](./GSC_DEMO.md) | Service Account & OAuth (`gsc login`), Quota Guard, fixing indexing/schema issues, `Table.csv`, 28d drops, cannibalization. | [`vi/GSC_DEMO.md`](../vi/GSC_DEMO.md) |
| [Codex MCP Config](../codex-config.example.toml) | `~/.codex/config.toml` template for `seo-web` and WordPress MCP. | [`codex-config.example.toml`](../codex-config.example.toml) |

## Quick Skill Usage

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "coco coir mat"
```
