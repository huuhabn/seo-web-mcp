# Hướng dẫn sử dụng & Bộ Prompt Mẫu (`seo-web-mcp` v1.6.1)

[English](../en/USAGE_AND_PROMPTS.md) | **Tiếng Việt** | [Mục lục Docs](./README.md)

Tài liệu hướng dẫn cài đặt, chạy thực tế trên CLI / CI/CD, publish lên npm và sử dụng bộ prompt mẫu tối ưu token cho **Google Antigravity**, **OpenAI Codex**, **Cursor**, **Claude Code**, **WordPress MCP** và **Google Search Console API**.

---

## Tài liệu Demo chuyên sâu theo Framework / CMS / Nền tảng

| Nền tảng | Tài liệu chi tiết | Nội dung trọng tâm |
| :--- | :--- | :--- |
| **Next.js (App Router / TS)** | [`NEXTJS_DEMO.md`](./NEXTJS_DEMO.md) | `generateMetadata`, SSR/CSR Parity (`'use client'`), `next/image` + `media-optimization`, Lab INP (`--inp`), `app/sitemap.ts`, Git Baseline PR gate, Security Headers. |
| **Laravel 11+ (Blade / Inertia / SaaS)** | [`LARAVEL_DEMO.md`](./LARAVEL_DEMO.md) | Blade layouts/components, Inertia/Livewire SSR, `@push('schema')` (Schema 2026), N+1 TTFB + Lab INP, `spatie/laravel-sitemap`, `SecurityHeadersMiddleware`, Multi-Tenant SaaS. |
| **WordPress (MCP + REST Fallback)** | [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md) | `WordPress/mcp-adapter`, MU-Plugin `seo-check-abilities.php` (6 abilities + audit log + 301 + AIOSEO/SEOPress), **WP REST API Fallback (`seo_wp_rest`) cho WP < 6.9**, Elementor/Gutenberg inspector. |
| **Google Search Console (GSC) API** | [`GSC_DEMO.md`](./GSC_DEMO.md) | Service Account RS256 / OAuth `gsc login`, Quota Guard (2.000/ngày), xử lý *"Pages aren’t indexed"* & *"Items are invalid"*, import `Table.csv`, traffic drops & cannibalization, `seo-gsc-fix`. |

---

## 1. Cài đặt & Kiểm tra môi trường (Preflight)

Yêu cầu **Node.js >= 22.19.0**.

```bash
# Cách 1: Build & link lệnh executable `seo-web` từ mã nguồn local (tương thích nvm & pnpm v10+)
pnpm install && pnpm build && pnpm cli:link
# (hoặc dùng pnpm v10+: pnpm add -g link:.)

# Cách 2: Cài toàn cục từ npm
# pnpm add -g seo-web-mcp  (hoặc: npm install -g seo-web-mcp)

# Kiểm tra lệnh `seo-web` đã sẵn sàng trên PATH
seo-web --version && seo-web doctor
```

Lệnh `doctor` kiểm tra 5 mục: `node_runtime` (`>=22.19`), `chromium_binary`, `data_directory`, `crux_api_key` (tùy chọn) và `gsc_api` (tùy chọn).

---

## 2. Kết nối với AI Coding Agent

### Google Antigravity

```bash
agy plugin validate --strict .
agy plugin install .
```

Gõ `/mcp` để xác nhận server `seo-check` đã kết nối, sau đó gọi `/seo-audit`, `/seo-optimize`, `/seo-wp-optimize` hoặc `/seo-gsc-fix`.

### OpenAI Codex

```bash
# Tự ghi ~/.codex/config.toml và cài đủ 4 skill vào ~/.agents/skills/
seo-web setup codex --scope user --pm pnpm
# (hoặc --pm npm)
```

Gọi `$seo-audit`, `$seo-optimize`, `$seo-wp-optimize` hoặc `$seo-gsc-fix` trong Codex CLI / Desktop / IDE.

### Cursor

Thêm vào `.cursor/mcp.json`:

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

*(Thêm `"--slim"` vào `args` nếu chỉ muốn đăng ký 2 tool cốt lõi `seo_lighthouse_audit` và `seo_inspect_issue`.)*

### Kết nối song song WordPress MCP & GSC API

