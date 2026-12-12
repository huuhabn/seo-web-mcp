---
name: seo-audit
description: Zero-friction read-only SEO audit. Just pass a website URL (e.g., `/seo-audit ecocoir.vn`) — automatically runs Lighthouse 13 + SEO Pro, CWV CDP trace, sitemap crawl, and exports a P0-P3 Action Plan; concisely grills the user only if scope or follow-up decisions are needed.
---

# SEO Audit — URL-Only Auto-Start & Grill-to-Decide (`seo-web` v1.6.1)

Just accept a website address and run a complete, non-destructive SEO assessment automatically. Never ask upfront configuration questions that have safe defaults.

## URL-Only Auto-Start & Grill-to-Decide Protocol

### Step 0: Normalize URL & Auto-Run Immediately (Zero Questions Upfront)

- If no URL was provided at all, grill with **1 question**: *"Nhập địa chỉ website cần kiểm tra (vd: `https://ecocoir.vn` hoặc `http://localhost:3000`):"*
- Otherwise normalize forgivingly (`ecocoir.vn` / `https:ecocoir.vn` → `https://ecocoir.vn`; `localhost:3000` → `http://localhost:3000`) and run Steps 1–4 automatically with safe defaults.

### Automatic Execution Pipeline (Strictly Read-Only)

1. **Baseline Page Audit (`seo_lighthouse_audit`):**
   - Run `seo_lighthouse_audit(url, device: "mobile", mode: "navigation", categories: ["seo", "ssr-parity", "onpage-rich", "ai-geo"])`.
   - Record `auditId`, `meta.siteType`, `meta.httpStatus`, `meta.redirectHops`, `scores`, prioritized `issues`, and `runtimeErrors`.
2. **Drill-Down Top Critical Issues (`seo_inspect_issue`):**
   - Automatically inspect the top 2–3 `inspectable: true` critical issues (`image-alt`, `schema-rich-results`, `media-optimization`, `ssr-meta-parity`, `heading-hierarchy`) using `groupByPattern: true`. Never read raw `report.json`.
3. **Core Web Vitals Trace (`seo_cwv_trace`):**
   - Run `seo_cwv_trace(url, device: "mobile", networkThrottle: "slow-4g", cpuSlowdown: 4, measureInp: true)`. (Enable `includeCrux: true` automatically if `seo_doctor` shows `crux_api_key: ok` and URL is public HTTPS.)
4. **Safe Site-Wide Crawl (`seo_crawl_audit`):**
   - Run `seo_crawl_audit(startUrl, maxPages: 40, concurrency: 3, delayMs: 150)` on public sites (or `concurrency: 6, delayMs: 0` on `localhost`).
5. **Export Prioritized Plan (`seo_export_report`):**
   - Export `seo_export_report(auditId, format: "action-plan", includeContent: true)`.

### When to Grill the User (After Delivering Real Findings — Click-to-Select)

After showing the compact summary & `ACTION-PLAN.md`, grill with **at most 1–2 concise choices** using the interactive click-to-select tool (`ask_question` / `AskUserQuestion`, recommended option first; fall back to `[A]/[B]/[C]` text only in plain CLI) when a real decision is open:

- **Multilingual / Multi-Template Site Detected (e.g., `/` and `/vi/`):**
  > Phát hiện site đa ngôn ngữ (`/` và `/vi/`). Bạn muốn: **[A - Khuyên dùng]** Audit thêm trang ngôn ngữ còn lại + kiểm tra đối xứng `hreflang`, **[B]** Dừng ở báo cáo hiện tại?
- **Next Action Handoff (based on detected stack):**
  > Phát hiện nền tảng là **<WordPress / Next.js / Laravel>**. Bước tiếp theo: **[A - Khuyên dùng]** Chuyển sang sửa tự động (`/seo-wp-optimize` hoặc `/seo-optimize`), **[B]** Xuất thêm báo cáo `SARIF` / `Markdown` cho PR, **[C]** Chỉ giữ `ACTION-PLAN.md`?
- **WAF / Runtime Error (`score: null`):** Never treat as `0`; grill: *"Trang bị chặn bởi WAF/timeout (`score: null`). Bạn muốn **[A]** Thử lại sau khi whitelist IP (`noCache: true`), hay **[B]** Xuất báo cáo với dữ liệu hiện có?"*

## Honest Reporting Rules

- Separate `null` runtime errors from SEO failures; respect `isPartialWarning` on `orphanPages`.
- Treat 0–100 scores as triage heuristics, not official Google ranking signals.
- Never recommend retired Google rich results (`HowTo`, `SpecialAnnouncement`, `CourseInfo`, `EstimatedSalary`, `LearningVideo`, `VehicleListing`, `ClaimReview`, `PracticeProblem`), and note `FAQPage` SERP restriction.
- Always report AI crawler policies across 3 tiers (**Search**, **User-triggered**, **Training**) and label `/llms.txt` / `WebMCP` / `Content-Signal` as draft standards.
