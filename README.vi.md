<div align="center">
  <img src="assets/banner.svg" alt="SEO Web MCP Banner" width="100%" />

  # 🔍 SEO Web MCP
  Công cụ kiểm toán và tối ưu SEO tự động cho AI Agent, CI/CD, WordPress và GSC.

  [![npm version](https://img.shields.io/npm/v/seo-web-mcp)](https://www.npmjs.com/package/seo-web-mcp)
  ![License](https://img.shields.io/badge/license-MIT-green)

  [English](./README.md) | **Tiếng Việt**
</div>

---

MCP Server, CLI và Multi-Agent Plugin kết hợp Lighthouse 13 với SEO Pro Engine (`ssr-parity`, `onpage-rich`, `media-optimization`, `ai-geo`), đo Core Web Vitals qua CDP, crawl `sitemap.xml`, quản lý baseline theo Git branch, tích hợp WordPress MCP/REST, Google Search Console (GSC), theo dõi thứ hạng từ khóa và viết bài chuẩn SEO đa ngôn ngữ.

Hỗ trợ `npm` và `pnpm`, đóng gói cho Google Antigravity, OpenAI Codex, Claude Code, Gemini CLI, Cursor và GitHub Actions CI/CD.

---

## Tính năng chính

- Thực thi song song & tối ưu cache: Chạy Lighthouse và HTTP prefetch song song với cache TTL+LRU, cache LHR trong RAM, tự tắt Chromium khi rảnh (`SEO_CHECK_BROWSER_IDLE_MS`) và giới hạn stream HTML 512KB.
- SEO Pro Engine & `report.html` 6 category:
  - `ssr-parity`: Đối chiếu `<title>`, meta description, canonical, JSON-LD, `<h1>`, internal link và nội dung giữa Raw HTML và Rendered DOM.
  - `onpage-rich`: Đo pixel width, heading hierarchy, Open Graph, Schema.org Rich Results (kèm kiểm tra HTTP 200 ảnh JSON-LD và cảnh báo schema cũ), `media-optimization`, E-E-A-T và `security-headers`.
  - `ai-geo`: Kiểm tra `/llms.txt`, chính sách bot AI 3 tầng (Search, User-triggered, Training), `Content-Signal`, thẻ ngữ nghĩa và `WebMCP`.
- Core Web Vitals & Lab INP: Phân rã 4 pha LCP, CLS session window, đo Lab INP (`--inp`), tài nguyên chặn render và CrUX p75.
- WordPress MCP & REST fallback: MU-Plugin (`wordpress-plugin/seo-mcp-abilities.php`) với 6 abilities, post revision, audit log, 301 redirect và hỗ trợ Yoast/Rank Math/AIOSEO/SEOPress, kèm `seo_wp_rest` cho WP < 6.9 và Gutenberg/Elementor.
- Google Search Console (GSC) API: Service Account RS256 JWT + OAuth 2.0 (`gsc login`), giới hạn quota ngày (2.000/ngày, 600/phút) kèm cache đĩa, import `Table.csv`, phát hiện tụt traffic 28 ngày, cannibalization và hướng dẫn sửa lỗi index/schema.
- Theo dõi thứ hạng từ khóa: Hỗ trợ GSC Search Analytics hoặc Live SERP API (Serper.dev, SerpApi, DataForSEO) với cache 24h, `--dry-run`, lịch sử JSONL, nhóm Striking Distance (4–20), AI Overview và Share of Voice.
- Viết bài chuẩn SEO đa ngôn ngữ: `seo_content_brief` phân tích đối thủ SERP và `hreflang`, `seo_content_score` chấm điểm SEO/E-E-A-T/AI-GEO/JSON-LD, và `seo_wp_rest` đẩy bản nháp lên WordPress.

---

## MCP Tools & Agent Skills

| Tool | Chức năng chính | Chế độ |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `a11y`, `best-practices`) + `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Đào sâu `auditId` theo `dom`, `ssr-diff` và `schema`. | Core (`--slim`) |
| `seo_compare_audits` | Tính delta điểm và phân loại `fixed`, `regressed`, `changed`, `unchanged`. | Đầy đủ |
| `seo_cwv_trace` | Đo TTFB, FCP, 4 pha LCP, CLS culprits, Lab INP, render-blocking và CrUX p75. | Đầy đủ |
| `seo_crawl_audit` | Crawl `sitemap.xml` (tĩnh hoặc `--render-js`): trùng lặp, orphan pages, redirect chain/loop, 4xx/5xx, `hreflang`. | Đầy đủ |
| `seo_export_report` | Xuất `auditId` sang SARIF 2.1.0, Markdown checklist, P0–P3 `ACTION-PLAN.md` hoặc HTML. | Đầy đủ |
| `seo_unified_report_export` | Xuất [báo cáo tổng hợp](docs/unified-reports.md) sang HTML, PDF, CSV hoặc JSON. | Đầy đủ |
| `seo_baseline` | Lưu, liệt kê và so sánh baseline theo Git branch tại `.seo-check/baselines/`. | Đầy đủ |
| `seo_wp_rest` | WordPress REST fallback: `resolve-url`, `update-seo-meta`, `update-media-alt`, `inspect-blocks`. | Đầy đủ |
| `seo_gsc_inspect_urls` | Kiểm tra hàng loạt GSC URL Inspection API có chặn quota ngày và cache đĩa. | Đầy đủ |
| `seo_gsc_audit_issues` | Gom nhóm lỗi index và schema, phát hiện tụt traffic 28 ngày và cannibalization. | Đầy đủ |
| `seo_gsc_sitemaps` | Liệt kê, kiểm tra chênh lệch `submitted` vs `indexed` và gửi lại sitemap lên GSC. | Đầy đủ |
| `seo_rank_check` | Kiểm tra thứ hạng từ khóa qua Live SERP hoặc GSC, lưu JSONL và cache 24h. | Đầy đủ |
| `seo_rank_report` | Tổng hợp xu hướng thứ hạng, Striking Distance (4–20), AI Overview và Share of Voice. | Đầy đủ |
| `seo_content_brief` | Nghiên cứu đối thủ SERP, nhận diện `hreflang`, PAA, GSC và internal links. | Đầy đủ |
| `seo_content_trends` | Tìm xu hướng tin tức và truy vấn tăng trưởng theo chuyên mục. | Đầy đủ |
| `seo_content_score` | Chấm điểm bài viết Markdown/HTML (0–100) theo chuẩn SEO, E-E-A-T, AI/GEO & JSON-LD. | Đầy đủ |
| `seo_doctor` | Kiểm tra môi trường read-only (Node.js, Chromium, cache, CrUX, GSC, SERP keys). | Đầy đủ |

Skills (6): `seo-audit` (chỉ đọc), `seo-optimize` (sửa source code), `seo-wp-optimize` (sửa WordPress an toàn), `seo-gsc-fix` (xử lý lỗi GSC), `seo-rank` (theo dõi thứ hạng), `seo-write` (viết bài SEO + đẩy draft WordPress).

Agents (2): `seo-auditor` (kiểm toán kỹ thuật & CWV), `seo-strategist` (chống cannibalization, topic cluster & SEO đa ngôn ngữ).

---

## Luồng xử lý

```mermaid
flowchart TD
    U["URL / Domain (ecocoir.vn · localhost:3000)"] --> P0

    subgraph P0["Pha 0 · Tự động chẩn đoán (Read-Only)"]
        direction LR
        LH["Lighthouse 13 + SEO Pro"] ~~~ CWV["CWV + Lab INP"] ~~~ CR["Sitemap + hreflang"] ~~~ GSC["GSC API / CSV"]
    end

    P0 --> G{"Pha 1 · Grill-to-Decide<br/>+ Cannibalization Guard"}

    G -->|Next.js / Laravel| OPT["seo-optimize"]
    G -->|WordPress| WP["seo-wp-optimize"]
    G -->|GSC & Schema| GFIX["seo-gsc-fix"]

    OPT & WP & GFIX --> V["Pha 2 · Verify (noCache) & Xuất báo cáo<br/>ACTION-PLAN.md · SARIF · report.html"]
```

---

## Cài đặt

### Cài từ npm ([`seo-web-mcp`](https://www.npmjs.com/package/seo-web-mcp))

```bash
# Cài toàn cục (kích hoạt seo-web, seo-check, seo-web-mcp)
npm install -g seo-web-mcp
# hoặc
pnpm add -g seo-web-mcp

# Chạy trực tiếp không cần cài
npx -y seo-web-mcp doctor
npx -y seo-web-mcp audit https://example.com

# Build & link từ mã nguồn local
pnpm install && pnpm typecheck && pnpm test && pnpm build && pnpm cli:link

# Kiểm tra CLI & môi trường
seo-web --version && seo-web doctor
```

### Cài đặt Plugin Multi-Agent & MCP

```bash
# Google Antigravity
seo-web setup antigravity --scope user
# hoặc từ repo local:
agy plugin validate --strict . && agy plugin install .

# OpenAI Codex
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

### Cách dùng Skill

Chỉ cần nhập tên skill kèm domain hoặc URL (ví dụ `ecocoir.vn` hoặc `localhost:3000`). Agent sẽ tự chuẩn hóa URL, chạy chẩn đoán trước và chỉ hỏi gọn theo lựa chọn `[A]/[B]/[C]` khi thiếu thông tin hoặc cần duyệt thao tác rủi ro cao:

```text
/seo-audit ecocoir.vn
/seo-optimize ecocoir.vn
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "thảm xơ dừa"
```

### Ví dụ CLI

```bash
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web inspect <auditId> schema-rich-results
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500
seo-web crawl https://example.com --max-pages 50 --concurrency 5 --fail-on-issues
seo-web baseline save <auditId> --branch main
seo-web baseline diff <newAuditId> --branch main --fail-on-regression
seo-web wp inspect-blocks 77 --type posts
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web rank check ecocoir.vn --keywords "thảm xơ dừa,lưới xơ dừa" --dry-run
seo-web rank diff ecocoir.vn --days 28
seo-web content trends "xơ dừa" --url https://ecocoir.vn --country vn --lang vi --category tin-tuc
seo-web content brief "thảm xơ dừa" --url https://ecocoir.vn --languages "vi:vn,en:us,ko:kr" --type news --angle "Xuất khẩu B2B 2026"
seo-web content score ./draft.md --keyword "thảm xơ dừa" --title "Thảm xơ dừa chuẩn SEO" --lang vi
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> --rank-report <rankReport.json> -o ACTION-PLAN.md
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
```

## Tài liệu

- Mục lục Song ngữ: [`docs/README.md`](./docs/README.md) · Tiếng Việt: [`docs/vi/README.md`](./docs/vi/README.md) · English: [`docs/en/README.md`](./docs/en/README.md)
- CLI, Cài đặt & Prompt mẫu: [`docs/vi/USAGE_AND_PROMPTS.md`](./docs/vi/USAGE_AND_PROMPTS.md)
- Theo dõi Thứ hạng & Viết bài SEO: [`docs/vi/RANK_AND_WRITE_DEMO.md`](./docs/vi/RANK_AND_WRITE_DEMO.md)
- Demo Next.js: [`docs/vi/NEXTJS_DEMO.md`](./docs/vi/NEXTJS_DEMO.md)
- Demo Laravel: [`docs/vi/LARAVEL_DEMO.md`](./docs/vi/LARAVEL_DEMO.md)
- Demo WordPress: [`docs/vi/WORDPRESS_DEMO.md`](./docs/vi/WORDPRESS_DEMO.md)
- Demo Google Search Console (GSC): [`docs/vi/GSC_DEMO.md`](./docs/vi/GSC_DEMO.md)

## Giấy phép

MIT License.