- **WordPress 6.9+ (`mcp-adapter`):** Cài `WordPress/mcp-adapter`, copy `wordpress-plugin/seo-check-abilities.php` vào `wp-content/mu-plugins/` và cấu hình `WP_MCP_AUTH_TOKEN="Basic <base64>"` (xem chi tiết trong [`WORDPRESS_DEMO.md`](./WORDPRESS_DEMO.md)).
- **WordPress < 6.9 (không cần `mcp-adapter`):** Đặt `WP_SITE_URL` + `WP_MCP_AUTH_TOKEN` (hoặc `WP_USERNAME` + `WP_APP_PASSWORD`) để dùng trực tiếp tool `seo_wp_rest`.
- **Google Search Console API:** Đặt `GSC_SITE_URL` + `GOOGLE_APPLICATION_CREDENTIALS` (hoặc chạy `seo-web gsc login`, xem [`GSC_DEMO.md`](./GSC_DEMO.md)).

---

## 3. Bảng 12 MCP Tools & 4 Agent Skills

### 12 MCP Tools

| Tool | Chức năng chính | Chế độ |
| :--- | :--- | :--- |
| `seo_lighthouse_audit` | Lighthouse 13 + SEO Pro (`seo`, `ssr-parity`, `onpage-rich`, `ai-geo`, `media-optimization`, `a11y`, `best-practices`) + render đủ 6 category vào `report.html`. | Core (`--slim`) |
| `seo_inspect_issue` | Đào sâu `auditId` theo 3 định dạng: `dom` (`patternSelector` + `semanticClasses`), `ssr-diff` và `schema` (`jsonPath`). | Core (`--slim`) |
| `seo_compare_audits` | So sánh delta điểm và phân loại `fixed`, `regressed`, `changed`, `unchanged`. | Đầy đủ |
| `seo_cwv_trace` | Đo TTFB, FCP, 4 pha LCP + DOM culprit, CLS Session Window + shifted nodes, **Lab INP** (`measureInp: true`), render-blocking và CrUX p75. | Đầy đủ |
| `seo_crawl_audit` | Crawl `sitemap.xml` (HTML tĩnh hoặc **`renderJs: true`** cho SPA) bắt trùng Title/Desc/H1, orphan pages, redirect chain/loop, 4xx/5xx và `hreflang`. | Đầy đủ |
| `seo_export_report` | Xuất `auditId` sang **SARIF 2.1.0**, **Markdown checklist**, **P0–P3 `ACTION-PLAN.md`** (hỗ trợ nhúng `gscReportPath`) hoặc **HTML**. | Đầy đủ |
| `seo_baseline` | Lưu (`save`), liệt kê (`list`) và so sánh (`diff`) baseline theo **Git branch** tại `.seo-check/baselines/`. | Đầy đủ |
| `seo_wp_rest` | WordPress REST API fallback cho WP < 6.9: `resolve-url`, `update-seo-meta` (Yoast/Rank Math/AIOSEO/SEOPress), `update-media-alt`, `inspect-blocks` (Gutenberg/Elementor). | Đầy đủ |
| `seo_gsc_inspect_urls` | Gọi hàng loạt GSC URL Inspection API (có Quota Guard 2.000/ngày + cache đĩa theo ngày). | Đầy đủ |
| `seo_gsc_audit_issues` | Nạp URL từ CSV GSC / Search Analytics / Sitemaps, gom nhóm *"Pages aren't indexed"* & *"Items are invalid"*, bắt tụt traffic 28d & keyword cannibalization. | Đầy đủ |
| `seo_gsc_sitemaps` | Liệt kê (`list`), kiểm tra chênh lệch `submitted` vs `indexed` (`get`) và gửi lại sitemap (`submit`) lên GSC. | Đầy đủ |
| `seo_doctor` | Preflight read-only kiểm tra Node.js, Chromium, thư mục cache, `CRUX_API_KEY` và `GSC API`. | Đầy đủ |

### 4 Agent Skills — Chọn đúng Skill theo tình huống

