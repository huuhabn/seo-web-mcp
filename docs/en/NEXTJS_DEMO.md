# Hands-On Demo Guide: Optimizing Next.js SEO with `seo-web` 

**English** | [Tiếng Việt](../vi/NEXTJS_DEMO.md) | [Docs Index](./README.md)

End-to-end **Audit → Inspect → Patch Code → Verify Zero Regressions → Export CI/CD** playbook tailored for **Next.js (App Router / Pages Router + TypeScript)** projects using `seo-web` (`seo-web-mcp` v1.6.1).

---

## 1. Next.js Workflow Architecture

```text
[Next.js App (localhost:3000 or Vercel Preview)]
        │
        ▼
[seo-web v1.6.1 — Isolated Chromium + Parallel Prefetch]
   ├── 1. seo_lighthouse_audit ──> Scores seo, ssr-parity, onpage-rich, ai-geo + full 6-category report.html
   ├── 2. seo_inspect_issue    ──> dom (Tailwind-filtered semanticClasses), ssr-diff, schema jsonPath
   ├── 3. seo_cwv_trace        ──> 4-phase LCP (next/image), CLS (next/font), Lab INP (--inp), render-blocking
   ├── 4. seo_crawl_audit      ──> Crawls app/sitemap.ts for duplicate dynamic titles, 404s, redirects, hreflang
   ├── 5. seo_compare_audits   ──> Confirms verdict === "improved" & regressedCount === 0 (or seo_baseline diff)
   └── 6. seo_export_report    ──> SARIF 2.1.0 (src/app/layout.tsx), Markdown PR Checklist & ACTION-PLAN.md
```

---

## 2. 3-Minute Next.js Demo Setup

### Step 1: Build & Link `seo-web`

```bash
pnpm install && pnpm build && pnpm cli:link
# (or with pnpm v10+: pnpm add -g link:.)

seo-web --version && seo-web doctor
```

### Step 2: Run Next.js in Production Mode (Recommended)

> **Important:** Always run a production build (`next build && next start`) rather than `next dev` when checking `ssr-parity` and `seo_cwv_trace`. `next dev` disables minification, compiles routes on demand (skewing TTFB/LCP), and injects HMR scripts.

```bash
pnpm build && PORT=3000 pnpm start
```

### Step 3: Connect Your AI Coding Agent

- **Google Antigravity:** `agy plugin validate --strict . && agy plugin install .` → run `/seo-optimize localhost:3000` or `/seo-audit localhost:3000`.
- **OpenAI Codex:** `seo-web setup codex --scope project --pm pnpm` → run `$seo-optimize localhost:3000`.
- **Cursor (`~/.cursor/mcp.json`):**

  ```json
  {
    "mcpServers": {
      "seo-check": {
        "command": "seo-web",
        "args": ["serve"]
      }
    }
  }
  ```

---

## 3. 5 Hands-On Next.js Demo Scenarios

### Demo 1: Fixing SSR/CSR Parity (`'use client'` Hiding SEO Metadata)

**Problem:** A product or blog page uses `'use client'` + `useEffect`, so raw SSR HTML returns `<title>Loading...</title>`, no meta description, no `<h1>`, and client-only JSON-LD.

**Quick Run:** `/seo-optimize http://localhost:3000/products/widget-x`

**Clean Server Component Pattern (`src/app/products/[slug]/page.tsx`):**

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

### Demo 2: 2026 Schema Rich Results, Media Optimization & Tailwind Component Grouping

- `seo_inspect_issue(auditId, "image-alt", groupByPattern: true)` automatically strips Tailwind utilities (`flex`, `px-4`, `md:grid-cols-3`) and surfaces semantic classes (`product-card`) and `data-testid`s so the agent patches `ProductCard.tsx` once.
- `schema-rich-results` pinpoints exact `jsonPath` violations (`required_for_rich_result`, `invalid_enum`, broken HTTP 404 schema image URLs) and flags retired Google types (`HowTo`, `CourseInfo`, `PracticeProblem`).
- `media-optimization` flags hero images with `loading="lazy"`, missing `width`/`height`, and >200KB non-WebP/AVIF assets.

### Demo 3: Core Web Vitals (`seo_cwv_trace --inp`) with `next/image`, `next/font` & `next/script`

- **`load-delay`:** Add `priority` / `fetchPriority="high"` to the hero `<Image>` and remove `loading="lazy"`.
- **`load-duration`:** Set responsive `sizes` and enable `images: { formats: ["image/avif", "image/webp"] }` in `next.config.ts`.
- **`render-delay` & Lab INP:** Move third-party scripts to `next/script` (`afterInteractive` / `lazyOnload`), use `next/font/google` (`display: "swap"`), and split heavy React event handlers surfaced by `inpBreakdown.worstInteraction`.
- **`clsCulprits`:** Lock explicit dimensions or `aspect-[16/9]` on containers above `shiftedNodes`.

### Demo 4: Sitemap Crawl, Middleware Redirects, i18n & 3-Tier `app/robots.ts`

Run `seo-web crawl http://localhost:3000 --max-pages 80 --concurrency 6 --fail-on-issues` to catch 404s, locale + `trailingSlash` redirect chains, duplicate paginated titles, and asymmetric `alternates.languages` (`hreflang`).

```ts
// src/app/robots.ts
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/"] },
      // Tier 1 & 2: Allow AI Search & User-triggered fetchers for citations
      { userAgent: ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "ChatGPT-User", "Claude-User"], allow: "/" },
      // Tier 3: Optionally disallow model-training crawlers
      { userAgent: ["GPTBot", "ClaudeBot", "Google-Extended"], disallow: "/" },
    ],
    sitemap: "https://example.com/sitemap.xml",
  };
}
```

### Demo 5: Security Headers (`next.config.ts`), Git Branch Baselines & GSC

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

## 4. Quick CLI Commands for Next.js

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

## 5. Next.js Troubleshooting

| Symptom | Root Cause in Next.js | Fix |
| :--- | :--- | :--- |
| `ssr-content-parity` flags thin SSR text despite Server Components | Core copy wrapped inside slow `<Suspense>` streaming or fetched in a child Client Component. | Fetch primary H1, summary copy, and navigation links directly in the Server Component before streaming secondary widgets. |
| `social-open-graph` reports relative/invalid `og:image` | Missing `metadataBase: new URL("https://example.com")` in `src/app/layout.tsx`. | Declare `metadataBase` in root `layout.tsx` so Next.js resolves absolute `og:image` and `canonical` URLs. |
| High TTFB & LCP on `localhost:3000` | Benchmarking `next dev` instead of production build. | Always run `pnpm build && pnpm start` or audit a Vercel Preview URL. |
| 2-hop redirect chain on localized routes | Both `next.config.ts` (`trailingSlash`) and `middleware.ts` (`next-intl`) issue separate redirects. | Combine locale detection and trailing-slash normalization into a single 301/308 redirect. |
