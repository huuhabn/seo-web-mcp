---
name: seo-rank
description: Zero-friction Keyword Rank Tracking & Striking Distance optimizer. Pass a website URL (e.g., `/seo-rank ecocoir.vn`) — auto-checks GSC + Live SERP (Serper/SerpApi/DataForSEO), computes deltas, AI Overview citations, cannibalization, and competitor Share of Voice.
---

# SEO Rank Tracking — URL-Only Auto-Start & Grill-to-Decide (`seo-web` v1.7.0)

Accept a website domain or URL and immediately surface real keyword rankings, Striking Distance quick wins (positions 4–20), and competitor benchmarks.

## URL-Only Auto-Start & Grill-to-Decide Protocol

### Step 0: Normalize Domain & Auto-Run Preflight (Zero Questions Upfront)

- If no domain/URL was provided, ask **1 question**: *"Nhập domain website cần kiểm tra thứ hạng (vd: `ecocoir.vn`):"*
- Normalize forgivingly (`ecocoir.vn` → `https://ecocoir.vn`) and immediately run:
  1. `seo_doctor()` to inspect `gsc_api` and `serp_api` readiness.
  2. If `gsc_api: ok`, immediately run `seo_rank_check(domain, provider: "gsc", maxKeywords: 25)` and `seo_rank_report(domain, days: 28)` to pull top queries, Striking Distance (4–20), declining keywords, and cannibalization.
  3. If `gsc_api` is not configured and no keywords were provided, run `seo_lighthouse_audit(url, device: "mobile", categories: ["seo"])` to extract candidate keywords from `<title>`, `<h1>`, `<h2>` and detect language (`vi`/`en`).

### Step 1: Grill-to-Decide (Click-to-Select — At Most 1–3 Choices When Missing Info)

Only pause to grill if a real input is missing, using the interactive click-to-select tool (`ask_question` / `AskUserQuestion`, recommended option first; fall back to `[A]/[B]/[C]` text only in plain CLI):
- **No target keyword list yet:**
  > Mình đã rút trích bộ từ khóa ứng viên từ GSC/Title. Bạn muốn: **[A - Khuyên dùng]** Dùng bộ từ khóa tự rút này, **[B]** Dán danh sách từ khóa mục tiêu của bạn, hay **[C]** Chỉ định file `keywords.txt`?
- **Market / Competitor scope:**
  > Chọn thị trường & đối thủ kiểm tra: **[A - Khuyên dùng]** `VN (vi)` (hoặc `US (en)` nếu site xuất khẩu), **[B]** Thêm 1–3 domain đối thủ để đo Share of Voice Top 10?
- **Missing Live SERP key (`serp_api: warn`) when user wants Competitor / AI Overview tracking:**
  > Chưa cài `SERPER_API_KEY`. Bạn muốn: **[A - Khuyên dùng]** Tiếp tục với dữ liệu GSC miễn phí, hay **[B]** Hướng dẫn gắn `SERPER_API_KEY` (miễn phí 2.500 query) để soi Top 10 đối thủ & AI Overview?

### Step 2: Actionable Handoff (Close the Loop)

For the top 3 **Striking Distance (positions 4–15)** or **Declining** keywords:
- Propose running `seo_content_brief` / `/seo-write` to upgrade content depth, OR `seo_lighthouse_audit` + `seo_compare_audits` against the Top 1–3 competitor URL to pinpoint Title, Schema, CWV, or E-E-A-T gaps.

## Honest Reporting Rules

- Never mix `gscAvgPosition` (impression-weighted average across locations/devices) with `liveSerpPosition` (instantaneous rank at a specific `gl/hl/location/device`). Always display them in separate columns.
- Never report HTTP 402/429/timeout API failures as `position: null` (out of Top 100); surface them under `runtimeErrors`.
- Always respect `dryRun: true` credit estimation before running large keyword batches.