| Tình huống | Antigravity | Codex | Hành vi |
| :--- | :--- | :--- | :--- |
| Kiểm tra nhanh, lập báo cáo, **không sửa file** | `/seo-audit` | `$seo-audit` | Chỉ đọc: Audit → CWV → Crawl → Export (`markdown` / `action-plan` / `sarif`). |
| Đang code app Next.js / Laravel trên `localhost` | `/seo-optimize` | `$seo-optimize` | Toàn trình 6 bước: Audit → Inspect & sửa template → CWV → Crawl → Compare → Export. |
| Tối ưu site WordPress đang chạy thực tế | `/seo-wp-optimize` | `$seo-wp-optimize` | Tự sửa Yoast/Rank Math/AIOSEO/SEOPress meta & `alt` Media, xin duyệt trước khi sửa `post_content`/Elementor/301, xóa cache rồi verify. |
| Xử lý lỗi thực tế từ Google Search Console | `/seo-gsc-fix` | `$seo-gsc-fix` | Nạp lỗi GSC (API/CSV) → Ưu tiên theo traffic → Chẩn đoán live → Sửa code/WP → Verify `compare` + `sitemaps.submit` → Nhắc bấm *Validate Fix*. |

---

## 4. Lệnh CLI thường dùng 

```bash
# Kiểm tra môi trường (Node, Chromium, Cache, CrUX, GSC)
seo-web doctor

# Audit SEO + SEO Pro (SSR parity, Schema 2026 + image 200, Media, E-E-A-T, Security Headers, AI/GEO)
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web audit http://localhost:3000 --no-cache

# Đào sâu bằng chứng lỗi (dom, ssr-diff, schema)
seo-web inspect <auditId> ssr-meta-parity
seo-web inspect <auditId> schema-rich-results
seo-web inspect <auditId> media-optimization

# So sánh trước vs sau khi sửa code (chặn regression)
seo-web compare <baselineAuditId> <targetAuditId> --fail-on-regression

# Quản lý Baseline theo Git branch (.seo-check/baselines/)
seo-web baseline save <auditId> --branch main
seo-web baseline diff <newAuditId> --branch main --fail-on-regression
seo-web baseline list

# Đo Core Web Vitals qua CDP Trace (LCP + CLS + Lab INP)
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500

# Crawl sitemap.xml (tĩnh hoặc --render-js cho SPA)
seo-web crawl https://example.com --max-pages 50 --concurrency 5 --fail-on-issues
seo-web crawl http://localhost:3000 --render-js --max-pages 20

# WordPress REST API Fallback (WP < 6.9)
seo-web wp resolve https://my-wp-site.com/bai-viet-mau/
seo-web wp inspect-blocks 77 --type posts

# Google Search Console API
seo-web gsc login
seo-web gsc inspect https://example.com/p1 https://example.com/p2
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web gsc sitemaps --action list
seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml

# Xuất báo cáo SARIF 2.1.0, Markdown checklist, P0-P3 ACTION-PLAN (có thể kèm --gsc-report) hoặc HTML
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
seo-web export <auditId> --format markdown -o seo-checklist.md
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
```

---

## 5. Cách dùng nhanh (Chỉ cần nhập URL) & Bộ Prompt Mẫu

### Cách dùng mặc định đơn giản nhất (URL-Only Auto-Start & Grill-to-Decide)

Bạn chỉ cần gõ **1 dòng duy nhất** kèm địa chỉ web (chấp nhận cả domain trần `ecocoir.vn`, `https:ecocoir.vn` hoặc `localhost:3000`):

```text
/seo-audit ecocoir.vn          # Tự chạy audit + CWV + crawl + xuất ACTION-PLAN.md
/seo-optimize localhost:3000   # Tự audit, tự nhận diện stack (nếu là WP sẽ grill hỏi chuyển sang seo-wp-optimize)
/seo-wp-optimize ecocoir.vn    # Tự audit + tự sửa meta/alt an toàn; grill nếu thiếu WP token hoặc cần duyệt diff rủi ro cao
/seo-gsc-fix ecocoir.vn        # Tự check GSC API/quota; grill gọn nếu chưa có GSC key hoặc Table.csv
```

