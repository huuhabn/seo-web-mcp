# Google Search Console API + `seo-web`

[English](../en/GSC_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](../README.md)

Kết hợp dữ liệu Google Search Console (GSC) với chẩn đoán live để tìm nguyên nhân gốc và sửa lỗi "Why pages aren’t indexed" và "Items are invalid" trên Next.js, Laravel và WordPress.

---

## 1. Luồng xử lý

```text
[3 Nguồn nạp URL]
  ├── 1. GSC Web UI Export (Table.csv)
  ├── 2. Search Analytics API (Top URL, tụt clicks >=30% 28d, Cannibalization)
  └── 3. Sitemaps API (sitemaps.list + sitemap.xml)
                │
                ▼
[seo_gsc_audit_issues / seo_gsc_inspect_urls — Quota Guard 2.000/ngày + Cache đĩa]
  ├── notIndexedGroups[]   ──> Gom theo coverageState (noindex, 404, soft 404, redirect, canonical, robots.txt, 5xx)
  └── invalidItemGroups[]  ──> Gom theo richResultType + severity (ERROR/WARNING) + issueMessage
                │
                ▼
[Chẩn đoán Live & Sửa lỗi]
  ├── seo_lighthouse_audit + seo_inspect_issue (dom / ssr-diff / schema jsonPath)
  ├── seo_crawl_audit (linkedFromSample, redirectIssues, orphanPages, duplicates)
  └── Sửa code (Next.js/Laravel) hoặc WordPress MCP / seo_wp_rest (Approval Gate)
                │
                ▼
[Xác minh & Báo cáo]
  ├── seo_compare_audits (noCache: true -> regressedCount === 0)
  ├── seo_gsc_sitemaps (action: "submit" khi sửa sitemap.xml)
  └── seo_export_report (format: "action-plan", gscReportPath -> GSC Fix Matrix)
```

Lưu ý: GSC API không có endpoint bấm nút "Validate Fix". Sau khi xác minh bằng `seo_compare_audits`, hãy bấm "Validate Fix" trong GSC Web UI và kiểm tra lại bằng `seo_gsc_inspect_urls` sau 3–7 ngày.

---

## 2. Thiết lập xác thực GSC API

`seo-web` tự ký RS256 JWT bằng `node:crypto`, không cần cài `googleapis`.

### Cách A: Service Account (Khuyên dùng cho CI/CD)

1. Trong Google Cloud Console, bật Google Search Console API, tạo Service Account và tải file JSON key (`gsc-sa.json`).
2. Lưu key an toàn:

   ```bash
   mkdir -p ~/.config/seo-web
   mv ~/Downloads/<key-file>.json ~/.config/seo-web/gsc-sa.json
   chmod 600 ~/.config/seo-web/gsc-sa.json
   ```

3. Trong Google Search Console → Settings → Users and permissions → Add user, thêm `client_email` của Service Account:
   - Restricted: chỉ đọc/inspect.
   - Full: cần thiết khi dùng `seo_gsc_sitemaps(action: "submit")`.
4. Khai báo biến môi trường trong `~/.zshrc`:

   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/seo-web/gsc-sa.json"
   export GSC_SITE_URL="sc-domain:example.com"
   # hoặc URL-prefix: export GSC_SITE_URL="https://example.com/"
   source ~/.zshrc
   ```

   Trên CI/CD, có thể truyền JSON trực tiếp qua biến `GSC_SERVICE_ACCOUNT_JSON`.

### Cách B: OAuth 2.0

Redirect URI: `http://localhost:8787/oauth/google/callback`

```bash
export GSC_CLIENT_ID="your-client-id.apps.googleusercontent.com"
export GSC_CLIENT_SECRET="your-client-secret"

seo-web gsc login
seo-web gsc login --code "<AUTHORIZATION_CODE>"

export GSC_REFRESH_TOKEN="<REFRESH_TOKEN>"
export GSC_SITE_URL="https://example.com/"
```

### Kiểm tra kết nối

```bash
seo-web doctor
```

Xác nhận mục `gsc_api` trả về `"status": "ok"`.

---

## 3. Quota Guard & Cache đĩa

- Hạn mức Google: 2.000 lượt/ngày/property và 600 lượt/phút cho URL Inspection API.
- Quota Guard (`src/gsc/quota.ts`): Theo dõi số lượt trong `SEO_CHECK_DATA_DIR/gsc-cache/quota-YYYY-MM-DD.json` và dừng trước khi vượt ngưỡng.
- Cache đĩa theo ngày: Các URL đã inspect trong ngày UTC được cache (`fromCache: true`), tốn 0 quota khi chạy lại nếu không truyền `--no-cache`.

---

## 4. Cách dùng & Kịch bản thực tế

```text
/seo-gsc-fix ecocoir.vn
```

1. Sửa "Pages aren’t indexed" (`Table.csv`): Gom nhóm theo `coverageState`, sắp xếp theo `totalImpressions`, chẩn đoán 1–2 `sampleUrls`, sửa template/WP, verify bằng `seo_compare_audits` và nhúng GSC Fix Matrix vào `ACTION-PLAN.md`.
2. Sửa "Items are invalid": Lọc `invalidItemGroups` (`severity === "ERROR"`), ánh xạ `issueMessage` sang `scriptSelector` và `jsonPath` qua `seo_inspect_issue`, gỡ schema cũ.
3. Bắt tụt traffic 28 ngày & cannibalization: Chạy `seo_gsc_audit_issues(source: "analytics", includeAnalyticsDrops: true)`.
4. Kiểm tra chênh lệch Sitemap & gửi lại:

   ```bash
   seo-web gsc sitemaps --action list
   seo-web gsc sitemaps --action submit --feedpath https://example.com/sitemap.xml
   ```

---

## 5. Lệnh CLI nhanh & Xử lý sự cố

```bash
seo-web gsc inspect https://example.com/p1 https://example.com/p2
seo-web gsc audit --source auto --gsc-csv ./Table.csv --max-urls 30
seo-web export <auditId> --format action-plan --gsc-report <gscReport.json> -o ACTION-PLAN.md
```

| Sự cố | Nguyên nhân | Cách xử lý |
| :--- | :--- | :--- |
| `GSC API HTTP 403` | Email Service Account chưa có trong GSC hoặc chỉ có quyền `Restricted` khi submit sitemap. | Thêm Service Account vào GSC → Settings → Users and permissions (cấp `Full` nếu cần submit sitemap). |
| `daily quota limit reached` | Chạm ngưỡng 2.000 lượt/ngày/property. | Tận dụng cache ngày (bỏ `--no-cache`) và chỉ inspect 1–2 URL mẫu mỗi template. |
| Dữ liệu trống / lệch property | `GSC_SITE_URL` dùng `https://.../` trong khi GSC property là `sc-domain:...` (hoặc ngược lại). | Khớp đúng chuỗi property trong GSC UI. |
