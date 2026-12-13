# Tối ưu SEO Next.js với `seo-web`

[English](../en/NEXTJS_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](../README.md)

Quy trình kiểm toán, sửa code, xác minh chống hồi quy và xuất báo cáo CI/CD cho dự án Next.js (App Router / Pages Router + TypeScript).

---

## 1. Luồng xử lý trên Next.js

```text
[Next.js App (localhost:3000 hoặc Vercel Preview)]
        │
        ▼
[seo-web — Isolated Chromium + Parallel Prefetch]
   ├── 1. seo_lighthouse_audit ──> seo, ssr-parity, onpage-rich, ai-geo + report.html
   ├── 2. seo_inspect_issue    ──> dom (semanticClasses), ssr-diff, schema jsonPath
   ├── 3. seo_cwv_trace        ──> LCP 4 pha, CLS, Lab INP (--inp), render-blocking
   ├── 4. seo_crawl_audit      ──> app/sitemap.ts trùng Title, 404, redirect chain, hreflang
   ├── 5. seo_compare_audits   ──> Xác nhận regressedCount === 0 (hoặc seo_baseline diff)
   └── 6. seo_export_report    ──> SARIF 2.1.0, Markdown checklist & ACTION-PLAN.md
```

---

## 2. Thiết lập nhanh

### Build & Link `seo-web`

```bash
pnpm install && pnpm build && pnpm cli:link
seo-web --version && seo-web doctor
```

### Chạy Next.js ở chế độ Production

Luôn chạy bản build production (`next build && next start`) thay vì `next dev` khi đo `ssr-parity` và `seo_cwv_trace`. `next dev` không minify bundle, biên dịch on-demand và chèn script HMR gây sai lệch TTFB/LCP.

```bash
pnpm build && PORT=3000 pnpm start
```

### Kết nối AI Agent

- Antigravity: `agy plugin validate --strict . && agy plugin install .` → `/seo-optimize localhost:3000`
- Codex: `seo-web setup codex --scope project --pm pnpm` → `$seo-optimize localhost:3000`
- Cursor (`~/.cursor/mcp.json`): Trỏ `seo-check` tới `"command": "seo-web", "args": ["serve"]`

---

## 3. Các kịch bản thực tế trên Next.js

### 1. Sửa lỗi SSR/CSR Parity (`'use client'` che mất SEO)

Khi trang dùng `'use client'` + `useEffect`, Raw HTML trả về `<title>Loading...</title>`, thiếu meta description, `<h1>` và JSON-LD.

Chạy `/seo-optimize http://localhost:3000/products/widget-x` để chuyển sang Server Component:

```tsx
// src/app/products/[slug]/page.tsx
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
    title: product.seoTitle, // Giữ <= 580px (~55 ký tự)
    description: product.seoDescription, // ~140-155 ký tự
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

### 2. Schema Rich Results, Media & Gom nhóm Component

- `seo_inspect_issue(auditId, "image-alt", groupByPattern: true)` tự lọc utility class Tailwind (`flex`, `px-4`, `md:grid-cols-3`) và giữ lại class ngữ nghĩa (`product-card`) để sửa component dùng chung một lần.
- `schema-rich-results` chỉ rõ `jsonPath` vi phạm, URL ảnh schema lỗi 404 và schema đã ngừng hỗ trợ (`HowTo`, `CourseInfo`, `PracticeProblem`).
- `media-optimization` bắt ảnh đầu trang gắn `loading="lazy"`, thiếu `width`/`height` và ảnh >200KB chưa chuyển WebP/AVIF.

### 3. Tối ưu Core Web Vitals (`seo_cwv_trace --inp`)

- `load-delay`: Thêm `priority` / `fetchPriority="high"` cho `<Image>` hero và gỡ `loading="lazy"`.
- `load-duration`: Khai báo `sizes` responsive và bật `images: { formats: ["image/avif", "image/webp"] }` trong `next.config.ts`.
- `render-delay` & Lab INP: Chuyển script ngoài sang `next/script` (`afterInteractive` / `lazyOnload`), dùng `next/font/google` (`display: "swap"`), và tách các handler nặng từ `inpBreakdown.worstInteraction`.
- `clsCulprits`: Khóa kích thước hoặc `aspect-[16/9]` cho container phía trên `shiftedNodes`.

### 4. Crawl Sitemap, Redirect & `app/robots.ts`

Chạy `seo-web crawl http://localhost:3000 --max-pages 80 --concurrency 6 --fail-on-issues` để bắt 404, redirect chain do `trailingSlash` + locale, trùng Title phân trang và `hreflang` thiếu đối xứng.

```ts
// src/app/robots.ts
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/"] },
      // Tầng 1 & 2: Bot AI Search & User-triggered
      { userAgent: ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "ChatGPT-User", "Claude-User"], allow: "/" },
      // Tầng 3: Bot huấn luyện mô hình (tùy chọn chặn)
      { userAgent: ["GPTBot", "ClaudeBot", "Google-Extended"], disallow: "/" },
    ],
    sitemap: "https://example.com/sitemap.xml",
  };
}
```

### 5. Security Headers (`next.config.ts`) & Git Baseline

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

## 4. Lệnh CLI nhanh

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

## 5. Xử lý sự cố thường gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
| :--- | :--- | :--- |
| `ssr-content-parity` báo thiếu text | Nội dung bọc trong `<Suspense>` chậm hoặc fetch ở Client Component. | Đẩy query H1, mô tả và link chính lên Server Component trước khi stream widget phụ. |
| `social-open-graph` báo `og:image` tương đối | Thiếu `metadataBase` trong `src/app/layout.tsx`. | Thêm `metadataBase: new URL("https://example.com")` vào root `layout.tsx`. |
| TTFB & LCP cao trên `localhost:3000` | Đang chạy `next dev` thay vì bản production. | Chạy `pnpm build && pnpm start` hoặc audit URL Vercel Preview. |
| Chuỗi redirect 2 hop trên route đa ngôn ngữ | `next.config.ts` (`trailingSlash`) và `middleware.ts` redirect riêng lẻ. | Gộp redirect locale và trailing slash thành 1 lần 301/308 duy nhất. |
