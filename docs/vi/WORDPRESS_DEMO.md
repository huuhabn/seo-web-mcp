# Hướng dẫn Demo Thực chiến: Tối ưu SEO WordPress với `seo-web-mcp` + WordPress MCP 

[English](../en/WORDPRESS_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](./README.md)

Tài liệu này tập trung hoàn toàn vào quy trình **kiểm toán, sửa lỗi tự động trong Database và xác minh chống regression cho website WordPress** (Blog, Tin tức, Landing Page Elementor, WooCommerce, Đa ngôn ngữ WPML/Polylang) bằng cách kết hợp:

- **`seo-web-mcp` ("Mắt" — Chẩn đoán & Kiểm chứng):** Chạy Lighthouse 13 + SEO Pro (`ssr-parity`, `onpage-rich`, `ai-geo`, Schema 2026, E-E-A-T, Security Headers), đo Core Web Vitals (CDP Trace), crawl `sitemap_index.xml`, so sánh `before/after` và xuất báo cáo.
- **WordPress MCP (`WordPress/mcp-adapter` + `seo-check-abilities.php`, "Tay" — Ghi thay đổi an toàn):** Quy đổi URL sang `post_id`/`attachment_id`, cập nhật Yoast SEO / Rank Math metadata, điền `alt` Media Library và tự động xóa cache trang.

---

## 1. Kiến trúc luồng xử lý trên WordPress

```text
[AI Agent: Antigravity / Codex / Cursor]
   │
   ├── 1. seo-web-mcp (Audit & Verify)
   │      ├── seo_lighthouse_audit  ──> Điểm 4 category, lỗi Title/Meta/Alt/Schema/E-E-A-T/AI-GEO
   │      ├── seo_inspect_issue     ──> Gom DOM lỗi theo patternSelector + lấy src ảnh + jsonPath Schema
   │      ├── seo_cwv_trace         ──> Bắt ảnh LCP bị loading="lazy", node CLS Elementor, plugin JS chặn render
   │      ├── seo_crawl_audit       ──> Quét sitemap_index.xml (trùng Title phân trang, 404, redirect chain, hreflang)
   │      └── seo_compare_audits    ──> Xác nhận verdict === "improved" & regressedCount === 0 sau khi xóa cache
   │
   └── 2. WordPress MCP (Scoped DB Mutations)
          ├── seo-fix/resolve-url      ──> Quy đổi URL bài viết / ảnh (tự gỡ hậu tố -WxH) -> post_id / attachment_id
          ├── seo-fix/update-seo-meta  ──> Ghi Title, Meta Desc, Canonical vào Yoast / Rank Math + Purge Cache
          └── seo-fix/update-media-alt ──> Cập nhật _wp_attachment_image_alt trong Media Library
```

---

## 2. Thiết lập môi trường Demo WordPress (5 phút)

### Bước 1: Chuẩn bị trên site WordPress (WP 6.9+)

1. **Cài và kích hoạt `mcp-adapter` chính thức:**

   ```bash
   wp plugin install mcp-adapter --activate
   ```

2. **Cài MU-Plugin mở 6 SEO Repair Abilities :**
   Copy file `wordpress-plugin/seo-check-abilities.php` từ repo `seo-web-mcp` vào thư mục `wp-content/mu-plugins/` trên server WordPress.
   *(MU-Plugin tự động kích hoạt, siết quyền `/wp-json/mcp/` lên tối thiểu `edit_posts`, tự lưu Post Revision & ghi Audit Log (`seo-fix/get-audit-log`), hỗ trợ cả **Yoast SEO, Rank Math, AIOSEO và SEOPress**, thêm 301 Redirect (`seo-fix/upsert-redirect`), kiểm tra block Gutenberg/Elementor (`seo-fix/inspect-blocks`), tự gỡ hậu tố ảnh `-768x432.webp` và tự purge cache WordPress/LiteSpeed/WP Rocket/W3TC.)*

3. **Tạo tài khoản riêng cho AI Agent (Bắt buộc với Production):**
   - Tạo user `seo_agent` chỉ có quyền **Editor** (`edit_posts`, `edit_others_posts`, `upload_files`) — **tuyệt đối không dùng Administrator**.
   - Vào **Users → Profile → Application Passwords** tạo mật khẩu ứng dụng, sau đó mã hóa Base64 `seo_agent:xxxx xxxx xxxx` (hoặc dùng token theo cấu hình auth của site) và đặt vào biến môi trường `WP_MCP_AUTH_TOKEN`.

