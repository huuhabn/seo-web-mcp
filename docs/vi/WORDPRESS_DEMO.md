# Tối ưu SEO WordPress với `seo-web` + WordPress MCP

[English](../en/WORDPRESS_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](../README.md)

Quy trình kiểm toán, sửa lỗi Database an toàn và xác minh chống hồi quy cho WordPress (Blog, Elementor, WooCommerce, WPML/Polylang).

- `seo-web`: Lighthouse 13 + SEO Pro, CWV CDP trace, crawl `sitemap_index.xml`, so sánh regression và WordPress REST fallback (`seo_wp_rest`).
- WordPress MCP (`WordPress/mcp-adapter` + `seo-mcp-abilities.php`): 6 abilities cho WP 6.9+ kèm post revision, audit log và tự động xóa cache.

---

## 1. Kiến trúc luồng xử lý

```text
[AI Agent: Antigravity / Codex / Cursor]
   │
   ├── 1. seo-web (Audit, Trace, Crawl, Verify & WP REST Fallback)
   │      ├── seo_lighthouse_audit  ──> 4 category + report.html
   │      ├── seo_inspect_issue     ──> Gom DOM pattern, ảnh src, Schema jsonPath
   │      ├── seo_cwv_trace         ──> Ảnh LCP lazy-load, CLS Elementor, plugin JS, Lab INP
   │      ├── seo_crawl_audit       ──> sitemap_index.xml trùng Title, 404, redirect, hreflang
   │      ├── seo_wp_rest           ──> REST API fallback cho WP < 6.9 (không cần plugin)
   │      └── seo_compare_audits    ──> Xác nhận regressedCount === 0 sau khi xóa cache
   │
   └── 2. WordPress MCP (WP 6.9+ Scoped DB Mutations)
          ├── seo-fix/resolve-url      ──> URL / ảnh -WxH -> post_id / attachment_id
          ├── seo-fix/update-seo-meta  ──> Yoast / Rank Math / AIOSEO / SEOPress + Revision + Purge
          ├── seo-fix/update-media-alt ──> Cập nhật _wp_attachment_image_alt + Audit Log
          ├── seo-fix/inspect-blocks   ──> Bóc tách Gutenberg blocks & _elementor_data JSON
          ├── seo-fix/upsert-redirect  ──> Redirection / Rank Math 301 (Approval Gate)
          └── seo-fix/get-audit-log    ──> Đọc lịch sử thay đổi để rollback
```

---

## 2. Thiết lập nhanh

### Cách A: WordPress 6.9+ với `WordPress/mcp-adapter` (Khuyên dùng)

1. Cài và kích hoạt `mcp-adapter`:

   ```bash
   wp plugin install mcp-adapter --activate
   ```

2. Copy `wordpress-plugin/seo-mcp-abilities.php` vào `wp-content/mu-plugins/`.
3. Tạo user `seo_agent` với quyền Editor (không dùng Administrator), tạo Application Password tại Users → Profile và export `WP_MCP_AUTH_TOKEN`:

   ```bash
   export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx' | base64)"
   source ~/.zshrc
   curl -i -H "Authorization: $WP_MCP_AUTH_TOKEN" https://your-wp-site.com/wp-json/wp/v2/users/me
   ```

### Cách B: WordPress < 6.9 (Không cần plugin — `seo_wp_rest`)

```bash
export WP_SITE_URL="https://your-wp-site.com"
export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx' | base64)"
source ~/.zshrc

seo-web wp resolve https://your-wp-site.com/bai-viet-mau/
seo-web wp inspect-blocks 77 --type posts
```

### Build `seo-web` & Kết nối AI Agent

```bash
pnpm install && pnpm build && pnpm cli:link
seo-web --version && seo-web doctor
```

- OpenAI Codex (`~/.codex/config.toml`):

  ```toml
  [mcp_servers.seo-check]
  command = "seo-web"
  args = ["serve"]
  env_vars = ["WP_SITE_URL", "WP_MCP_AUTH_TOKEN", "CRUX_API_KEY", "GSC_SITE_URL", "GOOGLE_APPLICATION_CREDENTIALS"]

  # Thêm nếu dùng Cách A (WP 6.9+ mcp-adapter):
  [mcp_servers.wordpress]
  url = "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server"
  env_http_headers = { Authorization = "WP_MCP_AUTH_TOKEN" }
  ```

  Cài skills: `seo-web setup codex --scope user --pm pnpm`.

