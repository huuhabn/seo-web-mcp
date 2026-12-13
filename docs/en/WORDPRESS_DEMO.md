# Optimizing WordPress SEO with `seo-web` + WordPress MCP

**English** | [Tiếng Việt](../vi/WORDPRESS_DEMO.md) | [Docs Index](./README.md)

Audit, safely update WordPress SEO fields, and verify zero regressions across blogs, Elementor, WooCommerce, and WPML/Polylang sites.

- `seo-web`: Lighthouse 13 + SEO Pro, CWV CDP trace, `sitemap_index.xml` crawl, regression diff, and WordPress REST API fallback (`seo_wp_rest`).
- WordPress MCP (`WordPress/mcp-adapter` + `seo-mcp-abilities.php`): 6 abilities for WP 6.9+ with post revisions, audit log, and cache purging.

---

## 1. Architecture

```text
[AI Agent: Antigravity / Codex / Cursor]
   │
   ├── 1. seo-web (Audit, Trace, Crawl, Verify & WP REST Fallback)
   │      ├── seo_lighthouse_audit  ──> 4 categories + report.html
   │      ├── seo_inspect_issue     ──> DOM patterns, image src, Schema jsonPath
   │      ├── seo_cwv_trace         ──> Hero lazy-load, Elementor CLS, blocking plugins, Lab INP
   │      ├── seo_crawl_audit       ──> sitemap_index.xml duplicates, 404s, redirects, hreflang
   │      ├── seo_wp_rest           ──> REST API fallback for WP < 6.9 (no plugin required)
   │      └── seo_compare_audits    ──> Confirm regressedCount === 0 after cache purge
   │
   └── 2. WordPress MCP (WP 6.9+ Scoped DB Mutations)
          ├── seo-fix/resolve-url      ──> URL / resized -WxH image -> post_id / attachment_id
          ├── seo-fix/update-seo-meta  ──> Yoast / Rank Math / AIOSEO / SEOPress + Revision + Purge
          ├── seo-fix/update-media-alt ──> Updates _wp_attachment_image_alt + Audit Log
          ├── seo-fix/inspect-blocks   ──> Parses Gutenberg blocks & _elementor_data JSON
          ├── seo-fix/upsert-redirect  ──> Redirection / Rank Math 301 rule (Approval Gate)
          └── seo-fix/get-audit-log    ──> Reads recent mutations for rollback
```

---

## 2. Setup

### Option A: WordPress 6.9+ with `WordPress/mcp-adapter` (Recommended)

1. Install and activate `mcp-adapter`:

   ```bash
   wp plugin install mcp-adapter --activate
   ```

2. Copy `wordpress-plugin/seo-mcp-abilities.php` to `wp-content/mu-plugins/`.
3. Create an `seo_agent` user with the Editor role (never Administrator), generate an Application Password under Users → Profile, and export `WP_MCP_AUTH_TOKEN`:

   ```bash
   export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx' | base64)"
   source ~/.zshrc
   curl -i -H "Authorization: $WP_MCP_AUTH_TOKEN" https://your-wp-site.com/wp-json/wp/v2/users/me
   ```

### Option B: WordPress < 6.9 (No Plugin Required — `seo_wp_rest`)

```bash
export WP_SITE_URL="https://your-wp-site.com"
export WP_MCP_AUTH_TOKEN="Basic $(printf '%s' 'seo_agent:xxxx xxxx xxxx xxxx' | base64)"
source ~/.zshrc

seo-web wp resolve https://your-wp-site.com/sample-post/
seo-web wp inspect-blocks 77 --type posts
```

### Build `seo-web` & Connect Agent

```bash
pnpm install && pnpm build && pnpm cli:link
seo-web --version && seo-web doctor
```

- OpenAI Codex (`~/.codex/config.toml`):

  ```toml
  [mcp_servers.seo-check]
  command = "seo-web"
  args = ["serve"]
  env_vars = ["WP_SITE_URL", "WP_MCP_AUTH_TOKEN", "CRUX_API_KEY", "GSC_SITE_URL", "GOOGLE_APPLICATION_CREDENTIALS"]

  # Add for Option A (WP 6.9+ mcp-adapter):
  [mcp_servers.wordpress]
  url = "https://your-wp-site.com/wp-json/mcp/mcp-adapter-default-server"
  env_http_headers = { Authorization = "WP_MCP_AUTH_TOKEN" }
  ```

  Install skills: `seo-web setup codex --scope user --pm pnpm`.

- Google Antigravity: `agy plugin validate --strict . && agy plugin install .`
- Cursor (`~/.cursor/mcp.json`):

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

## 3. Safety Guardrails

| Task | Mode | Behavior |
| :--- | :--- | :--- |
| SEO Title, Meta Description, Canonical (Yoast / Rank Math / AIOSEO / SEOPress) | Auto-Fix | Updates via `seo-fix/update-seo-meta` or `seo_wp_rest`; saves Revision + Audit Log + purges cache. |
| Media Library `alt` (`_wp_attachment_image_alt`) | Auto-Fix | Strips `-WxH` resize suffixes and writes descriptive `alt`. |
| `post_content` HTML, `_elementor_data`, 301 Redirects, Slugs | Approval Gate | Shows Before → After diff table and asks `[A]/[B]/[C]` before executing. |
| Theme PHP, WP Rocket, LiteSpeed, Cloudflare, WooCommerce templates | Read-Only | Outputs checklists in `ACTION-PLAN.md` without touching PHP or cache options. |
| Runtime errors (`score: null`, WAF 403, timeout) | Never Mutate | Isolates under `runtimeErrors` and advises WAF IP whitelisting. |

---

## 4. Usage & Scenarios

```text
/seo-wp-optimize ecocoir.vn
```

1. Blog / Editorial: Fix mobile `<title>` (> 580px), missing meta descriptions, Media Library `alt`, and author/date E-E-A-T signals.
2. WooCommerce Schema: Detect `meta.siteType === "ecommerce"`, pinpoint missing `priceCurrency`, invalid `availability`, HTTP 404 image URLs, and retired schemas (`HowTo`).
3. Elementor + Cache CWV: Pinpoint hero images to exclude from lazy-loading, blocking plugin scripts, and Elementor sections needing fixed `min-height`/`aspect-ratio`.
4. Sitemap & WPML/Polylang Crawl: Separate post duplicates from pagination (`%%page%%`), map 404s to 301 rules (Approval Gate), and audit `hreflang` reciprocity.
5. WordPress + GSC (`/seo-gsc-fix`): Fix `noindex`/canonical/redirects from GSC data and review or rollback mutations via `seo-fix/get-audit-log`.

---

## 5. Quick CLI Commands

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

## 6. Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `seo_compare_audits` reports `unchanged` after DB updates | Stale cache (Cloudflare, LiteSpeed, WP Rocket, Varnish). | Purge CDN/page cache, wait 5–10s, and re-run with `--no-cache`. |
| `score: null` with 403 / timeout | Wordfence, iThemes, or Cloudflare Bot Fight Mode blocking Chromium. | Whitelist your audit IP on the WAF. |
| `image-alt` still fails after Media Library update | Legacy `post_content` or Elementor stores hardcoded `<img alt="">`. | Run `inspect-blocks` to locate the block/widget and approve the diff. |
| `401 Unauthorized` despite valid Application Password | Apache/Nginx strips the `Authorization` header. | Add `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1` to `.htaccess`. |
| `429` / `503` during crawl | Shared hosting PHP worker limits. | Lower `--concurrency 2` and increase `--delay 250`. |
