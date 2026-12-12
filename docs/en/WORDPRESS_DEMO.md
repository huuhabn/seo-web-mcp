# Hands-On Demo Guide: Optimizing WordPress SEO with `seo-web` + WordPress MCP 

**English** | [Tiếng Việt](../vi/WORDPRESS_DEMO.md) | [Docs Index](./README.md)

Complete workflow for **auditing, safely repairing WordPress Database SEO fields, and verifying zero regressions** across Blogs, News sites, Elementor landing pages, WooCommerce stores, and WPML/Polylang multilingual sites by pairing:

- **`seo-web` (`seo-web-mcp` — "Eyes"):** Lighthouse 13 + SEO Pro (`ssr-parity`, `onpage-rich`, `media-optimization`, `ai-geo`, 2026 Schema, E-E-A-T, Security Headers), Core Web Vitals CDP Trace (LCP, CLS & Lab INP), `sitemap_index.xml` crawl, regression comparison, and built-in **WordPress REST API fallback (`seo_wp_rest`)**.
- **WordPress MCP (`WordPress/mcp-adapter` + `seo-check-abilities.php` — "Hands"):** 6 hardened abilities for WP 6.9+ (`resolve-url`, `update-seo-meta`, `update-media-alt`, `upsert-redirect`, `inspect-blocks`, `get-audit-log`), automatic Post Revisions, Audit Log for rollbacks, and automatic cache purging (WordPress core, LiteSpeed, WP Rocket, W3TC).

---

## 1. Architecture on WordPress

```text
[AI Agent: Antigravity / Codex / Cursor]
   │
   ├── 1. seo-web (Audit, Trace, Crawl, Verify & WP REST Fallback)
   │      ├── seo_lighthouse_audit  ──> 4 categories + full 6-category report.html
   │      ├── seo_inspect_issue     ──> Grouped DOM patterns, image src, Schema jsonPath
   │      ├── seo_cwv_trace         ──> Hero loading="lazy", Elementor CLS, blocking plugins, Lab INP
   │      ├── seo_crawl_audit       ──> sitemap_index.xml duplicates, 404s, redirects, WPML/Polylang hreflang
   │      ├── seo_wp_rest           ──> REST API fallback for WP < 6.9 (no plugin required)
   │      └── seo_compare_audits    ──> Confirms verdict === "improved" & regressedCount === 0 after cache purge
   │
   └── 2. WordPress MCP (WP 6.9+ Scoped DB Mutations via seo-check-abilities.php)
          ├── seo-fix/resolve-url      ──> URL / resized -WxH image -> post_id / attachment_id
          ├── seo-fix/update-seo-meta  ──> Yoast / Rank Math / AIOSEO / SEOPress + Revision + Audit Log + Purge
          ├── seo-fix/update-media-alt ──> Updates _wp_attachment_image_alt + Audit Log
          ├── seo-fix/inspect-blocks   ──> Parses Gutenberg blocks & _elementor_data JSON
          ├── seo-fix/upsert-redirect  ──> Redirection / Rank Math 301 rule (Approval Gate required)
          └── seo-fix/get-audit-log    ──> Reads recent mutations for governance & rollback
```

---

## 2. 5-Minute WordPress Setup

### Option A: WordPress 6.9+ with Official `WordPress/mcp-adapter` (Recommended)

1. Install and activate `mcp-adapter`:

   ```bash
   wp plugin install mcp-adapter --activate
   ```

2. Copy `wordpress-plugin/seo-check-abilities.php` into `wp-content/mu-plugins/` on your WordPress server.
   *(Enforces `edit_posts` on `/wp-json/mcp/`, supports Yoast SEO, Rank Math, AIOSEO, and SEOPress, saves Post Revisions, records an audit log, strips `-WxH` thumbnail suffixes, and purges caches.)*

3. Create a dedicated **`seo_agent`** user with the **Editor** role (never Administrator), generate an **Application Password** under **Users → Profile**, and export the Basic Auth token in `~/.zshrc`:

   ```bash
   export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx' | base64)"
   source ~/.zshrc

   # Verify HTTP 200 authentication
   curl -i -H "Authorization: $WP_MCP_AUTH_TOKEN" https://your-wp-site.com/wp-json/wp/v2/users/me
   ```

### Option B: WordPress < 6.9 (Zero WordPress Plugin Required — `seo_wp_rest`)

Simply export `WP_SITE_URL` and `WP_MCP_AUTH_TOKEN` (or `WP_USERNAME` + `WP_APP_PASSWORD`) and use `seo_wp_rest` directly:

```bash
export WP_SITE_URL="https://your-wp-site.com"
export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx' | base64)"
source ~/.zshrc

seo-web wp resolve https://your-wp-site.com/sample-post/
seo-web wp inspect-blocks 77 --type posts
```

### Build `seo-web` & Configure Your AI Agent

```bash
pnpm install && pnpm build && pnpm cli:link
seo-web --version && seo-web doctor
```

- **OpenAI Codex (`~/.codex/config.toml`):**

  ```toml
  [mcp_servers.seo-check]
  command = "seo-web"
  args = ["serve"]
  env_vars = ["WP_SITE_URL", "WP_MCP_AUTH_TOKEN", "CRUX_API_KEY", "GSC_SITE_URL", "GOOGLE_APPLICATION_CREDENTIALS"]

  # Add this block when using Option A (WP 6.9+ mcp-adapter):
  [mcp_servers.wordpress]
  url = "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server"
  env_http_headers = { Authorization = "WP_MCP_AUTH_TOKEN" }
  ```

  Then install all 4 bundled skills: `seo-web setup codex --scope user --pm pnpm`.

