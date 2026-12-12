---
name: seo-write
description: Agent-Native SEO Article Writer & WordPress Draft Publisher. Pass a keyword or topic (e.g., `/seo-write "coco coir mat"` or `/seo-write ecocoir.vn "coco coir mat"`) — auto-builds a SERP competitor brief, detects multilingual hreflang sites, writes E-E-A-T/AI-GEO content, scores it with seo_content_score, and pushes WordPress drafts via seo_wp_rest.
---

# SEO Article Writer — Brief → Write → Score → WordPress Draft (`seo-web` v1.7.0)

Build research-backed, E-E-A-T and AI/GEO-ready articles and push them safely as WordPress **drafts** (never auto-publish without user approval).

## Auto-Start & Grill-to-Decide Protocol

### Step 0: Auto-Research Immediately (`seo_content_trends` / `seo_content_brief`)

- If no keyword/topic was provided, ask **1 question**: *"Enter the primary keyword, article topic, or news trend seed (include a domain to auto-suggest internal links):"*
- **Trending / News Discovery Mode (when user asks to find trends for `news` / `tin-tuc`):**
  1. Immediately call `seo_content_trends(topic, url?, country, lang, category)` to pull timely topics from Serper News / Google News RSS / GSC rising queries.
  2. Present the top trending angles via `ask_question` (`(Recommended)` first) so the user can click which story to write.
- **Brief Building (`seo_content_brief`):**
  - Immediately call `seo_content_brief(keyword, url?, country, lang, articleType?, angle?, category?)`:
    - Uses `SERPER_API_KEY` / `SERPAPI_KEY` / `DATAFORSEO_AUTH` if configured, or falls back to Puppeteer Google Search (stops cleanly on `/sorry/` CAPTCHA without bypassing).
    - Extracts competitor H1–H3 outlines, median/recommended word count, PAA questions, semantic terms, GSC related queries, and internal link candidates from sitemap.
- If Puppeteer hits CAPTCHA and no competitor URLs are available, grill with **1 choice**: **[A]** Paste 1–3 competitor URLs (`competitorUrls`), **[B]** Proceed using GSC + internal site context only, **[C]** Configure `SERPER_API_KEY`.

### Step 1: Grill-to-Decide (Click-to-Select — At Most 1–2 Choices)

Before drafting, ask concisely only if ambiguous using the interactive click-to-select tool (`ask_question` / `AskUserQuestion`, recommended option first; fall back to `[A]/[B]/[C]` text only in plain CLI):
- **Multilingual Site Detected (`isMultilingualSite: true`):**
  Read the exact `detectedLanguages` array returned by `seo_content_brief` (e.g., `en`, `ko`, `vi` — never hardcode or assume only 2 languages). Then grill with:
  > Multilingual site detected (**`<list all detectedLanguages>`**). How would you like to proceed? **(Recommended)** Write & score all `<N>` languages in parallel (using `localizedBriefs` per market, language-scoped internal links, `inLanguage` JSON-LD, and `<N>` linked `hreflang`/Polylang/WPML WordPress drafts) | Write primary language only | Write primary language first, then localize naturally into the remaining languages.
- **Angle & Target Audience:** Confirm search intent (`informational` / `commercial` / `transactional`), tone, and target market (`vi` / `en`).
- **WordPress Target & Categories (Draft Publishing):** Always pass `siteUrl` directly from the prompt's URL (do **not** require `WP_SITE_URL` in `.env` when URL is already known). Check WordPress MCP (`mcp-adapter-discover-abilities`) first, or `seo_wp_rest` (requires `WP_MCP_AUTH_TOKEN` or `WP_USERNAME` + `WP_APP_PASSWORD`). Fetch existing WordPress categories via `seo-fix/list-categories` (or `seo_wp_rest(action: "list-categories")`), recommend the best matching category (or let the user pick/enter one), and ask whether to push the finished article(s) as WordPress **`draft`** after scoring.

### Step 2: Visuals, Draft & Self-Verify (`seo_content_score`)

1. **Generate Thumbnail & Content Images (when `image-generator` is available):**
   - Generate a 16:9 featured thumbnail and 1–2 relevant in-content images with descriptive, localized `alt` text (no watermarks/text clutter).
   - Always save/move the generated image files directly into `.seo-check/drafts/<domain-or-topic>/images/` (never leave `.seo-check` drafts referencing `.gemini/antigravity/brain/...` paths).
2. **Write & Save the Full Article** following the `seo_content_brief` outline:
   - Save each language draft as `.md` under `.seo-check/drafts/<domain-or-topic>/<lang>-<slug>.md` (referencing `./images/...`).
   - Compelling SEO Title (35–65 chars, primary keyword included) & Meta Description (110–165 chars).
   - Key Takeaways / TL;DR box near the top for AI/GEO citability.
   - Clean H2/H3 hierarchy, structured comparison table or checklist, natural keyword usage (0.8%–2.0%, no stuffing), internal links from `internalLinkCandidates`, and an FAQ section answering PAA questions.
   - **Source Citations (`requireSources: true` for news, stats, or regulations):** Cite verifiable primary sources (official portals, regulations, or industry reports) with external links — never invent statistics or dates.
   - Valid `Article` / `NewsArticle` (and optional `FAQPage`) JSON-LD — never use retired schemas (`HowTo`, `SpecialAnnouncement`, `ClaimReview`).
3. **Run `seo_content_score`** (`keyword`, `lang`, `title`, `metaDescription`, `content`, `targetWordCount`, `paaQuestions`, `requireSources`, `jsonLd`).
4. **Iterate:** If `score < 85`, apply the returned `fixes` and re-score until `score >= 85` (Grade A/B).

### Step 3: Push WordPress Draft & Approval-Gated Publish

- Once `score >= 85` and the user confirms:
  1. Upload generated thumbnail and content images via `seo-fix/upload-media` (or `seo_wp_rest(action: "upload-media")`) to get `attachmentId` and `sourceUrl`.
  2. Replace local image paths in the article with the uploaded `sourceUrl`s, then call `seo-fix/create-draft` (or `seo_wp_rest(action: "create-draft")`) with **`status: "draft"`**, assigning **Rank Math / Yoast SEO metadata** (`seoTitle`, `metaDesc`, `focusKeyword`, `seoPlugin`) and category (`categoryIds` / `categories`). Never `"publish"` automatically.
- Report the final `seo_content_score`, WordPress `postId` / edit link, and use the interactive click-to-select tool (`ask_question` / `AskUserQuestion`) to ask:
  > Draft(s) created and scored >=85/100. Would you like to publish now?
  > - **(Recommended)** Keep as `draft` to review in WP Admin first
  > - Publish approved draft(s) live now (`seo-fix/publish-draft` / `seo_wp_rest(action: "publish-draft", confirmPublish: true)`)
