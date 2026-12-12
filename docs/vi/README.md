# Tài liệu Tiếng Việt — `seo-web-mcp` (`seo-web` v1.6.1)

[English](../en/README.md) | **Tiếng Việt** | [Mục lục gốc](../README.md)

Bộ tài liệu hướng dẫn cài đặt, chạy CLI `seo-web`, kết nối 12 MCP tools & 4 Agent Skills (cơ chế **chỉ cần nhập URL — tự động chạy & Grill-to-Decide**), kèm hướng dẫn demo thực chiến cho từng nền tảng.

---

## Danh sách tài liệu

| Tài liệu | Nội dung chính | Bản Tiếng Anh |
| :--- | :--- | :--- |
| [**Hướng dẫn sử dụng & Bộ Prompt mẫu**](./USAGE_AND_PROMPTS.md) | Cài đặt `seo-web`, kết nối Antigravity / Codex / Cursor, bảng 12 MCP tools & 4 skills, lệnh CLI và bộ prompt mẫu. | [`en/USAGE_AND_PROMPTS.md`](../en/USAGE_AND_PROMPTS.md) |
| [**Demo Next.js (App Router / TS)**](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR Parity (`'use client'`), `next/image` & `media-optimization`, Lab INP (`--inp`), `app/sitemap.ts`, Git Baseline PR gate, Security Headers. | [`en/NEXTJS_DEMO.md`](../en/NEXTJS_DEMO.md) |
| [**Demo Laravel 11+ (Blade / Inertia / SaaS)**](./LARAVEL_DEMO.md) | Blade components, Inertia/Livewire SSR, `@push('schema')` (Schema 2026), N+1 TTFB + Lab INP, `spatie/laravel-sitemap`, `SecurityHeadersMiddleware`, Multi-Tenant SaaS. | [`en/LARAVEL_DEMO.md`](../en/LARAVEL_DEMO.md) |
| [**Demo WordPress (MCP + REST Fallback)**](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, MU-Plugin `seo-check-abilities.php` (6 abilities + Audit Log + 301 + Yoast/Rank Math/AIOSEO/SEOPress), **WP REST Fallback (`seo_wp_rest`) cho WP < 6.9**, Elementor/Gutenberg inspector. | [`en/WORDPRESS_DEMO.md`](../en/WORDPRESS_DEMO.md) |
| [**Demo Google Search Console (GSC) API**](./GSC_DEMO.md) | Service Account RS256 / OAuth `seo-web gsc login`, Quota Guard (2.000/ngày), xử lý *"Pages aren't indexed"* & *"Items are invalid"*, import `Table.csv`, tụt traffic 28 ngày & cannibalization. | [`en/GSC_DEMO.md`](../en/GSC_DEMO.md) |
| [**Mẫu cấu hình Codex MCP**](./../codex-config.example.toml) | File cấu hình mẫu `~/.codex/config.toml` cho `seo-web` + WordPress MCP. | [`codex-config.example.toml`](../codex-config.example.toml) |

## Cách dùng nhanh (Chỉ cần nhập địa chỉ web)

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
```