- Google Antigravity: `agy plugin validate --strict . && agy plugin install .`
- Cursor (`~/.cursor/mcp.json`):

  ```json
  {
    "mcpServers": {
      "seo-check": { "command": "seo-web", "args": ["serve"] },
      "wordpress": {
        "url": "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server",
        "headers": { "Authorization": "${env:WP_MCP_AUTH_TOKEN}" }
      }
    }
  }
  ```

---

## 3. Hàng rào an toàn

| Tác vụ | Chế độ | Hành vi |
| :--- | :--- | :--- |
| SEO Title, Meta Description, Canonical (Yoast / Rank Math / AIOSEO / SEOPress) | Auto-Fix | Cập nhật qua `seo-fix/update-seo-meta` hoặc `seo_wp_rest`; lưu Revision + Audit Log + xóa cache. |
| `alt` ảnh Media Library (`_wp_attachment_image_alt`) | Auto-Fix | Tự gỡ hậu tố `-WxH` và điền `alt` mô tả. |
| HTML `post_content`, `_elementor_data`, 301 Redirect, Slug | Approval Gate | Hiện bảng diff Trước → Sau và hỏi `[A]/[B]/[C]` trước khi ghi. |
| Theme PHP, WP Rocket, LiteSpeed, Cloudflare, template WooCommerce | Read-Only | Xuất checklist trong `ACTION-PLAN.md`, không sửa PHP hay option cache. |
| Lỗi runtime (`score: null`, WAF 403, timeout) | Không ghi DB | Tách vào `runtimeErrors` và hướng dẫn whitelist IP trên WAF. |

---

## 4. Cách dùng & Kịch bản thực tế

```text
/seo-wp-optimize ecocoir.vn
```

1. Blog / Tin tức: Sửa `<title>` mobile (> 580px), thiếu meta description, `alt` Media Library và tín hiệu tác giả/ngày E-E-A-T.
2. WooCommerce Schema: Tự nhận diện `meta.siteType === "ecommerce"`, bắt thiếu `priceCurrency`, sai enum `availability`, URL ảnh 404 và schema cũ (`HowTo`).
3. Elementor + Cache CWV: Chỉ đích danh ảnh hero cần loại khỏi Lazy Load, script plugin chặn render và section Elementor cần khóa `min-height`/`aspect-ratio`.
4. Crawl `sitemap_index.xml` & WPML/Polylang: Tách trùng bài lẻ khỏi phân trang (`%%page%%`), ánh xạ 404 sang 301 (Approval Gate) và kiểm tra `hreflang` đối xứng.
5. WordPress + GSC (`/seo-gsc-fix`): Sửa lỗi `noindex`/canonical/redirect từ GSC và xem hoặc rollback thay đổi qua `seo-fix/get-audit-log`.

---

## 5. Lệnh CLI nhanh

```bash
seo-web doctor
seo-web audit https://my-wp-site.com/ --device mobile --categories "seo,ssr-parity,onpage-rich,ai-geo"
seo-web inspect <auditId> schema-rich-results
seo-web inspect <auditId> media-optimization
seo-web cwv https://my-wp-site.com/ --network slow-4g --cpu 4 --inp --max-lcp 2500
seo-web crawl https://my-wp-site.com/ --sitemap https://my-wp-site.com/sitemap_index.xml --max-pages 50 --concurrency 3 --delay 200
seo-web wp resolve https://my-wp-site.com/bai-viet-mau/
seo-web wp inspect-blocks 77 --type posts
seo-web export <auditId> --format action-plan -o WP-ACTION-PLAN.md
```

---

## 6. Xử lý sự cố thường gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
| :--- | :--- | :--- |
| `seo_compare_audits` vẫn báo `unchanged` sau khi sửa DB | Cache cũ ở Cloudflare, LiteSpeed, WP Rocket hoặc Varnish. | Xóa cache CDN/hosting, chờ 5–10s rồi chạy lại với `--no-cache`. |
| `score: null` kèm 403 / timeout | Wordfence, iThemes hoặc Cloudflare Bot Fight Mode chặn Chromium. | Whitelist IP máy chạy audit trên WAF. |
| Đã sửa `alt` Media Library nhưng `image-alt` vẫn lỗi | `post_content` cũ hoặc widget Elementor lưu cứng `<img alt="">`. | Chạy `inspect-blocks` để tìm đúng block/widget và duyệt diff. |
| `401 Unauthorized` dù Application Password đúng | Apache/Nginx tước bỏ header `Authorization`. | Thêm `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1` vào `.htaccess`. |
| `429` / `503` khi crawl | Shared hosting giới hạn PHP worker. | Giảm `--concurrency 2` và tăng `--delay 250`. |
