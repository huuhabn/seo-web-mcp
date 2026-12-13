# Tài liệu Tiếng Việt — `seo-web-mcp`

[English](../en/README.md) | **Tiếng Việt** | [Mục lục gốc](../README.md)

Hướng dẫn cài đặt, tham chiếu CLI `seo-web`, 17 MCP tools, 6 Agent Skills và demo thực tế cho từng nền tảng.

---

## Danh sách tài liệu

| Tài liệu | Nội dung chính | Tiếng Anh |
| :--- | :--- | :--- |
| [Hướng dẫn sử dụng & Prompt mẫu](./USAGE_AND_PROMPTS.md) | Cài đặt, kết nối Antigravity / Codex / Cursor, bảng MCP tools & skills, lệnh CLI và prompt mẫu. | [`en/USAGE_AND_PROMPTS.md`](../en/USAGE_AND_PROMPTS.md) |
| [Theo dõi Thứ hạng & Viết bài SEO](./RANK_AND_WRITE_DEMO.md) | Rank tracking 2 tầng (GSC + Live SERP), Striking Distance, viết/chấm điểm bài đa ngôn ngữ + đẩy draft WordPress. | [`en/RANK_AND_WRITE_DEMO.md`](../en/RANK_AND_WRITE_DEMO.md) |
| [Demo Next.js](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR parity, `next/image`, Lab INP, `app/sitemap.ts`, Git baseline, security headers. | [`en/NEXTJS_DEMO.md`](../en/NEXTJS_DEMO.md) |
| [Demo Laravel](./LARAVEL_DEMO.md) | Blade components, Inertia/Livewire SSR, `@push('schema')`, N+1 TTFB + Lab INP, sitemap, multi-tenant SaaS. | [`en/LARAVEL_DEMO.md`](../en/LARAVEL_DEMO.md) |
| [Demo WordPress](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, MU-Plugin `seo-mcp-abilities.php`, WP REST fallback (`seo_wp_rest`), Gutenberg/Elementor. | [`en/WORDPRESS_DEMO.md`](../en/WORDPRESS_DEMO.md) |
| [Demo Google Search Console (GSC)](./GSC_DEMO.md) | Service Account & OAuth (`gsc login`), Quota Guard, xử lý lỗi index/schema, `Table.csv`, tụt traffic 28d, cannibalization. | [`en/GSC_DEMO.md`](../en/GSC_DEMO.md) |
| [Mẫu cấu hình Codex MCP](../codex-config.example.toml) | File `~/.codex/config.toml` mẫu cho `seo-web` và WordPress MCP. | [`codex-config.example.toml`](../codex-config.example.toml) |

## Cách dùng nhanh

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "thảm xơ dừa"
```
