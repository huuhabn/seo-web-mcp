# Kiểm tra Thứ hạng Từ khóa & Viết bài chuẩn SEO (`v1.7.0`)

`seo-web-mcp` v1.7.0 khép kín vòng tối ưu từ **đo thứ hạng → nghiên cứu SERP đối thủ → chấm điểm bài viết → đẩy draft WordPress**:

## 1. Kiểm tra Thứ hạng Từ khóa (`seo_rank_check` / `seo_rank_report`)

### Ví dụ CLI

```bash
# Ước tính credit trước khi chạy Live SERP
seo-web rank check ecocoir.vn --keywords "thảm xơ dừa,lưới xơ dừa" --dry-run

# Kiểm tra Live SERP (Serper / SerpApi / DataForSEO) kèm đối thủ
seo-web rank check ecocoir.vn --keywords "thảm xơ dừa,lưới xơ dừa" --country vn --lang vi --competitors "doithu1.vn,doithu2.vn"

# Chế độ GSC miễn phí (tự lấy top queries, delta 28 ngày, cannibalization)
seo-web rank check ecocoir.vn --provider gsc

# Báo cáo xu hướng & nhóm Striking Distance (hạng 4-20)
seo-web rank diff ecocoir.vn --days 28

# Nhúng bảng cơ hội thứ hạng vào ACTION-PLAN.md
seo-web export aud_20260401_abc123 --format action-plan --rank-report rank-report.json
```

### Quy tắc báo cáo trung thực
- Luôn tách riêng `gscAvgPosition` (trung bình theo lượt hiển thị) và `liveSerpPosition` (vị trí tức thời theo `gl/hl/location/device`).
- Lỗi HTTP `402` / `429` / timeout được đưa vào `runtimeErrors`, tuyệt đối không ghi nhận giả là rớt khỏi Top 100.

## 2. Viết bài chuẩn SEO Đa ngôn ngữ (`seo_content_brief` / `seo_content_score`)

1. **Nghiên cứu (`/seo-write` hoặc `seo_content_brief`):** Phân tích Top 5–10 đối thủ (qua Live SERP API hoặc Puppeteer fallback tự dừng an toàn khi gặp `/sorry/` CAPTCHA), tự phát hiện `<link rel="alternate" hreflang="...">` trên site đa ngôn ngữ (`isMultilingualSite` + `localizedBriefs`), rút trích dàn ý H1–H3, độ dài mục tiêu, câu hỏi PAA, GSC queries và internal links lọc đúng nhánh ngôn ngữ.
2. **Chấm điểm (`seo_content_score`):** Kiểm tra Title/Meta, cấu trúc Heading, mật độ từ khóa (cảnh báo nhồi nhét >2.5%), internal links, `alt` ảnh, hỗ trợ đếm từ CJK/Latin và JSON-LD `Article`/`FAQPage` kèm `inLanguage` (chặn schema đã khai tử như `HowTo`).
3. **Đẩy Draft WordPress:** Đẩy các bài đạt chuẩn lên WordPress ở trạng thái `draft` qua `seo_wp_rest`.

```bash
# Tìm xu hướng tin tức cho chuyên mục (Serper News / Google News RSS / GSC đang tăng)
seo-web content trends "xơ dừa" --url https://ecocoir.vn --country vn --lang vi --category tin-tuc

# Tạo brief cho bài viết có chủ đích (tin tức / case-study / góc nhìn riêng)
seo-web content brief "xuất khẩu thảm xơ dừa" --url https://ecocoir.vn --type news --angle "Nhu cầu B2B Hàn Quốc 2026" --category tin-tuc

# Tạo brief đa ngôn ngữ (tự phát hiện hreflang + sinh localizedBriefs)
seo-web content brief "thảm xơ dừa" --url https://ecocoir.vn --languages "vi:vn,en:us,ko:kr"

# Chấm điểm bản nháp theo ngôn ngữ
seo-web content score ./draft.md --keyword "thảm xơ dừa" --title "Thảm xơ dừa chuẩn SEO" --lang vi

# Giao diện Terminal UI (TTY) vs xuất JSON cho script/pipe
seo-web rank check ecocoir.vn --provider gsc
seo-web rank check ecocoir.vn --provider gsc --json
```

### Ví dụ Prompt thực chiến (`/seo-write` & `/seo-rank`)

- **Tìm xu hướng cho mục Tin tức:** *"Dùng `seo_content_trends` tìm 5 tin/xu hướng xơ dừa mới nhất cho mục `tin-tuc` trên `ecocoir.vn`, cho mình chọn 1 chủ đề rồi viết bài 3 ngôn ngữ (`en/ko/vi`), tạo thumbnail, chấm điểm >=85 và đẩy draft."*
- **Viết bài có chủ đích riêng:** `/seo-write ecocoir.vn "thảm xơ dừa" -- chủ đích: bài phân tích tiêu chuẩn kiểm dịch xuất khẩu sang Hàn Quốc 2026, danh mục tin-tuc`
