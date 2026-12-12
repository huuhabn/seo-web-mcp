---
name: seo-write
description: Agent-Native SEO Article Writer & WordPress Draft Publisher. Pass a keyword or topic (e.g., `/seo-write "coco coir mat"` or `/seo-write ecocoir.vn "thảm xơ dừa"`) — auto-builds a SERP competitor brief, writes E-E-A-T/AI-GEO content, scores it with seo_content_score, and pushes a WordPress draft via seo_wp_rest.
---

# SEO Article Writer — Brief → Write → Score → WordPress Draft (`seo-web` v1.7.0)

Build research-backed, E-E-A-T and AI/GEO-ready articles and push them safely as WordPress **drafts** (never auto-publish without user approval).

## Auto-Start & Grill-to-Decide Protocol

### Step 0: Auto-Research Immediately (`seo_content_brief`)

- If no keyword/topic was provided, ask **1 question**: *"Nhập từ khóa chính hoặc chủ đề bài viết cần viết (kèm domain nếu muốn gợi ý internal link):"*
- Immediately call `seo_content_brief(keyword, url?, country, lang)`:
  - Uses `SERPER_API_KEY` / `SERPAPI_KEY` / `DATAFORSEO_AUTH` if configured, or falls back to Puppeteer Google Search (stops cleanly on `/sorry/` CAPTCHA without bypassing).
  - Extracts competitor H1–H3 outlines, median/recommended word count, PAA questions, semantic terms, GSC related queries, and internal link candidates from sitemap.
- If Puppeteer hits CAPTCHA and no competitor URLs are available, grill with **1 choice**: **[A]** Paste 1–3 competitor URLs (`competitorUrls`), **[B]** Proceed using GSC + internal site context only, **[C]** Configure `SERPER_API_KEY`.

### Step 1: Grill-to-Decide (Click-to-Select — At Most 1–2 Choices)

Before drafting, ask concisely only if ambiguous using the interactive click-to-select tool (`ask_question` / `AskUserQuestion`, recommended option first; fall back to `[A]/[B]/[C]` text only in plain CLI):
- **Multilingual Site Detected (`isMultilingualSite: true`, e.g., `en` + `vi`):**
  > Phát hiện website đa ngôn ngữ (`detectedLanguages`). Bạn muốn: **[A - Khuyên dùng]** Viết & chấm điểm song song tất cả ngôn ngữ (dùng `localizedBriefs` theo từng thị trường, lọc internal link đúng nhánh ngôn ngữ, gắn `inLanguage` trong JSON-LD và tạo 2 bản draft liên kết `hreflang`/Polylang/WPML trên WordPress), **[B]** Chỉ viết 1 ngôn ngữ chính, hay **[C]** Viết ngôn ngữ chính trước rồi bản địa hóa (localize tự nhiên, không dịch word-by-word) sang ngôn ngữ còn lại?
- **Angle & Target Audience:** Confirm search intent (`informational` / `commercial` / `transactional`), tone, and target market (`vi` / `en`).
- **WordPress Target (if `WP_SITE_URL` is configured):** Ask whether to push the finished article(s) as WordPress **`draft`** via `seo_wp_rest` after scoring.

### Step 2: Draft & Self-Verify (`seo_content_score`)

1. Write the full article following the `seo_content_brief` outline:
   - Compelling SEO Title (35–65 chars, primary keyword included) & Meta Description (110–165 chars).
   - Key Takeaways / TL;DR box near the top for AI/GEO citability.
   - Clean H2/H3 hierarchy, structured comparison table or checklist, natural keyword usage (0.8%–2.0%, no stuffing), internal links from `internalLinkCandidates`, and an FAQ section answering PAA questions.
   - Valid `Article` (and optional `FAQPage`) JSON-LD — never use retired schemas (`HowTo`, `SpecialAnnouncement`, `ClaimReview`).
2. Run `seo_content_score(keyword, title, metaDescription, content, targetWordCount, paaQuestions, jsonLd)`.
3. If `score < 85`, apply the returned `fixes` and re-score until `score >= 85` (Grade A/B).

### Step 3: Push WordPress Draft (Draft-Only Guardrail)

- Once `score >= 85` and the user confirms, call `seo_wp_rest` to create or update the post with **`status: "draft"`** (never `"publish"` automatically).
- Report the final `seo_content_score`, WordPress `postId` / edit link, and ask if the user wants to review in WP Admin before publishing.