- **Google Antigravity:** `agy plugin validate --strict . && agy plugin install .`
- **Cursor (`.cursor/mcp.json`):**

  ```json
  {
    "mcpServers": {
      "seo-check": { "command": "seo-web", "args": ["serve"] },
      "wordpress": {
        "url": "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server",
        "headers": { "Authorization": "${env:WP_MCP_AUTH_TOKEN}" }
      }
    }
  }
  ```

---

## 3. Safety Guardrails (Auto-Fix vs Approval Gate)

| WordPress SEO Task | Default Mode | Agent Behavior |
| :--- | :--- | :--- |
| SEO Title, Meta Description, Canonical (Yoast / Rank Math / AIOSEO / SEOPress) | **Auto-Fix** | Updates via `seo-fix/update-seo-meta` or `seo_wp_rest`; saves Revision + Audit Log + purges cache. |
| Media Library image `alt` text (`_wp_attachment_image_alt`) | **Auto-Fix** | Auto-strips `-WxH` resize suffixes and writes descriptive `alt` without breaking layouts. |
| Hardcoded `post_content` HTML, `_elementor_data` widgets, 301 Redirects, Slug changes | **Approval Gate (Grill)** | Presents a concise Before → After Diff Table and asks `[A]/[B]/[C]` confirmation before executing. |
| Theme PHP, WP Rocket, LiteSpeed Cache, Cloudflare, WooCommerce Schema templates | **Read-Only Plan** | Never touches PHP/cache options; outputs exact admin checklists in `ACTION-PLAN.md`. |
| Runtime errors (`score: null`, WAF/Wordfence 403, timeout) | **Never Mutate DB** | Isolates under `runtimeErrors` and advises WAF IP whitelisting. |

---

## 4. Zero-Friction Usage & 5 Demo Scenarios

### Simplest Trigger (URL-Only Auto-Start & Grill-to-Decide)

Just type:

```text
/seo-wp-optimize ecocoir.vn
```

The agent automatically runs Lighthouse + SEO Pro, inspects critical defects, traces CWV, crawls the sitemap safely (`concurrency: 3, delayMs: 200`), detects whether WordPress MCP / `seo_wp_rest` is ready, auto-fixes safe metadata/alt if connected, and concisely grills you with `[A]/[B]/[C]` choices for multilingual scope (`/` vs `/vi/`), missing credentials, or high-risk diffs.

### 5 Core Scenarios

1. **Blog / Editorial Optimization:** Fix mobile `<title>` (> 580px), missing meta descriptions, Media Library `alt` text, and publisher E-E-A-T signals (author/date), then verify with `seo_compare_audits`.
2. **WooCommerce 2026 Schema Rich Results:** Detect `meta.siteType === "ecommerce"`, pinpoint missing `priceCurrency` / invalid `availability` enums / HTTP 404 image URLs via `schema-rich-results`, and flag retired schemas (`HowTo`, `FAQPage` SERP restriction).
3. **Elementor + WP Rocket / LiteSpeed CWV:** Use `seo_cwv_trace --inp` to pinpoint hero images to exclude from Lazy Load, blocking plugin scripts (`/wp-content/plugins/...`), and Elementor sections requiring fixed `min-height`/`aspect-ratio`.
4. **Site-Wide `sitemap_index.xml` & WPML / Polylang Crawl:** Separate individual duplicate posts from archive pagination templates (`%%page%%`), map 404 `linkedFromSample` to single-hop 301 rules (Approval Gate), and audit `hreflang` self-references & return links.
5. **WordPress + Google Search Console API (`/seo-gsc-fix`):** Pair GSC *"Pages aren't indexed"* and WooCommerce *"Items are invalid"* with live audits, fix `noindex`/canonical/redirects safely, and review or rollback mutations anytime via `seo-fix/get-audit-log`.

---

## 5. Quick CLI Commands for WordPress

```bash
seo-web doctor
seo-web audit https://my-wp-site.com/ --device mobile --categories "seo,ssr-parity,onpage-rich,ai-geo"
seo-web inspect <auditId> schema-rich-results
seo-web inspect <auditId> media-optimization
seo-web cwv https://my-wp-site.com/ --network slow-4g --cpu 4 --inp --max-lcp 2500
seo-web crawl https://my-wp-site.com/ --sitemap https://my-wp-site.com/sitemap_index.xml --max-pages 50 --concurrency 3 --delay 200
seo-web wp resolve https://my-wp-site.com/sample-post/
seo-web wp inspect-blocks 77 --type posts
seo-web export <auditId> --format action-plan -o WP-ACTION-PLAN.md
```

---

## 6. WordPress Troubleshooting

| Symptom | Common Cause | Quick Fix |
| :--- | :--- | :--- |
| `seo_compare_audits` reports `unchanged` after DB updates | Stale cache at Cloudflare, LiteSpeed, WP Rocket, EasyWP, or Varnish. | Purge CDN/page cache, wait 5–10s, and re-run with `noCache: true` (`--no-cache`). |
| `score: null` with 403 / timeout in `runtimeErrors` | Wordfence, iThemes Security, or Cloudflare Bot Fight Mode blocking headless Chromium. | Whitelist your audit IP on the WAF; never edit WordPress DB for `score: null` errors. |
| `image-alt` still fails after Media Library update | Legacy `post_content` or Elementor widget stores hardcoded `<img alt="">`. | Run `inspect-blocks` to locate the exact block/widget and approve the diff. |
| `401 Unauthorized` on REST / MCP despite valid Application Password | Apache/Nginx strips the `Authorization` header. | Add `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1` to `.htaccess`. |
| `429` / `503` during `seo_crawl_audit` | Shared hosting PHP worker limits. | Lower `--concurrency 2` and increase `--delay 250`. |
