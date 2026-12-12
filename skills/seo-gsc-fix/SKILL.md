---
name: seo-gsc-fix
description: Zero-friction Google Search Console (GSC) remediation workflow. Just pass a website URL or domain (e.g., `/seo-gsc-fix ecocoir.vn`) — automatically checks GSC credentials, ingests API/CSV defects, verifies live root causes, and grills with crisp A/B/C choices if GSC credentials, Table.csv, or fix targets are missing.
---

# Google Search Console Fix — URL-Only Auto-Start & Grill-to-Decide (`seo-web` v1.6.1)

Just accept a website URL or GSC property (e.g., `ecocoir.vn`, `https://ecocoir.vn`, or `sc-domain:ecocoir.vn`) and automatically verify readiness, pull or inspect indexing & rich-result defects, diagnose live causes, and prepare fixes.

## Phase 0: URL-Only Auto-Start & Readiness Check (Runs Automatically)

1. **Normalize Input:** If nothing was passed, check `GSC_SITE_URL` via `seo_doctor`; only ask for the website URL if both are missing. Normalize bare domains (`ecocoir.vn` → `https://ecocoir.vn`, candidate property `sc-domain:ecocoir.vn`).
2. **Run Preflight + Live Baseline Automatically:**
   - Call `seo_doctor` to inspect `gsc_api` status.
   - If `gsc_api` is `ok`: immediately run `seo_gsc_audit_issues(siteUrl, source: "auto", maxInspectUrls: 30, includeAnalyticsDrops: true)` (respecting daily quota 2,000/day & daily disk cache) + `seo_gsc_sitemaps(action: "list")`.
   - If `gsc_api` is **not configured** and no `Table.csv` path was passed: still run a fast live baseline (`seo_lighthouse_audit` + `seo_crawl_audit` with `maxPages: 30, concurrency: 3`) so the user immediately sees live indexing/canonical/schema risks before being grilled.

---

## Phase 1: Smart Grill-to-Decide Gate (Click-to-Select — Only When Credentials, CSV, or Decisions Are Missing)

Grill with **1–2 crisp choices** using the interactive click-to-select tool (`ask_question` / `AskUserQuestion`, recommended option first; fall back to `[A]/[B]/[C]` text only in plain CLI):

- **Case 1 — GSC API Not Configured & No CSV Provided:**
  > Đã quét nhanh bản live của `<url>`, nhưng chưa có cấu hình GSC API (`GSC_SITE_URL` / Service Account) hoặc file CSV lỗi từ GSC. Bạn chọn cách nạp dữ liệu lỗi:
  > - **[A - Nhanh nhất]** Dán đường dẫn file `Table.csv` xuất từ GSC Web UI (*Pages aren't indexed* hoặc *Invalid items*)
  > - **[B - Khuyên dùng lâu dài]** Dừng để tôi hướng dẫn gắn Service Account (`GOOGLE_APPLICATION_CREDENTIALS`) hoặc chạy `seo-web gsc login`
  > - **[C]** Tiếp tục sửa ngay các lỗi index/canonical/schema phát hiện từ bản crawl live hiện tại
- **Case 2 — Multiple Priority Defect Buckets Found (`notIndexedGroups` + `invalidItemGroups`):**
  Present the grouped summary table (sorted by `totalImpressions` & `severity === "ERROR"`), then grill:
  > Tìm thấy `<N>` nhóm lỗi GSC (ưu tiên P0/P1 theo impressions). Chọn phạm vi xử lý:
  > - **[A - Khuyên dùng]** Chẩn đoán live & sửa tất cả nhóm P0/P1 (1–2 URL mẫu mỗi nhóm để vá template)
  > - **[B]** Chỉ sửa nhóm *"Pages aren't indexed"* trước
  > - **[C]** Chỉ sửa nhóm *"Items are invalid"* (Rich Results) trước
- **Case 3 — WordPress High-Risk Repairs:** Follow the `seo-wp-optimize` Approval Gate before editing `post_content`, Elementor JSON, or creating 301 redirects.

---

## Phase 2–4: Live Root-Cause Verification, Repair & Export (Automatic Once Decided)

1. **Verify Live Sample URLs:**
   - `noindex` / `canonical` / `Crawled - currently not indexed` → `seo_lighthouse_audit(categories: ["seo", "ssr-parity", "onpage-rich"])` + `seo_inspect_issue`.
   - `404` / `redirect` → `seo_crawl_audit` (`linkedFromSample`, `redirectIssues`).
   - `Items are invalid` → `seo_lighthouse_audit(categories: ["onpage-rich"])` + `seo_inspect_issue(auditId, "schema-rich-results")`; flag `deprecated_rich_result` (`HowTo`, `CourseInfo`, etc.) instead of implementing retired schemas.
2. **Apply Fixes & Verify:** Patch Next.js/Laravel codebase or use WordPress MCP / `seo_wp_rest` (always check `cannibalization` ownership before rewriting Titles/H1s so satellites don't compete with pillar pages). Re-run `seo_lighthouse_audit(noCache: true)` and confirm `verdict === "improved"` & `regressedCount === 0` via `seo_compare_audits`. If `sitemap.xml` changed and GSC API has Full access, call `seo_gsc_sitemaps(action: "submit", feedpath)`.
3. **Export Unified Fix Matrix (`seo_export_report`):**
   - Call `seo_export_report(auditId: targetAuditId, format: "action-plan", gscReportPath, includeContent: true)` to generate `ACTION-PLAN.md` with the **GSC Indexing & Invalid Items Fix Matrix**.
4. **Honest Reporting:** Always explicitly state that GSC API cannot press **"Validate Fix"** or force instant re-indexing; instruct the user to click **"Validate Fix"** in GSC Web UI and re-check with `seo_gsc_inspect_urls` after 3–7 days.
