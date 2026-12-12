# Hướng dẫn Demo Thực chiến: Google Search Console API + `seo-web-mcp` 

[English](../en/GSC_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](./README.md)

Tài liệu này hướng dẫn quy trình kết hợp **Google Search Console (GSC) API** với bộ chẩn đoán live của **`seo-web-mcp` v1.6.1** để phát hiện nguyên nhân gốc và sửa trực tiếp các nhóm lỗi thực tế từ Google như **"Why pages aren’t indexed"** và **"Items are invalid"** trên Next.js, Laravel và WordPress.

---

## 1. Kiến trúc luồng xử lý GSC trong `v1.6.1`

```text
[Nguồn nạp URL (3 nguồn linh hoạt)]
  ├── 1. GSC Web UI Export (Table.csv từ báo cáo Not Indexed / Invalid Items)
  ├── 2. Search Analytics API (Top URL, tụt clicks >=30% 28d vs 28d, Keyword Cannibalization)
  └── 3. Sitemaps API (sitemaps.list + sitemap.xml)
                │
                ▼
[seo_gsc_audit_issues / seo_gsc_inspect_urls — Quota Guard 2.000/ngày + Cache đĩa theo ngày]
  ├── notIndexedGroups[]   ──> Gom theo coverageState (noindex, 404, soft 404, redirect, canonical, robots.txt, crawled not indexed, 5xx)
  └── invalidItemGroups[]  ──> Gom theo richResultType + severity (ERROR/WARNING) + issueMessage
                │
                ▼
[Chẩn đoán Live & Sửa lỗi trên Template / WordPress]
  ├── seo_lighthouse_audit + seo_inspect_issue (dom / ssr-diff / schema jsonPath)
  ├── seo_crawl_audit (linkedFromSample, redirectIssues, orphanPages, duplicates)
  └── Sửa code (Next.js/Laravel) hoặc WordPress MCP / seo_wp_rest (có Approval Gate)
                │
                ▼
[Xác minh & Báo cáo]
  ├── seo_compare_audits (noCache: true -> verdict === "improved", regressedCount === 0)
  ├── seo_gsc_sitemaps (action: "submit" để báo lại Google khi sửa sitemap.xml)
  └── seo_export_report (format: "action-plan", gscReportPath -> Nhúng bảng GSC Fix Matrix)
```

> **Nguyên tắc báo cáo trung thực (Honest Reporting):** Google Search Console API hiện **không** có endpoint tự bấm nút *"Validate Fix"* hay ép Google index tức thì. Sau khi xác minh trang live đã sạch lỗi bằng `seo_compare_audits`, hãy bấm **"Validate Fix"** trong GSC Web UI và chạy lại `seo_gsc_inspect_urls` sau 3–7 ngày để theo dõi phục hồi.

---

## 2. Thiết lập xác thực GSC API (Zero-Dependency)

`seo-web-mcp` v1.6.1 tự ký RS256 JWT bằng `node:crypto` và gọi trực tiếp REST API của Google — **không cần cài thêm thư viện `googleapis` nặng**.

### Cách A: Service Account (Khuyên dùng cho CI/CD, Automation & Multi-Site)

1. Vào **Google Cloud Console → IAM & Admin → Service Accounts**, tạo Service Account mới và tải file JSON key (`gsc-sa.json`).
2. Bật **Google Search Console API** trong **APIs & Services → Library**.
3. Vào **Google Search Console → Settings → Users and permissions → Add user**, thêm email của Service Account (ví dụ `seo-bot@my-project.iam.gserviceaccount.com`):
   - Chọn quyền **Restricted** nếu chỉ đọc/inspect.
   - Chọn quyền **Full** nếu muốn dùng thêm `seo_gsc_sitemaps(action: "submit")`.
