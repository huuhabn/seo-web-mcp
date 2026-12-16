# Hướng dẫn sử dụng & Prompt mẫu

[English](../en/USAGE_AND_PROMPTS.md) | **Tiếng Việt** | [Mục lục Docs](../README.md)

Hướng dẫn cài đặt, tham chiếu CLI, kết nối MCP và bộ prompt mẫu cho Google Antigravity, OpenAI Codex, Cursor, Claude Code, WordPress MCP và Google Search Console API.

---

## Tài liệu theo Nền tảng

| Nền tảng | Tài liệu | Nội dung chính |
| :--- | :--- | :--- |
| Next.js (App Router / TS) | [`NEXTJS_DEMO.md`](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR parity, `next/image`, Lab INP, `app/sitemap.ts`, Git baseline, security headers. |
| Laravel 11+ (Blade / Inertia) | [`LARAVEL_DEMO.md`](./LARAVEL_DEMO.md) | Blade components, Inertia/Livewire SSR, `@push('schema')`, N+1 TTFB + Lab INP, sitemap, multi-tenant SaaS. |
| WordPress (MCP + REST) | [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, MU-Plugin `seo-mcp-abilities.php`, WP REST fallback (`seo_wp_rest`), Gutenberg/Elementor. |
| Google Search Console | [`GSC_DEMO.md`](./GSC_DEMO.md) | Service Account & OAuth (`gsc login`), Quota Guard, xử lý lỗi index/schema, `Table.csv`, tụt traffic 28d, cannibalization. |
| Thứ hạng & Viết bài SEO | [`RANK_AND_WRITE_DEMO.md`](./RANK_AND_WRITE_DEMO.md) | Rank tracking 2 tầng, Striking Distance, brief/chấm điểm bài đa ngôn ngữ, đẩy draft WordPress. |

---

## 1. Cài đặt & Kiểm tra môi trường

Yêu cầu Node.js >= 22.19.0.

```bash
# Build & link từ mã nguồn local
pnpm install && pnpm build && pnpm cli:link

# Hoặc cài toàn cục từ npm
pnpm add -g seo-web-mcp   # hoặc: npm install -g seo-web-mcp

# Kiểm tra CLI & môi trường
seo-web --version && seo-web doctor
```

`seo-web doctor` kiểm tra 5 mục: `node_runtime` (`>=22.19`), `chromium_binary`, `data_directory`, `crux_api_key` (tùy chọn) và `gsc_api` (tùy chọn).

---

## 2. Kết nối AI Agent

### Google Antigravity

```bash
agy plugin validate --strict .
agy plugin install .
```

Gõ `/mcp` để xác nhận `seo-check` đã kết nối, sau đó gọi `/seo-audit`, `/seo-optimize`, `/seo-wp-optimize`, `/seo-gsc-fix`, `/seo-rank` hoặc `/seo-write`.

### OpenAI Codex

```bash
seo-web setup codex --scope user --pm pnpm
# (hoặc --pm npm)
```

Gọi `$seo-audit`, `$seo-optimize`, `$seo-wp-optimize`, `$seo-gsc-fix`, `$seo-rank` hoặc `$seo-write`.

### Cursor

Thêm vào `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "seo-check": {
      "command": "seo-web",
      "args": ["serve"]
    }
  }
}
```

Thêm `"--slim"` vào `args` nếu chỉ muốn dùng 2 tool cốt lõi (`seo_lighthouse_audit` và `seo_inspect_issue`).

### Biến môi trường WordPress & GSC (tùy chọn)

- WordPress 6.9+ (`mcp-adapter`): Cài `WordPress/mcp-adapter`, copy `wordpress-plugin/seo-mcp-abilities.php` vào `wp-content/mu-plugins/` và đặt `WP_MCP_AUTH_TOKEN="Basic <base64>"` (xem [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md)).
- WordPress < 6.9 (không cần plugin): Đặt `WP_SITE_URL` + `WP_MCP_AUTH_TOKEN` (hoặc `WP_USERNAME` + `WP_APP_PASSWORD`) để dùng `seo_wp_rest`.
- Google Search Console API: Đặt `GSC_SITE_URL` + `GOOGLE_APPLICATION_CREDENTIALS` (hoặc chạy `seo-web gsc login`, xem [`GSC_DEMO.md`](./GSC_DEMO.md)).

---

## 3. MCP Tools & Agent Skills

### Bảng MCP Tools

| Tool | Chức năng chính | Chế độ |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `media-optimization`, `a11y`, `best-practices`) + `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Đào sâu `auditId` theo `dom`, `ssr-diff` và `schema`. | Core (`--slim`) |
| `seo_compare_audits` | So sánh delta điểm và phân loại `fixed`, `regressed`, `changed`, `unchanged`. | Đầy đủ |
| `seo_cwv_trace` | Đo TTFB, FCP, 4 pha LCP, CLS culprits, Lab INP (`measureInp: true`), render-blocking và CrUX p75. | Đầy đủ |
| `seo_crawl_audit` | Crawl `sitemap.xml` (tĩnh hoặc `renderJs: true`): trùng lặp, orphan pages, redirect chain/loop, 4xx/5xx, `hreflang`. | Đầy đủ |
| `seo_export_report` | Xuất `auditId` sang SARIF 2.1.0, Markdown checklist, P0–P3 `ACTION-PLAN.md` hoặc HTML. | Đầy đủ |
| `seo_unified_report_export` | Xuất [báo cáo tổng hợp](../unified-reports.md) sang HTML, PDF, CSV hoặc JSON. | Đầy đủ |
| `seo_baseline` | Lưu, liệt kê và so sánh baseline theo Git branch tại `.seo-check/baselines/`. | Đầy đủ |
| `seo_wp_rest` | WordPress REST fallback: `resolve-url`, `update-seo-meta`, `update-media-alt`, `inspect-blocks`. | Đầy đủ |
| `seo_gsc_inspect_urls` | Gọi hàng loạt GSC URL Inspection API (Quota Guard 2.000/ngày + cache đĩa). | Đầy đủ |
| `seo_gsc_audit_issues` | Gom nhóm lỗi index và schema, phát hiện tụt traffic 28d và cannibalization. | Đầy đủ |
| `seo_gsc_sitemaps` | Liệt kê, kiểm tra chênh lệch `submitted` vs `indexed` và gửi lại sitemap. | Đầy đủ |
| `seo_rank_check` | Kiểm tra thứ hạng từ khóa qua Live SERP hoặc GSC, lưu JSONL và cache 24h. | Đầy đủ |
| `seo_rank_report` | Tổng hợp xu hướng thứ hạng, Striking Distance (4–20), AI Overview và Share of Voice. | Đầy đủ |
| `seo_content_brief` | Nghiên cứu đối thủ SERP, nhận diện `hreflang`, PAA, GSC và internal links. | Đầy đủ |
| `seo_content_trends` | Tìm xu hướng tin tức và truy vấn tăng trưởng theo chuyên mục. | Đầy đủ |
| `seo_content_score` | Chấm điểm bài viết Markdown/HTML (0–100) theo chuẩn SEO, E-E-A-T, AI/GEO & JSON-LD. | Đầy đủ |
| `seo_doctor` | Kiểm tra môi trường read-only (Node.js, Chromium, cache, CrUX, GSC, SERP keys). | Đầy đủ |

### Agent Skills

| Tình huống | Antigravity | Codex | Hành vi |
| :--- | :--- | :--- | :--- |
| Kiểm tra chỉ đọc & lập báo cáo | `/seo-audit` | `$seo-audit` | Audit → Inspect → CWV → Crawl → Export `ACTION-PLAN.md`. |
| Tối ưu app Next.js / Laravel trên `localhost` | `/seo-optimize` | `$seo-optimize` | 6 bước: Audit → Sửa template → CWV → Crawl → Compare → Export. |
| Tối ưu site WordPress thực tế | `/seo-wp-optimize` | `$seo-wp-optimize` | Tự sửa SEO meta & `alt` Media; hỏi duyệt trước khi sửa `post_content`/Elementor/301; xóa cache & verify. |
| Xử lý lỗi Google Search Console | `/seo-gsc-fix` | `$seo-gsc-fix` | Nạp GSC API/CSV → Ưu tiên theo traffic → Chẩn đoán live → Sửa → Verify `compare` + `sitemaps.submit`. |
| Theo dõi thứ hạng từ khóa | `/seo-rank` | `$seo-rank` | Kiểm tra GSC / Live SERP, Striking Distance, AI Overview, cannibalization & Share of Voice. |
| Viết & đẩy draft bài viết SEO | `/seo-write` | `$seo-write` | Lập SERP brief, viết đa ngôn ngữ, chấm điểm >=85, đẩy `draft` lên WordPress. |

---

## 4. Lệnh CLI thường dùng

```bash
# Kiểm tra môi trường
seo-web doctor

# Audit (hỗ trợ cả domain trần như ecocoir.vn)
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web audit https://example.com --no-cache

# Đào sâu lỗi đã cache
seo-web inspect <auditId> ssr-meta-parity
seo-web inspect <auditId> schema-rich-results
seo-web inspect <auditId> media-optimization

# So sánh trước/sau
seo-web compare <baselineAuditId> <targetAuditId> --fail-on-regression

# Quản lý Baseline theo Git branch
seo-web baseline save <auditId> --branch main
seo-web baseline diff <newAuditId> --branch main --fail-on-regression
seo-web baseline list

# Đo Core Web Vitals
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500

# Crawl sitemap.xml
seo-web crawl https://example.com --max-pages 50 --concurrency 5 --fail-on-issues
seo-web crawl http://localhost:3000 --render-js --max-pages 20

# WordPress REST fallback
seo-web wp resolve https://my-wp-site.com/bai-viet-mau/
seo-web wp inspect-blocks 77 --type posts

# Google Search Console API
seo-web gsc login
seo-web gsc inspect https://example.com/p1 https://example.com/p2
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web gsc sitemaps --action list
seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml

# Xuất báo cáo
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
seo-web export <auditId> --format markdown -o seo-checklist.md
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
```

---

## 5. Cách dùng Skill & Bộ Prompt Mẫu

### Chỉ cần nhập URL

Gõ 1 dòng kèm domain hoặc URL:

```text
/seo-audit ecocoir.vn
/seo-optimize localhost:3000
/seo-wp-optimize ecocoir.vn
/seo-gsc-fix ecocoir.vn
/seo-rank ecocoir.vn
/seo-write ecocoir.vn "thảm xơ dừa"
```

Cơ chế Grilling: Agent chạy chẩn đoán trước, chỉ hỏi tối đa 1–3 câu `[A]/[B]/[C]` khi thiếu credentials hoặc cần duyệt thao tác rủi ro cao.

### Bộ Prompt Mẫu nâng cao

1. Kiểm toán chỉ đọc & xuất `ACTION-PLAN.md`:
   > Dùng `seo_lighthouse_audit` kiểm tra `http://localhost:3000` (mobile, `categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"]`) và `seo_cwv_trace` (`measureInp: true`). Không sửa code. Xuất `ACTION-PLAN.md` (`format: "action-plan"`), tách riêng lỗi runtime (`score: null`).
2. Chốt SEO Baseline cho nhánh `main` & kiểm tra PR:
   > Chạy `seo_lighthouse_audit` cho `http://localhost:3000` rồi gọi `seo_baseline(action: "diff", auditId: <newAuditId>, branch: "main")`. Nếu `regressedCount > 0`, liệt kê từng lỗi mới và đề xuất bản vá tối thiểu.
3. Sửa SSR Parity + Schema + Media Optimization:
   > Audit `http://localhost:3000/products/widget-x` (`ssr-parity`, `onpage-rich`). Dùng `seo_inspect_issue` chuyển metadata/JSON-LD về SSR, sửa lỗi schema `jsonPath`, và xử lý `media-optimization` (gỡ `loading="lazy"` đầu trang, thêm kích thước, nén ảnh >200KB sang WebP/AVIF). Verify `regressedCount === 0` bằng `seo_compare_audits`.
4. Tối ưu Core Web Vitals (LCP, CLS & Lab INP):
   > Chạy `seo_cwv_trace` cho `http://localhost:3000` (`mobile`, `slow-4g`, `cpuSlowdown: 4`, `measureInp: true`). Khắc phục `lcpBreakdown`, `inpBreakdown.worstInteraction`, `clsCulprits` và `renderBlockingResources`, rồi chạy lại để đối chiếu.
5. Tối ưu WordPress an toàn:
   > Chạy `/seo-wp-optimize https://my-wp-site.com/bai-viet-mau/`. Tự sửa SEO Title/Meta/Canonical và `alt` Media Library, chạy `inspect-blocks`, hỏi xác nhận bằng bảng diff trước khi sửa `post_content`/`_elementor_data`/301 Redirect, xóa cache và verify bằng `seo_compare_audits`.
6. Xử lý lỗi Google Search Console:
   > Chạy `/seo-gsc-fix sc-domain:example.com` (dùng `./Table.csv` nếu có). Ưu tiên `notIndexedGroups` và `invalidItemGroups` theo impressions, xác minh live, sửa code/WP, verify bằng `seo_compare_audits`, gửi lại sitemap nếu cần và xuất `ACTION-PLAN.md` kèm `--gsc-report`.

---

## 6. Publish lên npm

```bash
pnpm publish:check
npm login
pnpm publish:npm
# hoặc: node scripts/publish-npm.mjs --otp 123456

# Tăng version tự động, đồng bộ manifest và publish
pnpm release:patch
pnpm release:minor
pnpm release:major
```

Để publish tự động qua GitHub Actions, thêm `NPM_TOKEN` vào Repository Settings → Secrets and variables → Actions và đẩy tag khớp version (`git tag v1.7.1 && git push origin v1.7.1`).