### Bước 2: Build `seo-web-mcp` và kiểm tra Preflight

```bash
# Build và đăng ký lệnh executable `seo-web` toàn cục (chạy 1 lần; tương thích nvm & pnpm v10+)
pnpm install && pnpm build && pnpm cli:link
# (hoặc: pnpm add -g link:.)

seo-web --version && seo-web doctor
```

Đảm bảo cả 3 mục `node_runtime` (`>=22.19`), `chromium_binary` và `data_directory` đều trả về `"status": "ok"`.

### Bước 3: Khai báo song song 2 MCP Server

**Cách A — OpenAI Codex (`~/.codex/config.toml`):**

```toml
[mcp_servers.seo-check]
command = "pnpm"
args = ["dlx", "seo-web-mcp@1.6.1", "serve"]
startup_timeout_sec = 30
tool_timeout_sec = 120

# Kết nối WordPress từ xa (Staging/Production) qua Streamable HTTP (dùng Application Password):
# Đặt biến môi trường: export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx' | base64)"
[mcp_servers.wordpress]
url = "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server"
env_http_headers = { Authorization = "WP_MCP_AUTH_TOKEN" }

# Hoặc kết nối WordPress local / qua SSH bằng WP-CLI (STDIO):
# [mcp_servers.wordpress]
# command = "wp"
# args = ["--path=/var/www/html", "mcp-adapter", "serve", "--server=mcp-adapter-default-server", "--user=seo_agent"]
```

Sau đó cài đủ 3 skill (`seo-audit`, `seo-optimize`, `seo-wp-optimize`):

```bash
seo-web setup codex --scope user --pm pnpm
```

**Cách B — Google Antigravity (`mcp_config.json`):**

```json
{
  "mcpServers": {
    "seo-check": {
      "command": "node",
      "args": ["${PLUGIN_ROOT}/bin/seo-web.mjs", "serve"],
      "env": { "SEO_CHECK_DATA_DIR": "${PLUGIN_DATA}" },
      "timeoutSeconds": 120
    },
    "wordpress": {
      "command": "wp",
      "args": [
        "--path=/path/to/wordpress",
        "mcp-adapter",
        "serve",
        "--server=mcp-adapter-default-server",
        "--user=seo_agent"
      ]
    }
  }
}
```

Kiểm định & cài plugin:

```bash
agy plugin validate --strict . && agy plugin install .
```

**Cách C — Cursor (`.cursor/mcp.json`):**

```json
{
  "mcpServers": {
    "seo-check": {
      "command": "seo-web",
      "args": ["serve"]
    },
    "wordpress": {
      "url": "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server",
      "headers": {
        "Authorization": "${env:WP_MCP_AUTH_TOKEN}"
      }
    }
  }
}
```

---

## 3. Hàng rào an toàn (Auto-Fix vs Approval Gate) trong Skill `seo-wp-optimize`

| Loại tác vụ SEO trên WordPress | Chế độ mặc định | Lý do & Hành vi của AI Agent |
| :--- | :--- | :--- |
| Sửa SEO Title, Meta Description, Canonical (Yoast / Rank Math) | **Tự động sửa (Auto-Fix)** | Ghi qua ability `seo-fix/update-seo-meta`, phạm vi hẹp, tự purge cache, an toàn. |
| Điền `alt` cho ảnh trong Media Library | **Tự động sửa (Auto-Fix)** | Ghi vào `_wp_attachment_image_alt` qua `seo-fix/update-media-alt`, không làm vỡ layout. |
| Sửa HTML cứng trong `post_content` (link hỏng, anchor text, `<img>` hardcode) | **Xin duyệt trước (Approval Gate)** | Xuất bảng Diff (trước → sau), chờ bạn xác nhận để tránh lệch định dạng Gutenberg. |
| Chỉnh sửa `_elementor_data` / Widget Page Builder | **Xin duyệt trước (Approval Gate)** | JSON Elementor nhạy cảm; AI chỉ đề xuất diff hoặc bước chỉnh trong Elementor UI. |
| Tạo / gộp 301 Redirect, đổi Slug / Permalink | **Xin duyệt trước (Approval Gate)** | Ảnh hưởng trực tiếp traffic & backlink; bắt buộc người dùng duyệt trước khi áp dụng. |
| Tối ưu Theme PHP, WP Rocket, LiteSpeed Cache, Cloudflare | **Chỉ đề xuất hướng dẫn (Read-Only Plan)** | Tuyệt đối không sửa file PHP hay option cache trong DB; trả về checklist cấu hình cụ thể. |

