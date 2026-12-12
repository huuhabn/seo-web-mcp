# Keyword Rank Tracking & SEO Article Writing (`v1.7.0`)

`seo-web-mcp` v1.7.0 closes the loop between **rank diagnostics**, **competitor SERP research**, and **WordPress draft publishing**:

## 1. Keyword Rank Tracking (`seo_rank_check` / `seo_rank_report`)

### CLI Examples

```bash
# Dry-run credit estimate before querying Live SERP
seo-web rank check ecocoir.vn --keywords "coco coir mat,coir erosion control" --dry-run

# Live SERP check (Serper / SerpApi / DataForSEO) with competitor Share of Voice
seo-web rank check ecocoir.vn --keywords "coco coir mat,coir erosion control" --country us --lang en --competitors "competitor1.com,competitor2.com"

# Free GSC mode (auto-fetches top queries, 28d delta, cannibalization)
seo-web rank check ecocoir.vn --provider gsc

# Trend report & Striking Distance (positions 4-20)
seo-web rank diff ecocoir.vn --days 28

# Embed rank opportunities into ACTION-PLAN.md
seo-web export aud_20260401_abc123 --format action-plan --rank-report rank-report.json
```

### Honest Reporting Guarantees
- `gscAvgPosition` (impression-weighted average) and `liveSerpPosition` (instantaneous rank for a specific `gl/hl/location/device`) are always reported separately.
- HTTP `402` / `429` / timeout errors are recorded in `runtimeErrors` and never misreported as `position: null`.

## 2. Multi-Language SEO Article Writing (`seo_content_brief` / `seo_content_score`)

1. **Research (`/seo-write` or `seo_content_brief`):** Analyzes Top 5–10 SERP competitors (via Live SERP API or Puppeteer fallback with strict `/sorry/` CAPTCHA stop), auto-detects `<link rel="alternate" hreflang="...">` on multilingual sites (`isMultilingualSite` + `localizedBriefs`), extracts H1–H3 outlines, target word count, PAA questions, GSC related queries, and language-scoped sitemap internal link candidates.
2. **Score (`seo_content_score`):** Validates title/meta length, H1/H2 hierarchy, keyword density (warns on >2.5% stuffing), internal links, image `alt` text, CJK + Latin word counts, and `Article`/`FAQPage` JSON-LD with `inLanguage` (blocking retired schemas like `HowTo`).
3. **Publish Draft:** Pushes the approved article(s) to WordPress with `status: "draft"` via `seo_wp_rest`.

```bash
# Discover trending news topics for a category (Serper News / Google News RSS / GSC rising)
seo-web content trends "coco coir" --url https://ecocoir.vn --country vn --lang vi --category tin-tuc

# Intentional editorial brief (e.g. news or case-study with custom angle & category)
seo-web content brief "coco coir export" --url https://ecocoir.vn --type news --angle "Korea B2B demand 2026" --category news

# Multi-language brief (auto-detects hreflang + builds localizedBriefs)
seo-web content brief "coco coir mat" --url https://ecocoir.vn --languages "en:us,ko:kr,vi:vn"

# Score draft with language-aware metrics
seo-web content score ./draft.md --keyword "coco coir mat" --title "Coco Coir Mat Guide" --lang en

# Interactive Terminal UI (TTY) vs JSON for CI/CD pipes
seo-web rank check ecocoir.vn --provider gsc
seo-web rank check ecocoir.vn --provider gsc --json
```

### Example Prompts (`/seo-write` & `/seo-rank`)

- **Trending News Discovery → Draft:** `/seo-write ecocoir.vn` → *"Find trending coco coir news for category `tin-tuc`, let me pick a topic, write in `en/ko/vi`, generate thumbnail + content image, score >=85, and push drafts."*
- **Intentional Angle Article:** `/seo-write ecocoir.vn "coco coir mat" -- angle: highway slope erosion case study for B2B contractors, category: news`
