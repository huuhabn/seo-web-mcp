<div align="center">
  <img src="assets/banner.svg" alt="SEO Web MCP Banner" width="100%" />

  # 🔍 SEO Web MCP
  **Giải pháp kiểm toán và tối ưu hóa công cụ tìm kiếm tự động, nhẹ và chuẩn xác cho AI Agent, CI/CD, WordPress & GSC.**

  [![npm version](https://img.shields.io/npm/v/seo-web-mcp)](https://www.npmjs.com/package/seo-web-mcp)
  ![Version](https://img.shields.io/badge/version-1.6.2-blue)
  ![License](https://img.shields.io/badge/license-MIT-green)

  [English](./README.md) | **Tiếng Việt**
</div>

---

**MCP Server, CLI và Multi-Agent Plugin hiệu suất cao** kết hợp **Lighthouse 13** với lõi **SEO Pro Engine** (`ssr-parity`, `onpage-rich`, `media-optimization`, `ai-geo`), đo Core Web Vitals qua CDP Trace (LCP, CLS & Lab INP), crawl `sitemap.xml` (HTML tĩnh + `--render-js` cho SPA), quản lý Baseline theo Git branch, **WordPress MCP + REST API fallback**, **tích hợp Google Search Console (GSC) API** và xuất báo cáo **SARIF 2.1.0 / Markdown / P0–P3 Action-Plan / HTML**.

Hỗ trợ song song **`npm` và `pnpm`**, đóng gói vượt chuẩn `agy plugin validate --strict` cho **Google Antigravity**, **OpenAI Codex**, **Claude Code**, **Gemini CLI**, **Cursor** và **GitHub Actions CI/CD**.

---

## Điểm nổi bật trên `v1.6.1` (Hoàn thiện P0 + P1 + P2 + P2.5)

- **Tối ưu hiệu suất sâu:** Chạy song song Lighthouse + Prefetch HTTP (giảm 25–45% độ trễ), cache TTL+LRU kèm gộp request đồng thời, cache LHR trong RAM (`<1ms` cho `inspect`/`compare`/`export`), tự tắt Chromium lúc rảnh (`SEO_CHECK_BROWSER_IDLE_MS`), giới hạn stream HTML 512KB và phát hiện ổn định layout thông minh.
- **SEO Pro Engine & `report.html` đủ 6 category:**
  - `ssr-parity` (`ssr-diff`): Đối chiếu `<title>`, meta description, canonical, JSON-LD, `<h1>`, link nội bộ và nội dung giữa Raw HTML và Rendered DOM.
  - `onpage-rich` (`schema` & `dom`): Đo pixel width bằng Canvas 2D, heading hierarchy, Open Graph + check `og:image`, **Schema.org Rich Results 2026** (`Product`, `Article`, `LocalBusiness`, `SoftwareApplication`, `Event`, `VideoObject`, `JobPosting`, `Review`, `AggregateRating`, `BreadcrumbList`, xác thực HTTP 200 cho URL ảnh JSON-LD, cảnh báo loại đã ngừng hỗ trợ 2023–2026), **`media-optimization`** (thiếu `width`/`height`, ảnh đầu trang `loading="lazy"`, ảnh >200KB chưa chuyển WebP/AVIF), **E-E-A-T & citability** theo `meta.siteType`, và **`security-headers`**.
  - `ai-geo`: Kiểm tra `/llms.txt`, tách 3 tầng bot AI (**Search**, **User-triggered**, **Training**) + `Content-Signal`, thẻ ngữ nghĩa và `WebMCP`.
- **Core Web Vitals + Lab INP:** Phân rã 4 pha LCP, CLS Session Window + node dịch chuyển, đo **Lab INP** (`--inp` phân rã 3 pha), tài nguyên chặn render và CrUX p75.
- **WordPress MCP + REST API Fallback:** MU-Plugin nâng cấp (`wordpress-plugin/seo-check-abilities.php`: 6 abilities, siết quyền `edit_posts`, Post Revision, Audit Log, 301 Redirect, hỗ trợ Yoast/Rank Math/AIOSEO/SEOPress) cùng module **WordPress REST API fallback** (`seo_wp_rest`) cho site WP < 6.9 và inspector cho Gutenberg/Elementor.
- **Google Search Console (GSC) API:** Xác thực Service Account RS256 không phụ thuộc ngoài + OAuth 2.0 (`gsc login`), chặn quota 2.000 lượt/ngày + cache đĩa theo ngày, import `Table.csv` từ GSC Web UI, phát hiện tụt traffic 28d & keyword cannibalization, và bản đồ tự sửa lỗi *"Pages aren't indexed"* & *"Items are invalid"*.

---

## Bộ 12 MCP Tools & 4 Agent Skills

| Tool | Chức năng chính | Chế độ |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `a11y`, `best-practices`) + render đủ 6 category vào `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Đào sâu `auditId` theo 3 định dạng: `dom` (`patternSelector`), `ssr-diff` và `schema` (`jsonPath`). | Core (`--slim`) |
| `seo_compare_audits` | Tính delta điểm và phân loại `fixed`, `regressed`, `changed`, `unchanged`. | Đầy đủ |
| `seo_cwv_trace` | Đo TTFB, FCP, 4 pha LCP, CLS culprits, **Lab INP** (`measureInp: true`), render-blocking và CrUX p75. | Đầy đủ |
| `seo_crawl_audit` | Crawl `sitemap.xml` (HTML tĩnh hoặc `--render-js` cho SPA): trùng Title/Desc/H1, orphan pages, redirect chain/loop, 4xx/5xx và `hreflang`. | Đầy đủ |
| `seo_export_report` | Xuất `auditId` sang **SARIF 2.1.0**, **Markdown checklist**, **P0–P3 `ACTION-PLAN.md`** (nhúng được bảng GSC Fix Matrix) hoặc **HTML**. | Đầy đủ |
| `seo_baseline` | Lưu (`save`), liệt kê (`list`) và so sánh (`diff`) baseline theo **Git branch** tại `.seo-check/baselines/`. | Đầy đủ |
| `seo_wp_rest` | WordPress REST API fallback (WP < 6.9): `resolve-url`, `update-seo-meta`, `update-media-alt`, `inspect-blocks` (Gutenberg/Elementor). | Đầy đủ |
| `seo_gsc_inspect_urls` | Kiểm tra hàng loạt GSC URL Inspection API có chặn quota ngày và cache đĩa. | Đầy đủ |
| `seo_gsc_audit_issues` | Nạp URL (CSV / Analytics / Sitemaps), gom nhóm *"Pages aren't indexed"* & *"Items are invalid"*, bắt tụt traffic 28d & cannibalization. | Đầy đủ |
| `seo_gsc_sitemaps` | Liệt kê, kiểm tra chênh lệch `submitted` vs `indexed` và gửi lại sitemap lên GSC. | Đầy đủ |
| `seo_doctor` | Preflight read-only kiểm tra Node.js, Chromium, thư mục cache, CrUX và GSC API. | Đầy đủ |

**4 Skills đi kèm:** `seo-audit` (chỉ đọc), `seo-optimize` (6 bước sửa source code), `seo-wp-optimize` (WordPress MCP / REST an toàn), `seo-gsc-fix` (xử lý lỗi Google Search Console).
**2 Agents chuyên biệt:** `seo-auditor` (kiểm toán kỹ thuật & CWV), `seo-strategist` (chống cannibalization, phân quyền topic cluster & SEO đa ngôn ngữ).

---

## Kiến trúc & Luồng xử lý (Workflow)

```mermaid
flowchart LR
    U["URL / Domain<br/>ecocoir.vn · localhost:3000"] --> P0["Pha 0: Tự động chẩn đoán"]

    subgraph P0["Pha 0: Thu thập bằng chứng (Read-Only)"]
        LH["Lighthouse 13 + SEO Pro<br/>seo · ssr-parity · onpage-rich · ai-geo"]
        CWV["CWV CDP Trace<br/>4-pha LCP · CLS · Lab INP"]
        CR["Sitemap Crawler<br/>trùng lặp · hreflang · html_lang_mismatch"]
        GSC["GSC API / Table.csv<br/>chưa index · lỗi schema · cannibalization"]
    end

    P0 --> G["Pha 1: Grill-to-Decide Gate<br/>Bảng tóm tắt 1 màn hình + Chọn A/B/C<br/>+ Cannibalization Guard"]

    G -->|Next.js / Laravel| OPT["seo-optimize<br/>Sửa SSR · Schema · CWV"]
    G -->|WordPress| WP["seo-wp-optimize<br/>MCP seo-fix/* · REST Fallback"]
    G -->|Lỗi GSC| GFIX["seo-gsc-fix<br/>Sửa Canonical · Rich Results"]

    OPT --> V["Pha 3: Verify & Xuất báo cáo"]
    WP --> V
    GFIX --> V

    subgraph V["Kiểm tra Regression & Xuất File"]
        CMP["seo_compare_audits<br/>noCache: true · regressedCount == 0"]
        EXP["ACTION-PLAN.md · SARIF 2.1.0<br/>Markdown · report.html"]
    end
```

---

## Cài đặt

### Cài từ npm ([`seo-web-mcp`](https://www.npmjs.com/package/seo-web-mcp))

```bash
# Cách 1: Cài toàn cục từ npm (kích hoạt `seo-web`, `seo-check`, `seo-web-mcp` ở mọi thư mục)
npm install -g seo-web-mcp
# hoặc dùng pnpm:
pnpm add -g seo-web-mcp

# Cách 2: Chạy trực tiếp không cần cài toàn cục (npx / pnpm dlx)
npx -y seo-web-mcp doctor
npx -y seo-web-mcp audit https://example.com

# Cách 3: Build & link lệnh `seo-web` từ mã nguồn local (tương thích nvm & pnpm v10+)
pnpm install && pnpm typecheck && pnpm test && pnpm build && pnpm cli:link
# (hoặc dùng global store của pnpm v10+: pnpm add -g link:.)

# Kiểm tra lệnh executable CLI & môi trường
seo-web --version && seo-web doctor
```

### Cài đặt Plugin Multi-Agent & MCP

```bash
# Google Antigravity (cài plugin + đủ 4 skill)
seo-web setup antigravity --scope user
# hoặc kiểm tra & cài từ repo local:
agy plugin validate --strict . && agy plugin install .

# OpenAI Codex (cài MCP config + đủ 4 skill qua npx / pnpm dlx)
seo-web setup codex --scope user --pm npm
```

Cấu hình MCP dùng chung (`mcp_config.json` / Claude Code / Cursor):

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

### Cách dùng Skill siêu gọn (Chỉ cần nhập URL — Tự động chạy & Grill-to-Decide)

Không cần viết prompt dài: chỉ cần gõ tên skill + địa chỉ web (hỗ trợ cả domain trần như `ecocoir.vn` hoặc `localhost:3000`). Agent sẽ tự chuẩn hóa URL, tự chạy kiểm toán nền, tự nhận diện nền tảng (WordPress / Next.js / Laravel) và chỉ dừng hỏi gọn (**grilling** theo lựa chọn `[A]/[B]/[C]`, mặc định khuyên dùng `[A]`) khi thiếu thông tin, thiếu quyền ghi hoặc cần duyệt sửa rủi ro cao:

```text
/seo-audit ecocoir.vn
/seo-optimize ecocoir.vn
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
```

### Run CLI

```bash
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web inspect <auditId> schema-rich-results
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500
seo-web crawl https://example.com --max-pages 50 --concurrency 5 --fail-on-issues
seo-web baseline save <auditId> --branch main
seo-web baseline diff <newAuditId> --branch main --fail-on-regression
seo-web wp inspect-blocks 77 --type posts
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
```

## Trung tâm Tài liệu & Demo 

- **Mục lục Song ngữ:** [`docs/README.md`](./docs/README.md) · **Tiếng Việt:** [`docs/vi/README.md`](./docs/vi/README.md) · **English:** [`docs/en/README.md`](./docs/en/README.md)
- **Hướng dẫn sử dụng CLI, Multi-Agent & Bộ Prompt mẫu:** [`docs/vi/USAGE_AND_PROMPTS.md`](./docs/vi/USAGE_AND_PROMPTS.md)
- **Demo tối ưu SEO Next.js (App Router / TypeScript):** [`docs/vi/NEXTJS_DEMO.md`](./docs/vi/NEXTJS_DEMO.md)
- **Demo tối ưu SEO Laravel 11+ (Blade / Inertia / Multi-Tenant):** [`docs/vi/LARAVEL_DEMO.md`](./docs/vi/LARAVEL_DEMO.md)
- **Demo tối ưu SEO WordPress (MCP + REST Fallback):** [`docs/vi/WORDPRESS_DEMO.md`](./docs/vi/WORDPRESS_DEMO.md)
- **Demo xử lý lỗi Google Search Console (GSC) API:** [`docs/vi/GSC_DEMO.md`](./docs/vi/GSC_DEMO.md)

## Giấy phép

MIT License.