4. Khai báo biến môi trường trên macOS (`~/.zshrc`):

   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="/duong-dan/gsc-sa.json"
   # Hỗ trợ cả Domain property (sc-domain:...) hoặc URL-prefix (https://.../)
   export GSC_SITE_URL="sc-domain:example.com"
   ```

   *(Trên GitHub Actions/Server, có thể truyền nguyên nội dung JSON qua biến `GSC_SERVICE_ACCOUNT_JSON` thay vì file.)*

### Cách B: OAuth 2.0 (Dành cho máy Local cá nhân)

1. Tạo **OAuth 2.0 Client ID** (Desktop/Web với redirect URI `http://localhost:8787/oauth/google/callback`) trên Google Cloud Console.
2. Đặt `GSC_CLIENT_ID` và `GSC_CLIENT_SECRET`, sau đó chạy lệnh tích hợp sẵn:

   ```bash
   export GSC_CLIENT_ID="your-client-id.apps.googleusercontent.com"
   export GSC_CLIENT_SECRET="your-client-secret"

   # Bước 1: Lấy link cấp quyền mở trên trình duyệt
   seo-web gsc login

   # Bước 2: Copy tham số ?code=... sau khi đăng nhập và đổi lấy refresh_token
   seo-web gsc login --code "<AUTHORIZATION_CODE>"

   # Bước 3: Lưu refresh_token & property vào ~/.zshrc
   export GSC_REFRESH_TOKEN="<REFRESH_TOKEN>"
   export GSC_SITE_URL="https://example.com/"
   ```

### Kiểm tra kết nối bằng `doctor`

```bash
seo-web doctor
```

Xác nhận mục `gsc_api` hiển thị `"status": "ok"`.

---

## 3. Cơ chế chống cạn Quota & Cache đĩa

- **Hạn mức Google:** URL Inspection API giới hạn **2.000 lượt/ngày/property** và **600 lượt/phút**.
- **Quota Guard tự động (`src/gsc/quota.ts`):** Theo dõi số lượt gọi thực tế trong `SEO_CHECK_DATA_DIR/gsc-cache/quota-YYYY-MM-DD.json` và tự động dừng an toàn trước khi vượt ngưỡng.
- **Daily Disk Cache:** Mọi URL đã inspect trong ngày UTC đều được lưu cache trên đĩa (`fromCache: true`), giúp chạy lại audit hoặc export báo cáo **tốn 0 lượt quota** (chỉ truyền `--no-cache` / `bypassCache: true` khi bạn cần ép gọi lại API).

---

## 4. 4 Kịch bản Demo Thực chiến với Skill `seo-gsc-fix`

### Demo 1: Xử lý danh sách *"Pages aren’t indexed"* xuất từ GSC Web UI (`Table.csv`)

**Tình huống:** Trong GSC Web UI → **Indexing → Pages**, bạn thấy mục *"Excluded by 'noindex' tag"* hoặc *"Alternate page with proper canonical tag"* tăng đột biến và xuất file `Table.csv`.

**Prompt mẫu (Antigravity: `/seo-gsc-fix` · Codex: `$seo-gsc-fix`):**
> Chạy `seo_gsc_audit_issues` với `source: "csv"`, `gscCsvPath: "./Table.csv"`, `maxInspectUrls: 30`, `includeAnalyticsDrops: true`.
> 1. Gom nhóm toàn bộ lỗi trong `notIndexedGroups` theo `coverageState` và sắp xếp theo `totalImpressions` giảm dần.
> 2. Với mỗi nhóm ưu tiên P0/P1, chọn 1–2 `sampleUrls` đại diện rồi chạy `seo_lighthouse_audit` (`categories: ["seo", "ssr-parity", "onpage-rich"]`) + `seo_inspect_issue` để xác định nguyên nhân gốc (`noindex` từ meta/header/Yoast, lệch `googleCanonical` vs `userCanonical`, hay CSR-only).
> 3. Sửa trên template dùng chung (hoặc qua WordPress MCP / `seo_wp_rest`), chờ xóa cache rồi chạy lại `seo_lighthouse_audit(noCache: true)` và `seo_compare_audits` xác nhận `regressedCount === 0`.
> 4. Xuất `ACTION-PLAN.md` có nhúng bảng **GSC Indexing & Invalid Items Fix Matrix** (`gscReportPath`).

### Demo 2: Sửa lỗi Rich Results *"Items are invalid"* (Product / Merchant Listings / Article / LocalBusiness)

