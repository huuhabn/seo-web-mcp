# Keyword Rank Tracking & SEO Article Writing

`seo-web-mcp` connects rank diagnostics, SERP competitor research, and WordPress draft publishing.

## 1. Keyword Rank Tracking (`seo_rank_check` / `seo_rank_report`)

```bash
# Dry-run credit estimate before querying Live SERP
seo-web rank check ecocoir.vn --keywords "coco coir mat,coir erosion control" --dry-run

# Live SERP check (Serper / SerpApi / DataForSEO) with competitors
seo-web rank check ecocoir.vn --keywords "coco coir mat,coir erosion control" --country us --lang en --competitors "competitor1.com,competitor2.com"

# Free GSC mode (top queries, 28d delta, cannibalization)
seo-web rank check ecocoir.vn --provider gsc

# Trend report & Striking Distance (positions 4-20)
seo-web rank diff ecocoir.vn --days 28

# Embed rank opportunities into ACTION-PLAN.md
seo-web export aud_20260401_abc123 --format action-plan --rank-report rank-report.json
```

Reporting guarantees:
- `gscAvgPosition` and `liveSerpPosition` are always reported separately.
- HTTP `402`, `429`, and timeouts go into `runtimeErrors` and are never reported as `position: null`.

## 2. Multi-Language SEO Writing (`seo_content_brief` / `seo_content_score`)

1. Research (`/seo-write` or `seo_content_brief`): Analyzes Top 5–10 SERP competitors (Live SERP API or Puppeteer fallback with `/sorry/` CAPTCHA stop), detects `hreflang` alternates (`isMultilingualSite` + `localizedBriefs`), and extracts H1–H3 outlines, target word count, PAA, GSC queries, and language-scoped internal links.
2. Score (`seo_content_score`): Checks title/meta length, heading hierarchy, keyword density (>2.5% stuffing warning), internal links, image `alt` text, CJK/Latin word counts, and `Article`/`FAQPage` JSON-LD with `inLanguage` (blocking retired schemas like `HowTo`).
3. Publish draft: Pushes approved articles to WordPress with `status: "draft"` via `seo_wp_rest`.

```bash
# Trending news topics for a category
seo-web content trends "coco coir" --url https://ecocoir.vn --country vn --lang vi --category tin-tuc

# Editorial brief with custom angle and category
seo-web content brief "coco coir export" --url https://ecocoir.vn --type news --angle "Korea B2B demand 2026" --category news

# Multi-language brief (auto-detects hreflang)
seo-web content brief "coco coir mat" --url https://ecocoir.vn --languages "en:us,ko:kr,vi:vn"

# Score draft
seo-web content score ./draft.md --keyword "coco coir mat" --title "Coco Coir Mat Guide" --lang en

# TTY output vs JSON for CI/CD
seo-web rank check ecocoir.vn --provider gsc
seo-web rank check ecocoir.vn --provider gsc --json
```

### Example Prompts (`/seo-write` & `/seo-rank`)

- Trending news to draft: `/seo-write ecocoir.vn` — "Find trending coco coir news for `tin-tuc`, let me pick a topic, write in `en/ko/vi`, generate images, score >=85, and push drafts."
- Custom angle article: `/seo-write ecocoir.vn "coco coir mat" -- angle: highway slope erosion case study for B2B contractors, category: news`