> **Cơ chế Grilling:** Agent chạy hết phần chẩn đoán tự động trước để có số liệu thật, sau đó chỉ hỏi tối đa **1–3 câu trắc nghiệm `[A]/[B]/[C]`** (đánh dấu `[A - Khuyên dùng]`) khi thật sự thiếu thông tin/credentials hoặc cần xác nhận quyết định. Bạn chỉ cần trả lời ngắn như `"A"` hoặc `"1A 2C"`.

### Bộ Prompt Mẫu nâng cao (khi cần chỉ định sâu từng kịch bản)

### Nhóm A: Kiểm toán chỉ đọc, Git Baseline & Lập kế hoạch hành động

**1. Kiểm tra toàn diện một trang & xuất `ACTION-PLAN.md` phân tầng P0–P3:**
> Dùng `seo_lighthouse_audit` kiểm tra `http://localhost:3000` (mobile, `categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"]`) và `seo_cwv_trace` (`measureInp: true`). Không sửa code. Sau đó gọi `seo_export_report` với `format: "action-plan"` để tạo file kế hoạch hành động P0–P3, tách riêng các lỗi runtime (`score: null`) nếu có.

**2. Chốt SEO Baseline cho nhánh `main` và kiểm tra PR chống hồi quy:**
> Chạy `seo_lighthouse_audit` cho `http://localhost:3000` rồi gọi `seo_baseline(action: "diff", auditId: <newAuditId>, branch: "main")`. Nếu `regressedCount > 0`, liệt kê chính xác từng lỗi hồi quy mới xuất hiện và đề xuất bản vá tối thiểu.

### Nhóm B: Vòng lặp Code -> Check -> Fix -> Verify

**3. Sửa lỗi SSR/CSR Parity, Schema 2026 & Media Optimization (Next.js / Laravel):**
> Chạy `seo_lighthouse_audit` cho `http://localhost:3000/products/widget-x` với nhóm `ssr-parity` và `onpage-rich`.
> - Nếu có lỗi `ssr-meta-parity` hoặc `ssr-schema-parity`, gọi `seo_inspect_issue` xem `ssr-diff` và chuyển metadata/JSON-LD về SSR.
> - Nếu có lỗi `schema-rich-results` (thiếu field, URL ảnh JSON-LD lỗi 404, hoặc dùng loại đã ngừng hỗ trợ như `HowTo`), sửa đúng `jsonPath`.
> - Nếu có lỗi `media-optimization`, gỡ `loading="lazy"` ở ảnh đầu trang, thêm `width`/`height` và chuyển ảnh >200KB sang WebP/AVIF.
> Chạy lại audit và gọi `seo_compare_audits` xác nhận `verdict === "improved"` và `regressedCount === 0`.

**4. Sửa hàng loạt lỗi DOM theo component:**
> Audit `http://localhost:3000/catalog`, dùng `seo_inspect_issue` (`groupByPattern: true`) cho `image-alt` và `heading-hierarchy`. Dùng `patternSelector` và `semanticClasses` để tìm đúng component template dùng chung, sửa một lần cho toàn bộ danh sách, rồi verify lại bằng `seo_compare_audits`.

### Nhóm C: Tối ưu Core Web Vitals (LCP, CLS & Lab INP)

**5. Bắt đúng nguyên nhân LCP chậm, nhảy layout CLS và Lab INP cao:**
> Chạy `seo_cwv_trace` cho `http://localhost:3000` (`device: "mobile"`, `networkThrottle: "slow-4g"`, `cpuSlowdown: 4`, `measureInp: true`).
> Dựa vào `lcpBreakdown`, `inpBreakdown`, `clsCulprits` và `renderBlockingResources`:
> - Khắc phục pha nghẽn LCP (`ttfb` / `load-delay` / `load-duration` / `render-delay`).
> - Tối ưu handler hoặc chia nhỏ long task gây nghẽn `inpBreakdown.worstInteraction`.
> - Khóa `width`/`height` hoặc `aspect-ratio` cho các phần tử đẩy `shiftedNodes`.
> Chạy lại `seo_cwv_trace(measureInp: true)` để đối chiếu trước vs sau khi sửa.

### Nhóm D: Tối ưu AI Search (GEO/AEO), Crawl SPA & Bảo mật