---

## 4. 5 Kịch bản Demo Thực chiến cho WordPress

### Demo 1: Tối ưu trọn gói 1 bài viết Blog / Tin tức (Yoast SEO & Rank Math)

**Tình huống:** Bài viết WordPress bị tiêu đề dài quá 580px trên mobile, thiếu meta description, thiếu `alt` ở 4 ảnh, và thiếu tín hiệu tác giả/ngày cập nhật E-E-A-T.

**Prompt mẫu (Antigravity: `/seo-wp-optimize` · Codex: `$seo-wp-optimize`):**
> Chạy `/seo-wp-optimize` cho bài viết `https://my-wp-site.com/huong-dan-seo-ky-thuat/`.
> 1. Kiểm tra các ability đang mở trên WordPress MCP bằng `mcp-adapter-discover-abilities`.
> 2. Chạy `seo_lighthouse_audit` (`device: "mobile"`, `categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"]`) lưu làm `baselineAuditId`.
> 3. Dùng `seo_inspect_issue` kiểm tra `image-alt`, `heading-hierarchy` và `schema-rich-results`.
> 4. Gọi `seo-fix/resolve-url` lấy `post_id` của bài viết và `attachment_id` của từng ảnh thiếu `alt` (tự bỏ đuôi `-WxH` nếu ảnh là bản thumbnail).
> 5. **Tự động sửa** SEO Title (< 580px), Meta Description (~150 ký tự) bằng `seo-fix/update-seo-meta` và điền `alt` Media Library bằng `seo-fix/update-media-alt`. Nếu có ảnh bị hardcode `alt=""` trong `post_content`, dừng lại liệt kê vào bảng Approval Queue.
> 6. Chờ 5 giây sau khi cache purge, chạy lại `seo_lighthouse_audit` (`noCache: true`) và gọi `seo_compare_audits` xác nhận `verdict === "improved"` và `regressedCount === 0`.
> 7. Xuất `ACTION-PLAN.md` (`format: "action-plan"`) cho các hạng mục còn lại.

**Chuỗi tool AI Agent sẽ tự gọi:**

1. `mcp-adapter-discover-abilities` → Xác nhận có `seo-fix/resolve-url`, `seo-fix/update-seo-meta`, `seo-fix/update-media-alt`.
2. `seo_lighthouse_audit` → Trả về `auditId: "aud_20261211_a1b2c3"`, `meta.siteType: "publisher"`, phát hiện `title-pixel-width` (`642px`), `meta-description`, `image-alt` (`4 items`), `content-eeat-citability` (thiếu author/date).
3. `seo_inspect_issue(auditId, "image-alt")` → Trả về `patternSelector` và URL ảnh `/wp-content/uploads/2026/12/hero-768x432.webp`.
4. `seo-fix/resolve-url` → Tự gỡ `-768x432` và trả về `attachment_id: 412`.
5. `seo-fix/update-seo-meta` + `seo-fix/update-media-alt` → Cập nhật Yoast/Rank Math + Media Library và tự purge cache.
6. `seo_lighthouse_audit` → `seo_compare_audits` → Bảng delta điểm số trước/sau (`seo: 74 -> 98`, `onpage-rich: 62 -> 92`, `regressedCount: 0`).

---

### Demo 2: Kiểm toán & sửa lỗi Schema Rich Results cho trang Sản phẩm WooCommerce

**Tình huống:** Trang sản phẩm WooCommerce không hiện giá/tình trạng còn hàng trên Google SERP hoặc đang dùng nhầm schema đã bị Google ngừng hỗ trợ (`HowTo`, `FAQPage` cho site thương mại).

**Prompt mẫu:**
> Kiểm toán trang sản phẩm WooCommerce `https://my-shop.com/san-pham/ban-phim-co-pro/` với `seo_lighthouse_audit` (`categories: ["seo", "onpage-rich"]`).
> - Gọi `seo_inspect_issue` cho `schema-rich-results` để xem chính xác `jsonPath` vi phạm (`required_for_rich_result`, `invalid_enum`, `deprecated_rich_result`).
> - Xác nhận `meta.siteType === "ecommerce"` và kiểm tra `title-pixel-width`, `social-open-graph` (`og:image` phải trả HTTP 200).
> - Tự động cập nhật SEO Title / Meta Description tối ưu CTR bằng `seo-fix/update-seo-meta` (nếu vượt giới hạn pixel).
> - **Không sửa code theme PHP**; thay vào đó, xuất hướng dẫn cấu hình chính xác trong **WooCommerce → Products** và **Rank Math / Yoast WooCommerce SEO** để khắc phục từng lỗi `jsonPath` (ví dụ: bổ sung `priceCurrency: "VND"`, sửa `availability` thành `https://schema.org/InStock`, gỡ bỏ block `HowTo` đã ngừng hỗ trợ).

