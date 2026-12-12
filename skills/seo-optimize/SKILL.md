---
name: seo-optimize
description: Zero-friction automated SEO optimizer. Just pass a website URL (e.g., `/seo-optimize http://localhost:3000` or `/seo-optimize ecocoir.vn`) — auto-audits, detects stack (Next.js/Laravel/WordPress), fixes codebase templates, and verifies zero regressions; grills with crisp A/B/C choices if workspace, stack, or scope needs a decision.
---

# SEO Optimize — URL-Only Auto-Start & Grill-to-Decide (`seo-web` v1.6.1)

Accept just a website URL, gather live diagnostic evidence automatically, and run the 6-step Code → Fix → Verify loop. Never ask upfront setup questions; only pause to **grill** the user when a stack mismatch, missing local workspace, or architectural decision blocks safe execution.

## Phase 0: URL-Only Auto-Start & Stack Detection (Runs Automatically)

1. **Normalize URL:** If URL is missing, ask only for the URL. Otherwise normalize bare domains (`ecocoir.vn` → `https://ecocoir.vn`; `localhost:3000` → `http://localhost:3000`).
2. **Run Baseline Evidence Automatically:**
   - Call `seo_lighthouse_audit(url, device: "mobile", mode: "navigation", categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"])` → save `baselineAuditId`.
   - Inspect current workspace files (`package.json`, `composer.json`, `next.config.*`, `wp-content/`) and inspect detected stack signals from the audited URL (WordPress `/wp-content/`, Next.js `/_next/`, Laravel, etc.).
3. **Grill-to-Decide Gate (Click-to-Select — Only trigger if a mismatch or ambiguity is found):**
   Always use the interactive click-to-select tool (`ask_question` / `AskUserQuestion`, recommended option first) so the user can click to decide; fall back to `[A]/[B]/[C]` text only in plain CLI.
   - **Case 1 — Live WordPress Site Detected (no matching local code):**
     Show the baseline scores + top 3 critical issues, then grill:
     > Phát hiện `<url>` chạy **WordPress** (80% lỗi nằm trong Database/Yoast/Rank Math/Media Library, không phải source code local). Bạn chọn hướng nào?
     > - **[A - Khuyên dùng]** Tự động chuyển sang quy trình **`seo-wp-optimize`** (audit sâu + tự sửa qua WordPress MCP / `seo_wp_rest` nếu đã kết nối)
     > - **[B]** Chỉ xuất báo cáo chi tiết + `ACTION-PLAN.md` (không ghi thay đổi)
     > - **[C]** Tôi đang mở sẵn mã nguồn Theme/Plugin local — tiếp tục sửa file trong workspace này
   - **Case 2 — Production URL Provided while Local Codebase Exists:**
     > Đang mở dự án `<Next.js / Laravel>` trên máy nhưng URL là bản live (`<url>`). Chọn:
     > - **[A - Khuyên dùng]** Sửa mã nguồn local và xác minh trên dev/prod local (`http://localhost:3000` hoặc `http://127.0.0.1:8000`)
     > - **[B]** Sửa mã nguồn local theo bằng chứng từ `<url>` (bỏ qua bước verify live cho đến khi deploy)
     > - **[C]** Chỉ xuất `ACTION-PLAN.md` (không sửa file)
   - **Case 3 — No Matching Codebase Open in Workspace (Non-WordPress Live URL):**
     > Không tìm thấy mã nguồn tương ứng trong workspace hiện tại. Chọn:
     > - **[A - Khuyên dùng]** Chạy trọn bộ audit + CWV + crawl và xuất `ACTION-PLAN.md` kèm đoạn code mẫu
     > - **[B]** Chỉ định đường dẫn thư mục dự án trên máy để tôi sửa trực tiếp

*If URL is a local dev/prod server matching the open workspace (e.g., `http://localhost:3000`), skip grilling completely and proceed straight through Phases 1–6!*

---

## Automatic 6-Phase Optimization Loop (Codebase Mode)

1. **Baseline Ready:** Use `baselineAuditId` from Phase 0. Never edit code for `runtimeErrors` or `score: null`.
2. **Inspect & Patch Templates (`seo_inspect_issue`):**
   - Process `critical` then high-weight `warning` issues. Skip `seo_inspect_issue` when `inspectable: false` and `inlineEvidence` suffices.
   - **`dom`**: Group by `patternSelector`, grep via `nearestIdsOrTestIds` + `semanticClasses` (Tailwind utilities already stripped), patch the shared component/Blade layout once (`image-alt`, `heading-hierarchy`, `media-optimization`).
   - **`ssr-diff`**: Move `missing_in_ssr` / `changed_by_js` metadata, JSON-LD, `<h1>`, and core copy into SSR (`generateMetadata`, Server Components, Blade `<head>`).
   - **`schema`**: Fix exact `jsonPath` violations (`required_for_rich_result`, `invalid_enum`, `syntax_error`, broken JSON-LD image URLs); remove deprecated rich results (`HowTo`, `CourseInfo`, `PracticeProblem`, etc.).
   - **AI/GEO & Security Headers:** Add/fix `/public/llms.txt`, 3-tier `robots.txt`, `<main>`/`<article>` landmarks, and security headers (`next.config.ts` / Laravel `SecurityHeadersMiddleware`).
3. **Optimize Core Web Vitals (`seo_cwv_trace`):**
   - Run `seo_cwv_trace(url, device: "mobile", networkThrottle: "slow-4g", cpuSlowdown: 4, measureInp: true)` and patch `lcpBreakdown`, `inpBreakdown`, `clsCulprits`, and `renderBlockingResources`.
4. **Fix Cross-Page Crawl Defects (`seo_crawl_audit`) & Cannibalization Guard:**
   - Run `seo_crawl_audit(startUrl, maxPages: 50, concurrency: 5)` (add `renderJs: true` if SPA) and fix `brokenPages`, `redirectIssues`, `hreflangIssues` (including `html_lang_mismatch` where `<html lang>` disagrees with `hreflang`), `duplicates`, and confirmed `orphanPages` (`isPartialWarning === false`).
   - **Cannibalization Guard:** Before changing any `<title>`, `<h1>`, or meta description, check `duplicates` (and `seo_gsc_audit_issues.cannibalization` if GSC is configured) so a satellite page never steals a primary keyword owned by a pillar page.
5. **Verify Zero Regressions (`seo_compare_audits` / `seo_baseline`):**
   - Re-run `seo_lighthouse_audit(url, noCache: true)` → `targetAuditId` → call `seo_compare_audits(baselineAuditId, targetAuditId)`.
   - Confirm `verdict === "improved"` and `regressedCount === 0` (cap retries at 3 passes). If `.seo-check/baselines/main.json` exists, also run `seo_baseline(action: "diff", auditId: targetAuditId, branch: "main")`.
6. **Export Deliverables (`seo_export_report`):**
   - Export `format: "markdown"` (and `format: "action-plan"` / `format: "sarif"` when requested).

### Grilling During Fixes (Only for Architectural Choices)

If a fix involves an opinionated trade-off (e.g., whether to block AI Training bots like `GPTBot`/`ClaudeBot` in `robots.txt`, or whether to convert a `'use client'` page to a Server Component), grill concisely with `[A]/[B]` options before writing that specific change.