**6. Rà soát chính sách Bot AI 3 tầng, `/llms.txt` và Security Headers:**
> Chạy `seo_lighthouse_audit` với `categories: ["onpage-rich", "ai-geo"]`, `noCache: true` cho `https://example.com`.
> Kiểm tra `ai-crawler-robots` (3 nhóm: Search, User-triggered, Training và chỉ thị `Content-Signal`), `llms-txt-validity`, `content-eeat-citability` và `security-headers`. Đề xuất cấu hình `robots.txt` và HTTP headers cụ thể mà không ảnh hưởng Googlebot.

**7. Crawl toàn site SPA (CSR) tìm 404, trùng metadata & lệch hreflang:**
> Chạy `seo_crawl_audit` cho `https://spa.example.com` với `renderJs: true`, `maxPages: 30`, `concurrency: 2`. Báo cáo toàn bộ `brokenPages`, `redirectIssues`, `duplicates` và `hreflangIssues`.

### Nhóm E: WordPress (MCP + REST Fallback) & Google Search Console API

**8. Tối ưu SEO an toàn cho WordPress (hỗ trợ cả WP 6.9 MCP lẫn WP < 6.9 REST Fallback):**
> Chạy quy trình `seo-wp-optimize` cho `https://my-wp-site.com/bai-viet-mau/`.
> - Tự động cập nhật SEO Title/Meta Description (Yoast/Rank Math/AIOSEO/SEOPress) và `alt` Media Library (dùng WordPress MCP nếu kết nối, hoặc fallback sang `seo_wp_rest`).
> - Gọi `inspect-blocks` kiểm tra widget Elementor và block Gutenberg bị thiếu `alt` hoặc sai cấp Heading.
> - **Dừng hỏi xác nhận** bằng bảng diff trước khi chỉnh sửa `post_content`, Elementor JSON hoặc tạo 301 Redirect (`seo-fix/upsert-redirect`).
> - Xóa cache, chạy lại `seo_lighthouse_audit(noCache: true)` và đối chiếu bằng `seo_compare_audits`.

**9. Xử lý lỗi thực tế từ Google Search Console ("Pages aren’t indexed" & "Items are invalid"):**
> Chạy quy trình `seo-gsc-fix` cho property `sc-domain:example.com` (nạp thêm `./Table.csv` nếu có):
> 1. Gọi `seo_gsc_audit_issues` để gom `notIndexedGroups`, `invalidItemGroups`, `trafficDrops` và `cannibalization`.
> 2. Với các nhóm P0/P1, chạy `seo_lighthouse_audit` + `seo_inspect_issue` trên URL mẫu để xác định nguyên nhân gốc và áp dụng bản vá.
> 3. Xác minh trang live sạch lỗi bằng `seo_compare_audits`, gửi lại sitemap bằng `seo_gsc_sitemaps(action: "submit")` nếu có chỉnh sửa sitemap, rồi xuất `ACTION-PLAN.md` kèm bảng GSC Fix Matrix (`gscReportPath`).

---

## 6. Publish lên npm (Local & GitHub Actions)

### Publish từ máy local

```bash
# 1. Kiểm tra thử toàn bộ quy trình (sync version, typecheck, 9 bộ test, build, pack, dry-run)
pnpm publish:check

# 2. Đăng nhập npm (chỉ cần làm 1 lần)
npm login

# 3. Publish phiên bản hiện tại (hỗ trợ 2FA qua --otp)
pnpm publish:npm
# hoặc kèm mã 2FA:
node scripts/publish-npm.mjs --otp 123456

# 4. Tăng version tự động + đồng bộ tất cả plugin manifests + publish
pnpm release:patch   # 1.6.1 -> 1.6.1
pnpm release:minor   # 1.6.1 -> 1.7.0
pnpm release:major   # 1.6.1 -> 2.0.0
```

### Publish tự động qua GitHub Actions (có Sigstore Provenance)

1. Thêm `NPM_TOKEN` vào **Repository Settings → Secrets and variables → Actions**.
2. Đẩy tag trùng với `package.json` version:

```bash
git tag v1.6.1
git push origin v1.6.1
```

Workflow `.github/workflows/release-npm.yml` tự kiểm tra khớp tag, chạy `typecheck` / `test` / `build`, publish với `--provenance --access public` và tạo GitHub Release.