**Điểm mạnh của `v1.6.1` trong demo này:**

- Tự nhận diện `meta.siteType: "ecommerce"` từ JSON-LD `Product` / `.woocommerce`.
- Bắt chính xác lỗi `deprecated_rich_result` đối với `HowTo`, `SpecialAnnouncement`, `CourseInfo`, `PracticeProblem`... và nhắc giới hạn `FAQPage` (từ 8/2023) để không lãng phí công sức tối ưu nhầm.

---

### Demo 3: Chẩn đoán Core Web Vitals cho WordPress + Elementor + WP Rocket / LiteSpeed Cache

**Tình huống:** Trang chủ WordPress tải chậm trên mobile (`LCP > 3.5s`) và bị giật khung hình (`CLS > 0.15`) do ảnh Hero bị lazy-load, font/CSS từ nhiều plugin chặn render và banner Elementor không khóa chiều cao.

**Prompt mẫu:**
> Chạy `seo_cwv_trace` cho `https://my-wp-site.com/` (`device: "mobile"`, `networkThrottle: "slow-4g"`, `cpuSlowdown: 4`, bật `includeCrux: true` nếu đã có `CRUX_API_KEY`).
> Phân tích `lcpBreakdown`, `clsCulprits` và `renderBlockingResources`, sau đó lập bảng cấu hình chi tiết cho WordPress (không sửa DB/theme):
> 1. Danh sách class/tên file ảnh LCP cần đưa vào mục **Exclude from Lazy Load** trong WP Rocket / LiteSpeed Cache và cách bật `fetchpriority="high"` (hoặc Preload LCP Image).
> 2. Danh sách CSS/JS plugin nằm trong `renderBlockingResources` nên bật **Delay JS Execution / Defer JS** hoặc gỡ bỏ plugin thừa.
> 3. Kích thước `min-height` / `aspect-ratio` cần khóa trong **Elementor Widget / Section** cho từng phần tử trong `clsCulprits.shiftedNodes`.

**Kết quả nhận được:**

- Chỉ đích danh DOM element gây LCP (`lcpBreakdown.element.selector`, `loadingAttr: "lazy"`, `subpartsMs: { ttfb, loadDelay, loadDuration, renderDelay }`, `bottleneckPhase`).
- Chỉ đích danh plugin gây chậm thông qua URL trong `renderBlockingResources` (ví dụ `/wp-content/plugins/revslider/...`, `/wp-content/plugins/elementor/...`).
- Chỉ rõ tọa độ dịch chuyển pixel (`shiftDeltaPx: { dx, dy }`) của từng block Elementor gây CLS.

---

### Demo 4: Crawl toàn site WordPress (`sitemap_index.xml`) tìm trùng phân trang, 404, Redirect & WPML/Polylang

**Tình huống:** Site WordPress có hàng trăm bài viết, nhiều trang lưu trữ (`/category/.../page/2/`), bài cũ xóa gây 404 hoặc đổi slug nhiều lần tạo redirect chain, và đang chạy đa ngôn ngữ WPML / Polylang.

**Prompt mẫu:**
> Chạy `seo_crawl_audit` cho `https://my-wp-site.com/` (`maxPages: 100`, `concurrency: 5`, `delayMs: 150` để không làm quá tải shared hosting).
> 1. **Trùng lặp Title / Description / H1 (`duplicates`):** Phân tách đâu là trùng ở bài viết lẻ (dùng `seo-fix/resolve-url` + `seo-fix/update-seo-meta` để sửa) và đâu là trùng do phân trang / chuyên mục (đề xuất thêm biến `%%page%%` hoặc `%page%` trong Yoast SEO / Rank Math Titles & Meta).
> 2. **Trang 404 (`brokenPages`) & Redirect Chain/Loop (`redirectIssues`):** Lập bảng ánh xạ bài nguồn trong `linkedFromSample` sang URL đích 200 hợp lệ và đề xuất rule 301 một bước cho plugin Redirection / Rank Math Redirections (đưa vào Approval Queue, chưa tự ghi).
> 3. **Đa ngôn ngữ (`hreflangIssues`):** Chỉ rõ các cặp bài thiếu `self-reference` hoặc thiếu liên kết đối xứng để chỉnh lại trong WPML / Polylang.
> 4. **Orphan Pages:** Chỉ liệt kê khuyến nghị chèn internal link nếu `orphanPages.isPartialWarning === false`.

