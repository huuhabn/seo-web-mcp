# Optimizing Next.js SEO with `seo-web`

**English** | [Tiếng Việt](../vi/NEXTJS_DEMO.md) | [Docs Index](./README.md)

Audit, inspect, patch, verify, and export CI/CD reports for Next.js (App Router / Pages Router + TypeScript) projects.

---

## 1. Workflow

```text
[Next.js App (localhost:3000 or Vercel Preview)]
        │
        ▼
[seo-web — Isolated Chromium + Parallel Prefetch]
   ├── 1. seo_lighthouse_audit ──> seo, ssr-parity, onpage-rich, ai-geo + report.html
   ├── 2. seo_inspect_issue    ──> dom (semanticClasses), ssr-diff, schema jsonPath
   ├── 3. seo_cwv_trace        ──> 4-phase LCP, CLS, Lab INP (--inp), render-blocking
   ├── 4. seo_crawl_audit      ──> app/sitemap.ts duplicates, 404s, redirects, hreflang
   ├── 5. seo_compare_audits   ──> Confirm regressedCount === 0 (or seo_baseline diff)
   └── 6. seo_export_report    ──> SARIF 2.1.0, Markdown checklist & ACTION-PLAN.md
```

---

## 2. Setup

### Build & Link `seo-web`

```bash
pnpm install && pnpm build && pnpm cli:link
seo-web --version && seo-web doctor
```

### Run Next.js in Production Mode

Always audit a production build (`next build && next start`) instead of `next dev` when checking `ssr-parity` and `seo_cwv_trace`. `next dev` skips minification, compiles on demand, and injects HMR scripts.

```bash
pnpm build && PORT=3000 pnpm start
```

### Connect AI Agent

- Antigravity: `agy plugin validate --strict . && agy plugin install .` → `/seo-optimize localhost:3000`
- Codex: `seo-web setup codex --scope project --pm pnpm` → `$seo-optimize localhost:3000`
- Cursor (`~/.cursor/mcp.json`): Point `seo-check` to `"command": "seo-web", "args": ["serve"]`

---

## 3. Common Next.js Scenarios

### 1. SSR/CSR Parity (`'use client'` Hiding Metadata)

When a page uses `'use client'` + `useEffect`, raw SSR HTML returns `<title>Loading...</title>` without meta tags or JSON-LD.

Run `/seo-optimize http://localhost:3000/products/widget-x` to refactor to a Server Component:

```tsx
import type { Metadata } from "next";
import { getProductBySlug } from "@/lib/products";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  const url = `https://example.com/products/${product.slug}`;

  return {
    title: product.seoTitle, // Keep <= 580px (~55 chars)
    description: product.seoDescription, // ~140-155 chars
    alternates: { canonical: url },
    openGraph: {
      title: product.seoTitle,
      description: product.seoDescription,
      url,
      images: [{ url: product.ogImageUrl, width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image" },
  };
}
```

### 2. Schema Rich Results, Media & Component Grouping

- `seo_inspect_issue(auditId, "image-alt", groupByPattern: true)` strips Tailwind utilities (`flex`, `px-4`, `md:grid-cols-3`) and surfaces semantic classes (`product-card`) to patch shared components once.
- `schema-rich-results` pinpoints `jsonPath` violations, broken HTTP 404 schema image URLs, and retired types (`HowTo`, `CourseInfo`, `PracticeProblem`).
- `media-optimization` flags hero images with `loading="lazy"`, missing `width`/`height`, and >200KB non-WebP/AVIF assets.

### 3. Core Web Vitals (`seo_cwv_trace --inp`)

- `load-delay`: Add `priority` / `fetchPriority="high"` to the hero `<Image>` and remove `loading="lazy"`.
- `load-duration`: Set responsive `sizes` and enable `images: { formats: ["image/avif", "image/webp"] }` in `next.config.ts`.
- `render-delay` & Lab INP: Move third-party scripts to `next/script` (`afterInteractive` / `lazyOnload`), use `next/font/google` (`display: "swap"`), and split heavy handlers surfaced by `inpBreakdown.worstInteraction`.
- `clsCulprits`: Lock explicit dimensions or `aspect-[16/9]` on containers above `shiftedNodes`.

### 4. Sitemap Crawl, Redirects & `app/robots.ts`

Run `seo-web crawl http://localhost:3000 --max-pages 80 --concurrency 6 --fail-on-issues` to catch 404s, locale + `trailingSlash` redirect chains, duplicate paginated titles, and asymmetric `hreflang`.

```ts
// src/app/robots.ts
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/"] },
      // Tier 1 & 2: AI Search & User-triggered fetchers
      { userAgent: ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "ChatGPT-User", "Claude-User"], allow: "/" },
      // Tier 3: Model-training crawlers (optional disallow)
      { userAgent: ["GPTBot", "ClaudeBot", "Google-Extended"], disallow: "/" },
    ],
    sitemap: "https://example.com/sitemap.xml",
  };
}
```

### 5. Security Headers (`next.config.ts`) & Git Baselines

```ts
// next.config.ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { formats: ["image/avif", "image/webp"] },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
```

---

## 4. Quick CLI Commands

```bash
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web inspect <auditId> ssr-meta-parity
seo-web inspect <auditId> schema-rich-results
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --inp --max-lcp 2500
seo-web crawl http://localhost:3000 --max-pages 80 --concurrency 6 --fail-on-issues
seo-web baseline save <mainAuditId> --branch main
seo-web baseline diff <prAuditId> --branch main --fail-on-regression
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
seo-web export <auditId> --format action-plan -o ACTION-PLAN.md
```

---

## 5. Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `ssr-content-parity` flags thin SSR text | Copy wrapped in slow `<Suspense>` or fetched in Client Component. | Fetch primary H1, summary copy, and links in the Server Component before streaming secondary widgets. |
| `social-open-graph` reports relative `og:image` | Missing `metadataBase` in `src/app/layout.tsx`. | Declare `metadataBase: new URL("https://example.com")` in root `layout.tsx`. |
| High TTFB & LCP on `localhost:3000` | Auditing `next dev` instead of production build. | Run `pnpm build && pnpm start` or audit a Vercel Preview URL. |
| 2-hop redirect chain on localized routes | `next.config.ts` (`trailingSlash`) and `middleware.ts` redirect separately. | Combine locale and trailing-slash normalization into one 301/308 redirect. |
