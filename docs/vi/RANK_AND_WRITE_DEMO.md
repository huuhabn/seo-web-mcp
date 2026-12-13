# Theo dõi Thứ hạng Từ khóa & Viết bài chuẩn SEO

`seo-web-mcp` kết nối kiểm tra thứ hạng, nghiên cứu SERP đối thủ và đẩy bản nháp lên WordPress.

## 1. Theo dõi Thứ hạng Từ khóa (`seo_rank_check` / `seo_rank_report`)

```bash
# Ước tính credit trước khi chạy Live SERP
seo-web rank check ecocoir.vn --keywords "thảm xơ dừa,lưới xơ dừa" --dry-run

# Kiểm tra Live SERP (Serper / SerpApi / DataForSEO) kèm đối thủ
seo-web rank check ecocoir.vn --keywords "thảm xơ dừa,lưới xơ dừa" --country vn --lang vi --competitors "doithu1.vn,doithu2.vn"

# Chế độ GSC miễn phí (top queries, delta 28 ngày, cannibalization)
seo-web rank check ecocoir.vn --provider gsc

# Báo cáo xu hướng & nhóm Striking Distance (hạng 4-20)
seo-web rank diff ecocoir.vn --days 28

# Nhúng cơ hội thứ hạng vào ACTION-PLAN.md
seo-web export aud_20260401_abc123 --format action-plan --rank-report rank-report.json
```

Quy tắc báo cáo:
- Luôn tách riêng `gscAvgPosition` và `liveSerpPosition`.
- Lỗi HTTP `402`, `429` hoặc timeout được ghi vào `runtimeErrors`, không báo giả là rớt khỏi Top 100.

## 2. Viết bài chuẩn SEO Đa ngôn ngữ (`seo_content_brief` / `seo_content_score`)

1. Nghiên cứu (`/seo-write` hoặc `seo_content_brief`): Phân tích Top 5–10 đối thủ (Live SERP API hoặc Puppeteer fallback tự dừng khi gặp `/sorry/` CAPTCHA), nhận diện `hreflang` (`isMultilingualSite` + `localizedBriefs`), trích dàn ý H1–H3, độ dài mục tiêu, PAA, GSC queries và internal links theo ngôn ngữ.
2. Chấm điểm (`seo_content_score`): Kiểm tra Title/Meta, Heading, mật độ từ khóa (cảnh báo >2.5%), internal links, `alt` ảnh, đếm từ CJK/Latin và JSON-LD `Article`/`FAQPage` kèm `inLanguage` (chặn schema cũ như `HowTo`).
3. Đẩy Draft WordPress: Đẩy bài viết lên WordPress ở trạng thái `draft` qua `seo_wp_rest`.

```bash
# Tìm xu hướng tin tức theo chuyên mục
seo-web content trends "xơ dừa" --url https://ecocoir.vn --country vn --lang vi --category tin-tuc

# Tạo brief với góc nhìn và chuyên mục riêng
seo-web content brief "xuất khẩu thảm xơ dừa" --url https://ecocoir.vn --type news --angle "Nhu cầu B2B Hàn Quốc 2026" --category tin-tuc

# Tạo brief đa ngôn ngữ (tự nhận diện hreflang)
seo-web content brief "thảm xơ dừa" --url https://ecocoir.vn --languages "vi:vn,en:us,ko:kr"

# Chấm điểm bản nháp
seo-web content score ./draft.md --keyword "thảm xơ dừa" --title "Thảm xơ dừa chuẩn SEO" --lang vi

# Terminal UI (TTY) vs JSON cho script/pipe
seo-web rank check ecocoir.vn --provider gsc
seo-web rank check ecocoir.vn --provider gsc --json
```

### Ví dụ Prompt (`/seo-write` & `/seo-rank`)

- Tìm xu hướng cho mục Tin tức: "Dùng `seo_content_trends` tìm 5 tin xơ dừa mới nhất cho mục `tin-tuc` trên `ecocoir.vn`, cho mình chọn 1 chủ đề rồi viết bài 3 ngôn ngữ (`en/ko/vi`), tạo thumbnail, chấm điểm >=85 và đẩy draft."
- Viết bài theo chủ đích riêng: `/seo-write ecocoir.vn "thảm xơ dừa" -- chủ đích: phân tích tiêu chuẩn kiểm dịch xuất khẩu Hàn Quốc 2026, danh mục tin-tuc`