*(Mẹo chạy nhanh qua CLI cho site WordPress dùng Yoast/Rank Math sitemap):*

```bash
seo-web crawl https://my-wp-site.com/   --sitemap https://my-wp-site.com/sitemap_index.xml   --max-pages 100   --concurrency 4   --delay 150   --fail-on-issues
```

---

### Demo 5: Kiểm tra AI Search (GEO/AEO), `/llms.txt` & Security Headers cho WordPress

**Tình huống:** Chủ site WordPress muốn bài viết được trích dẫn tốt trên ChatGPT Search / Perplexity / AI Overviews, kiểm soát bot AI training mà không ảnh hưởng Googlebot, đồng thời bổ sung Security Headers đạt chuẩn.

**Prompt mẫu:**
> Chạy `seo_lighthouse_audit` (`categories: ["onpage-rich", "ai-geo"]`, `noCache: true`) cho `https://my-wp-site.com/`.
> 1. Kiểm tra `ai-crawler-robots`: liệt kê rõ trạng thái 3 tầng bot AI (**Search**, **User-triggered**, **Training**) và chỉ thị `Content-Signal` (nếu có). Đề xuất file `robots.txt` mẫu chuẩn cho WordPress (giữ nguyên `Allow: /wp-admin/admin-ajax.php`, chặn `/wp-admin/`, mở cho AI Search bot và tùy chọn chặn Training bot).
> 2. Kiểm tra `llms-txt-validity`: nếu đang trả 404 hoặc bị WordPress chuyển về HTML, đề xuất mẫu `/llms.txt` đặt tại webroot (nhấn mạnh đây là chuẩn cộng đồng draft, không thay thế SEO truyền thống).
> 3. Kiểm tra `security-headers`: cung cấp đoạn cấu hình `.htaccess` (Apache/LiteSpeed) và Nginx bổ sung các header còn thiếu (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options` / `CSP frame-ancestors`, `Referrer-Policy`) mà không làm hỏng giao diện WordPress Admin / Elementor Editor.

---

## 5. Bộ lệnh CLI Demo nhanh cho WordPress (Không cần mở AI Client)

Bạn có thể chạy demo trực tiếp trên terminal trước khi kết nối MCP:

```bash
# 1. Kiểm tra môi trường máy
seo-web doctor

# 2. Audit trang chủ & bài viết WordPress (tự động nhận diện siteType, SSR parity, Schema 2026, E-E-A-T, AI-GEO)
seo-web audit https://my-wp-site.com/ --device mobile --categories "seo,ssr-parity,onpage-rich,ai-geo"

# 3. Xem chi tiết lỗi Schema hoặc thiếu Alt từ auditId vừa sinh ra
seo-web inspect <auditId> schema-rich-results
seo-web inspect <auditId> image-alt

# 4. Đo LCP 4 giai đoạn & CLS cho trang Elementor/WooCommerce
seo-web cwv https://my-wp-site.com/ --network slow-4g --cpu 4 --max-lcp 2500

# 5. Crawl toàn bộ sitemap_index.xml (tự hỗ trợ sitemap index của Yoast & Rank Math)
seo-web crawl https://my-wp-site.com/ --max-pages 50 --concurrency 4 --delay 150

# 6. Xuất kế hoạch hành động P0-P3 gửi cho team quản trị WordPress
seo-web export <auditId> --format action-plan -o WP-ACTION-PLAN.md
seo-web export <auditId> --format markdown -o WP-SEO-CHECKLIST.md
```

---

## 6. Xử lý sự cố thường gặp trên WordPress

| Triệu chứng khi chạy Demo | Nguyên nhân phổ biến trên WordPress | Cách xử lý nhanh |
| :--- | :--- | :--- |
| Đã gọi `seo-fix/update-seo-meta` thành công nhưng `seo_compare_audits` vẫn báo `verdict: "unchanged"` | Trang đang bị cache ở tầng **Cloudflare / EasyWP / LiteSpeed / WP Rocket / Varnish** hoặc dính TTL cache 60s. | Xóa cache ở tầng CDN/Hosting, chờ 5–10 giây rồi chạy lại `seo_lighthouse_audit` với `noCache: true` (`--no-cache`). |
| `seo_lighthouse_audit` trả `score: null` kèm lỗi 403 / timeout trong `runtimeErrors` | **Wordfence, iThemes Security, Cloudflare Bot Fight Mode** chặn headless Chromium hoặc User-Agent `SeoCheckMcpBot`. | Whitelist IP máy chạy audit / CI trên WAF; không sửa code hay DB WordPress cho các lỗi có `score: null`. |
| Đã cập nhật `alt` trong Media Library nhưng `image-alt` vẫn báo lỗi ở 1 số ảnh | Các bài viết cũ hoặc widget **Elementor / Classic Editor** lưu cứng thẻ `<img alt="">` trong `post_content` / `_elementor_data`. | Dùng `seo_inspect_issue` lấy đúng `patternSelector`, duyệt diff để cập nhật thẻ `<img>` trong bài viết hoặc widget Elementor tương ứng. |
| `seo-fix/resolve-url` trả `not_found` cho ảnh | Ảnh ngoài DOM là phiên bản đã resize (`-768x432.webp`, `-scaled.jpg`) hoặc đặt trên subdomain CDN khác. | `seo-check-abilities.php` đã tự gỡ `-WxH`; nếu ảnh nằm trên CDN ngoài (`cdn.my-wp-site.com`), đổi domain URL ảnh về domain gốc trước khi gọi `resolve-url`. |
| `seo_crawl_audit` chạy chậm hoặc báo lỗi 429 / 503 | Shared hosting WordPress giới hạn số kết nối PHP đồng thời. | Giảm `--concurrency` xuống `2`–`3` và tăng `--delay` lên `200`–`300` ms. |
| Lỗi quyền `rest_forbidden` khi gọi WordPress MCP | Tài khoản `seo_agent` chưa đủ quyền `edit_posts` / `edit_others_posts` hoặc chưa cấu hình đúng `Authorization` header. | Kiểm tra lại role **Editor** của `seo_agent` và xác nhận server Apache/Nginx không tước bỏ header `Authorization` (`SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1`). |

---

## 7. Nâng cấp mới trên `v1.6.1`: WordPress < 6.9 REST Fallback, Block Inspector & GSC

### A. Chạy không cần `mcp-adapter` (WordPress REST API Fallback — `seo_wp_rest`)

Nếu website WordPress của bạn đang ở bản **< 6.9** hoặc chưa cài được `WordPress/mcp-adapter`, chỉ cần khai báo 2 biến môi trường để dùng ngay tool **`seo_wp_rest`** tích hợp sẵn trong `seo-web-mcp`:

```bash
export WP_SITE_URL="https://my-wp-site.com"
export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx' | base64)"
# (Hoặc dùng cặp WP_USERNAME + WP_APP_PASSWORD)

# Kiểm tra phân giải URL & quét block Gutenberg / Elementor ngay trên CLI:
seo-web wp resolve https://my-wp-site.com/bai-viet-mau/
seo-web wp inspect-blocks 77 --type posts
```

### B. Quét chính xác widget Elementor & block Gutenberg (`inspect-blocks`)

Cả MU-Plugin (`seo-fix/inspect-blocks`) lẫn REST Fallback (`seo_wp_rest(action: "inspect-blocks")`) đều bóc tách `post_content` (Gutenberg/Classic) và JSON `_elementor_data` để trả về chính xác vị trí widget/block (ví dụ `elementor > #sec01 > #wid_img`) đang thiếu `alt`, dùng trùng `<h1>` hoặc nhảy cấp heading.

### C. Kết hợp Google Search Console API để tự sửa lỗi Index & WooCommerce Invalid Items

> Chạy `/seo-gsc-fix` cho `sc-domain:my-wp-site.com` (kèm `gscCsvPath: "./Table.csv"`).
> - Với lỗi `Excluded by 'noindex' tag` hoặc lệch `canonical`: xác nhận bằng `seo_lighthouse_audit` rồi sửa qua `seo-fix/update-seo-meta` (tự tạo Revision & ghi Audit Log).
> - Với lỗi `Not found (404)` đã có trang thay thế: trình bày bảng Approval Gate để tạo 301 Redirect qua `seo-fix/upsert-redirect` (Redirection / Rank Math).
> - Với lỗi `Items are invalid` trên sản phẩm WooCommerce: ánh xạ sang `schema-rich-results` và xuất checklist sửa trong `ACTION-PLAN.md` (`--gsc-report`).
> - Kiểm tra lại lịch sử sửa đổi để rollback bất kỳ lúc nào qua `seo-fix/get-audit-log`.
