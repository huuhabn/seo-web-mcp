---
name: seo-wp-optimize
description: Zero-friction WordPress SEO optimizer. Just pass a WordPress URL (e.g., `/seo-wp-optimize ecocoir.vn`) — automatically audits Lighthouse/CWV/crawl, detects WordPress MCP or REST fallback, auto-fixes safe metadata/alt, and grills with crisp A/B/C decisions for missing credentials, multilingual scope, or high-risk edits (post_content/Elementor/301).
---

# WordPress SEO Optimize — URL-Only Auto-Start & Grill-to-Decide (`seo-web` v1.6.1)

Accept just a WordPress URL and automatically run full diagnostics first. Never force the user to write a long prompt or configure options before seeing real evidence.

## Phase 0: URL-Only Auto-Start & Capability Discovery (Runs Automatically)

1. **Normalize URL:** If URL is missing, ask only for the WordPress URL. Otherwise normalize (`ecocoir.vn` / `https:ecocoir.vn` → `https://ecocoir.vn`).
2. **Discover Write Channel Automatically (Zero Questions):**
   - Check if official WordPress MCP (`mcp-adapter-discover-abilities` → `seo-fix/*`) is connected.
   - Else check if built-in REST fallback (`seo_wp_rest`, via `WP_SITE_URL` + `WP_MCP_AUTH_TOKEN` / `WP_USERNAME` + `WP_APP_PASSWORD`) is available.
3. **Run Full Read-Only Evidence Automatically First:**
   - `seo_lighthouse_audit(url, device: "mobile", mode: "navigation", categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"])` → `baselineAuditId`.
   - `seo_inspect_issue` on top `inspectable: true` failures (`image-alt`, `heading-hierarchy`, `media-optimization`, `schema-rich-results`).
   - `seo_cwv_trace(url, device: "mobile", networkThrottle: "slow-4g", cpuSlowdown: 4)` (safe mobile check).
   - `seo_crawl_audit(startUrl, maxPages: 40, concurrency: 3, delayMs: 200)` (hosting-safe crawl to check duplicates, 404s, redirects, and WPML/Polylang `hreflang`).

---

## Phase 1: Smart Grill-to-Decide Gate (Click-to-Select — Only Ask What Is Missing or Risky)

Present a **compact 1-screen findings table** (scores + top P0/P1 defects + write channel status), then **grill** ONLY for what actually needs a decision (max 1–3 questions) using the interactive click-to-select tool (`ask_question` / `AskUserQuestion`, recommended option first; fall back to `[A]/[B]/[C]` text only in plain CLI):

1. **If NO WordPress write channel is connected (neither `mcp-adapter` nor `WP_MCP_AUTH_TOKEN`):**
   > Chưa kết nối WordPress MCP / REST API để ghi trực tiếp vào Database. Bạn chọn:
   > - **[A - Khuyên dùng]** Xuất ngay `ACTION-PLAN.md` chi tiết cho WP Admin (Yoast/Rank Math, WooCommerce Schema, Elementor, WP Rocket/LiteSpeed)
   > - **[B]** Dừng 2 phút để tôi hướng dẫn tạo Application Password (`WP_MCP_AUTH_TOKEN`) rồi tự động sửa luôn
2. **If Multilingual Roots Are Detected (e.g., `/` EN and `/vi/` VI):**
   > Phát hiện site đa ngôn ngữ (`/` và `/vi/`). Phạm vi tối ưu:
   > - **[A - Khuyên dùng]** Quét & tối ưu cả 2 ngôn ngữ + sửa đối xứng `hreflang`
   > - **[B]** Chỉ tối ưu URL vừa nhập (`<url>`)
3. **If Write Channel IS Connected:**
   - **Cannibalization Guard First:** Before editing any `seo_title` or `<h1>`, verify against `crawl.issues.duplicates` (and `seo_gsc_audit_issues.cannibalization` if available) that the target URL owns the primary keyword and does not duplicate another language or pillar page.
   - **Auto-Fix Immediately (Low-Risk, Scoped):** Resolve `post_id` and `attachment_id` (stripping `-WxH` suffixes), update SEO Title (≤ 580px), Meta Description (~150 chars), Canonical (`seo-fix/update-seo-meta` or `seo_wp_rest`), and Media Library `alt` text (`seo-fix/update-media-alt` or `seo_wp_rest`). Also run `inspect-blocks` to locate Gutenberg/Elementor defects.
   - **Grill Before High-Risk Mutations (Approval Gate):** Present a concise **Before → After Diff Table** for any hardcoded `post_content` HTML, `_elementor_data` widgets, 301 Redirects (`seo-fix/upsert-redirect`), or slug changes, and ask:
     > Duyệt áp dụng các thay đổi rủi ro cao ở bảng trên?
     > - **[A]** Áp dụng tất cả mục đã liệt kê
     > - **[B]** Chọn từng mục theo số (vd: `1, 3`)
     > - **[C - An toàn nhất]** Bỏ qua, chỉ lưu vào `ACTION-PLAN.md`

---

## Phase 2: Cache Purge, Regression Verify & Export (Automatic After Writes)

1. Never mutate WordPress for `runtimeErrors` or `score: null` (WAF/Wordfence/Cloudflare blocks).
2. After DB writes + cache purge, wait 3–5 seconds and run `seo_lighthouse_audit(url, noCache: true)` → `targetAuditId` → `seo_compare_audits(baselineAuditId, targetAuditId)`.
   - If `verdict === "unchanged"` after successful writes, grill: *"Đã ghi vào DB nhưng CDN/Cache (Cloudflare/LiteSpeed/WP Rocket) vẫn trả bản cũ. Bạn đã bấm Purge Cache chưa? **[A]** Đã xóa — chạy lại verify, **[B]** Bỏ qua & xuất báo cáo."*
3. Always finish by exporting `seo_export_report(auditId: targetAuditId, format: "action-plan", includeContent: true)` covering Theme/Plugin/CWV/WooCommerce Schema steps that should never be edited blindly in PHP, and remind the user they can inspect or rollback mutations via `seo-fix/get-audit-log` (when using the MU-Plugin).

## Honest Reporting Rules

- Never recommend retired Google rich results (`HowTo`, `CourseInfo`, `PracticeProblem`, etc.), and note `FAQPage` SERP restriction.
- Separate AI crawler policies into 3 tiers (**Search**, **User-triggered**, **Training**) and respect `isPartialWarning` on `orphanPages`.