**Tình huống:** Báo cáo Enhancements trong GSC báo lỗi đỏ (`ERROR`) trên Product snippets (`Missing field "priceCurrency"`, `Invalid enum value for "availability"`) hoặc cảnh báo trên các loại schema cũ.

**Prompt mẫu:**
> Chạy `seo_gsc_audit_issues(source: "auto", gscCsvPath: "./Invalid-Products.csv", maxInspectUrls: 20)`.
> 1. Lọc tất cả nhóm trong `invalidItemGroups` có `severity === "ERROR"`.
> 2. Chạy `seo_lighthouse_audit(url, categories: ["onpage-rich"])` và `seo_inspect_issue(auditId, "schema-rich-results")` trên URL mẫu của từng nhóm để ánh xạ `issueMessage` của Google sang chính xác `scriptSelector` và `jsonPath` trong mã nguồn (Next.js/Laravel) hoặc thiết lập WooCommerce / Yoast / Rank Math.
> 3. Lưu ý kiểm tra `remediation.deprecatedSchemaWarning` — nếu lỗi nằm trên schema đã ngừng hỗ trợ (`HowTo`, `CourseInfo`, `PracticeProblem`...) thì gỡ bỏ thay vì cố sửa.
> 4. Sau khi sửa xong, verify live bằng `seo_compare_audits` và nhắc mình bấm **Validate Fix** trong GSC UI.

### Demo 3: Bắt trang tụt traffic 28 ngày & Keyword Cannibalization

**Prompt mẫu:**
> Chạy `seo_gsc_audit_issues(source: "analytics", maxInspectUrls: 25, includeAnalyticsDrops: true)`.
> - Liệt kê các URL trong `trafficDrops` (clicks giảm ≥ 30% so với 28 ngày trước) kèm trạng thái index thực tế từ URL Inspection.
> - Phân tích danh sách `cannibalization` (cùng 1 từ khóa nhưng ≥ 2 URL cạnh tranh hiển thị) và đề xuất phương án gộp nội dung hoặc đặt canonical chuẩn.

### Demo 4: Kiểm tra chênh lệch Sitemap (`submitted` vs `indexed`) & Gửi lại sau khi sửa

```bash
# 1. Xem danh sách sitemap & khoảng chênh unindexedGap
seo-web gsc sitemaps --action list

# 2. Sau khi đã dọn sạch URL 404/redirect khỏi sitemap.xml, gửi lại lên GSC
seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml
```

---

## 5. Bộ lệnh CLI GSC nhanh

```bash
# Inspect 1 hoặc nhiều URL cụ thể (tự dùng cache ngày)
seo-web gsc inspect https://example.com/p1 https://example.com/p2

# Chạy audit tổng hợp (tự kết hợp CSV + Search Analytics + Sitemaps)
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30

# Xuất ACTION-PLAN.md kết hợp cả Lighthouse Audit + GSC Fix Matrix
seo-web export <auditId> --format action-plan   --gsc-report /tmp/seo-web-mcp/gsc-audits/<gscAuditId>.json   -o ACTION-PLAN.md
```

---

## 6. Xử lý sự cố GSC API

| Sự cố | Nguyên nhân | Cách xử lý |
| :--- | :--- | :--- |
| `GSC API HTTP 403` | Email Service Account chưa được thêm vào Property trong GSC hoặc chỉ có quyền `Restricted` khi gọi `sitemaps --action submit`. | Thêm email Service Account vào **GSC → Settings → Users and permissions** (cấp **Full** nếu cần submit sitemap). |
| `GSC URL Inspection daily quota limit reached` | Đã chạm ngưỡng 2.000 lượt/ngày/property. | Dùng kết quả đã cache trong ngày (không bật `--no-cache`) hoặc chia nhỏ danh sách URL mẫu theo từng template thay vì inspect toàn bộ site. |
| `GSC siteUrl` không khớp dữ liệu | Khai báo `https://example.com/` trong khi property trên GSC là Domain property (`sc-domain:example.com`) hoặc ngược lại. | Kiểm tra chính xác chuỗi property trong GSC UI và cập nhật lại biến `GSC_SITE_URL`. |
