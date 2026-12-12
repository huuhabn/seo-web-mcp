# Hướng dẫn Demo Thực chiến: Tối ưu SEO Next.js với `seo-web-mcp` 

[English](../en/NEXTJS_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](./README.md)

Tài liệu này hướng dẫn quy trình khép kín **Audit → Inspect → Fix Code → Verify Regression → Export CI/CD** dành riêng cho dự án **Next.js (App Router / Pages Router + TypeScript)** sử dụng `seo-web-mcp` v1.6.1.

---

## 1. Kiến trúc luồng xử lý trên Next.js

```text
[Next.js App (localhost:3000 hoặc Vercel Preview)]
        │
        ▼
[seo-web-mcp v1.6.1 — Isolated Chromium + Parallel Prefetch]
   ├── 1. seo_lighthouse_audit ──> Chấm điểm seo, ssr-parity, onpage-rich, ai-geo
   │                               (tự nhận diện siteType, pixel width, Schema 2026, Security Headers)
   ├── 2. seo_inspect_issue    ──> 3 định dạng: dom (patternSelector + semanticClasses không nhiễu Tailwind),
   │                               ssr-diff (Raw HTML vs Rendered DOM), schema (chính xác jsonPath)
   ├── 3. seo_cwv_trace        ──> Bóc tách 4 pha LCP (next/image), CLS (next/font), render-blocking JS/CSS
   ├── 4. seo_crawl_audit      ──> Quét app/sitemap.ts, kiểm tra trùng Title động, 404, redirect chain, hreflang
   ├── 5. seo_compare_audits   ──> Xác nhận verdict === "improved" & regressedCount === 0 sau khi sửa code
   └── 6. seo_export_report    ──> Xuất SARIF 2.1.0 (src/app/layout.tsx), Markdown PR Checklist & ACTION-PLAN.md
```

---

## 2. Thiết lập môi trường Demo Next.js (3 phút)

### Bước 1: Build `seo-web-mcp` & chạy Preflight Doctor

```bash
# Build và đăng ký lệnh executable `seo-web` toàn cục (chạy 1 lần; tương thích nvm & pnpm v10+)
pnpm install && pnpm build && pnpm cli:link
# (hoặc: pnpm add -g link:.)

seo-web --version && seo-web doctor
```

### Bước 2: Khởi chạy Next.js ở chế độ Production Build (Khuyên dùng)

> **Lưu ý quan trọng:** Khi kiểm tra `ssr-parity` và `seo_cwv_trace`, luôn chạy bản build production thay vì `next dev`. Ở chế độ `next dev`, Next.js không minify bundle, biên dịch on-demand gây TTFB/LCP ảo và chèn nhiều script HMR làm nhiễu kết quả.

```bash
# Trong thư mục dự án Next.js của bạn:
pnpm build && PORT=3000 pnpm start
```

### Bước 3: Cài đặt MCP & Skills cho AI Coding Agent

- **Google Antigravity:**

  ```bash
  agy plugin validate --strict . && agy plugin install .
  ```

  Dùng `/seo-audit` (chỉ kiểm tra & xuất báo cáo) hoặc `/seo-optimize` (tự động sửa code & kiểm chứng).

- **OpenAI Codex (project-level):**

  ```bash
  seo-web setup codex --scope project --pm pnpm
  ```

  Dùng `$seo-audit` hoặc `$seo-optimize`.

- **Cursor (`~/.cursor/mcp.json`):**

  ```json
  {
    "mcpServers": {
      "seo-check": {
        "command": "node",
        "args": ["/duong-dan-tuyet-doi/seo-web-mcp/dist/index.js", "serve"]
      }
    }
  }
  ```

---

## 3. 5 Kịch bản Demo Thực chiến cho Next.js

### Demo 1: Phát hiện & sửa lỗi SSR/CSR Parity (`'use client'` che mất SEO)

**Tình huống:** Trang chi tiết sản phẩm hoặc blog dùng `'use client'` + `useEffect` gọi API nên Raw HTML server trả về chỉ có `<title>Loading...</title>`, thiếu `<meta name="description">`, thiếu `<h1>` và JSON-LD chỉ xuất hiện sau khi hydrate.

**Prompt mẫu (Antigravity: `/seo-optimize` · Codex: `$seo-optimize`):**
> Chạy `seo_lighthouse_audit` cho `http://localhost:3000/products/widget-x` (`device: "mobile"`, `categories: ["seo", "ssr-parity", "onpage-rich"]`) và lưu `baselineAuditId`.
> 1. Nếu `ssr-meta-parity`, `ssr-schema-parity` hoặc `ssr-content-parity` bị lỗi, gọi `seo_inspect_issue` để đọc chi tiết `ssr-diff` (`missing_in_ssr` / `changed_by_js`).
> 2. Refactor `src/app/products/[slug]/page.tsx` sang Server Component: di chuyển dữ liệu SEO lên `generateMetadata()` (bao gồm `title`, `description`, `alternates.canonical`, `openGraph`) và render `<script type="application/ld+json">` + `<h1>` trực tiếp từ SSR.
> 3. Build lại Next.js, chạy lại `seo_lighthouse_audit` và gọi `seo_compare_audits` xác nhận điểm `ssr-parity` đạt 100 và `regressedCount === 0`.

**Mẫu code Next.js App Router chuẩn sau khi AI Agent vá:**

```tsx
// src/app/products/[slug]/page.tsx (Server Component — không dùng 'use client')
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

---

### Demo 2: Sửa lỗi Schema Rich Results 2026, Pixel Width & Component DOM lặp (Tailwind)

**Tình huống:** Trang danh mục Next.js dùng Tailwind CSS (`flex px-4 md:grid-cols-3 product-card`) có 24 card sản phẩm thiếu `alt`, JSON-LD `Product` thiếu `offers.priceCurrency` hoặc dùng nhầm `HowTo` đã ngừng hỗ trợ.

**Prompt mẫu:**
> Audit `http://localhost:3000/catalog` với `seo_lighthouse_audit` (`categories: ["seo", "onpage-rich"]`).
> - Với `image-alt` và `heading-hierarchy`: gọi `seo_inspect_issue(auditId, issueId, groupByPattern: true)`. Dùng `codeHints.semanticClasses` và `codeHints.nearestIdsOrTestIds` (đã tự lọc sạch utility class Tailwind) để grep đúng component dùng chung (ví dụ `ProductCard.tsx`) và sửa một lần duy nhất.
> - Với `schema-rich-results`: gọi `seo_inspect_issue` đọc `jsonPath` vi phạm (`required_for_rich_result`, `invalid_enum`, `deprecated_rich_result`), gỡ bỏ các loại schema Google đã ngừng hỗ trợ (như `HowTo`, `CourseInfo`, `PracticeProblem`) và bổ sung đủ trường bắt buộc.
> - Kiểm tra `title-pixel-width`, `social-open-graph` (`og:image` trả HTTP 200) và `content-eeat-citability`.
> - Xác minh bằng `seo_compare_audits`.

**Điểm mạnh của `seo-web-mcp` v1.6.1 trên Next.js + Tailwind:**

- `extractSemanticClasses` đã neo regex prefix Tailwind (`px-4`, `md:grid-cols-3`, `flex`, `z-10`...) bằng `(?:-|$)`, giữ lại nguyên vẹn class ngữ nghĩa như `product-card`, `hero-banner`, `main-nav` để Agent grep trúng file JSX ngay lần đầu.

---

### Demo 3: Tối ưu Core Web Vitals (`seo_cwv_trace`) với `next/image`, `next/font` & `next/script`

**Tình huống:** Trang chủ Next.js bị `LCP > 2.5s` (pha `load-delay` hoặc `load-duration`) và `CLS > 0.1` trên mobile 4G.

**Prompt mẫu:**
> Chạy `seo_cwv_trace` cho `http://localhost:3000` (`device: "mobile"`, `networkThrottle: "slow-4g"`, `cpuSlowdown: 4`).
> Dựa vào `lcpBreakdown.bottleneckPhase`, `clsCulprits` và `renderBlockingResources`, trực tiếp tối ưu source code Next.js:
> - **`load-delay`:** Thêm `priority` (hoặc `preload` / `fetchPriority="high"`) cho `<Image>` hero trong `lcpBreakdown.element.selector`, đảm bảo không gắn `loading="lazy"`.
> - **`load-duration`:** Bổ sung `sizes="(max-width: 768px) 100vw, 1200px"` và bật `formats: ["image/avif", "image/webp"]` trong `next.config.ts`.
> - **`render-delay`:** Chuyển script bên thứ 3 sang `next/script` với `strategy="afterInteractive"` hoặc `"lazyOnload"`; cấu hình font bằng `next/font/google` (`display: "swap"`).
> - **`clsCulprits`:** Khóa `width`/`height` hoặc `aspect-[16/9]` cho container phía trên `shiftedNodes`.
> Build lại và chạy lại `seo_cwv_trace` đối chiếu `lcpMs` và `cls`.

---

### Demo 4: Crawl toàn site (`app/sitemap.ts`), Middleware Redirect & i18n (`next-intl`)

**Tình huống:** App Next.js có route động `/blog/[slug]`, phân trang `?page=2`, đa ngôn ngữ `/vi` & `/en`, hoặc cấu hình `trailingSlash` gây redirect chain.

**Prompt mẫu:**
> Chạy `seo_crawl_audit` cho `http://localhost:3000` (`maxPages: 80`, `concurrency: 6`, `delayMs: 0`).
> 1. Sửa toàn bộ `brokenPages` (404) và `redirectIssues` (`chain`/`loop` do middleware locale + trailingSlash).
> 2. Sửa `duplicates` (Title / Meta Description / H1) bằng cách nội suy số trang (`Page ${page}`) hoặc tên danh mục vào `generateMetadata`.
> 3. Sửa `hreflangIssues` bằng cách khai báo đồng bộ `alternates.languages` (có đủ self-reference và `x-default`) trong `generateMetadata`.
> 4. Chỉ xử lý `orphanPages` nếu `isPartialWarning === false`.

**Mẫu `src/app/robots.ts` chuẩn 3 tầng AI Bot + `Content-Signal`:**

```ts
// src/app/robots.ts
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/"] },
      // Tầng 1 & 2: Mở cho AI Search & User-triggered Fetchers để được trích dẫn
      { userAgent: ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "ChatGPT-User", "Claude-User"], allow: "/" },
      // Tầng 3: Tùy chọn chặn bot huấn luyện mô hình
      { userAgent: ["GPTBot", "ClaudeBot", "Google-Extended"], disallow: "/" },
    ],
    sitemap: "https://example.com/sitemap.xml",
  };
}
```

*(Đặt thêm file Markdown `public/llms.txt` tại root nếu muốn vượt qua `llms-txt-validity` — lưu ý đây là chuẩn cộng đồng draft cho AI agent discovery, không phải tín hiệu xếp hạng của Google.)*

---

### Demo 5: Security Headers (`next.config.ts`) & CI/CD SEO Quality Gate trên Vercel Preview

**Prompt mẫu:**
> Chạy `seo_lighthouse_audit` (`categories: ["onpage-rich", "ai-geo"]`, `noCache: true`) cho `http://localhost:3000`.
> Nếu thiếu `security-headers`, bổ sung `headers()` vào `next.config.ts` (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`).
> Sau đó gọi `seo_export_report` xuất `ACTION-PLAN.md` (`format: "action-plan"`) và `seo-results.sarif` (`format: "sarif"`, `sourceFile: "src/app/layout.tsx"`).

**Snippet `next.config.ts` vượt chuẩn `security-headers`:**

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

## 4. Bộ lệnh CLI Demo nhanh cho Next.js

```bash
# 1. Audit toàn diện 4 category trên bản production local
seo-web audit http://localhost:3000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical

# 2. Xem chi tiết SSR diff & Schema jsonPath
seo-web inspect <auditId> ssr-meta-parity
seo-web inspect <auditId> schema-rich-results

# 3. Đo CWV (LCP 4 pha + CLS)
seo-web cwv http://localhost:3000 --network slow-4g --cpu 4 --max-lcp 2500

# 4. Crawl toàn bộ sitemap (tự bỏ delay trên localhost)
seo-web crawl http://localhost:3000 --max-pages 80 --concurrency 6 --fail-on-issues

# 5. Xuất SARIF cho GitHub Code Scanning (gắn vào layout gốc) & Action Plan P0-P3
seo-web export <auditId> --format sarif --source-file src/app/layout.tsx -o seo-results.sarif
seo-web export <auditId> --format action-plan -o ACTION-PLAN.md
```

---

## 5. Xử lý sự cố thường gặp trên Next.js

| Triệu chứng | Nguyên nhân trên Next.js | Cách xử lý |
| :--- | :--- | :--- |
| `ssr-content-parity` báo thiếu text dù dùng Server Component | Trang bọc nội dung chính trong `<Suspense>` + streaming chậm hoặc fetch dữ liệu ở Client Component con. | Đẩy query dữ liệu chính (H1, mô tả, danh sách link) lên Server Component trước khi stream các widget phụ. |
| `social-open-graph` báo `og:image` không hợp lệ / đường dẫn tương đối | Quên khai báo `metadataBase: new URL("https://example.com")` trong `src/app/layout.tsx`. | Thêm `metadataBase` vào root `layout.tsx` để Next.js tự sinh URL tuyệt đối cho `og:image` và `canonical`. |
| `seo_cwv_trace` báo LCP & TTFB rất cao trên `localhost:3000` | Đang chạy `next dev` thay vì `next build && next start`. | Luôn build production trước khi đo CWV hoặc chạy trên Vercel Preview URL. |
| `seo_crawl_audit` báo chuỗi redirect 2 hop trên route đa ngôn ngữ | `next.config.ts` (`trailingSlash`) và `middleware.ts` (`next-intl`) cùng redirect 2 lần liên tiếp. | Hợp nhất logic redirect locale + trailing slash trong 1 lần trả về 301/308 duy nhất. |

---

## 6. Tính năng nâng cao trên `v1.6.1` dành cho Next.js

- **Báo cáo `report.html` đủ 6 category:** `seo_lighthouse_audit` tự render lại `report.html` bằng `generateReport()`, hiển thị trực quan cả `ssr-parity`, `onpage-rich` (gồm `media-optimization`) và `ai-geo`.
- **Đo Lab INP trên các component React tương tác:** Chạy `seo-web cwv http://localhost:3000 --inp` (hoặc `seo_cwv_trace(measureInp: true)`) để bắt `input-delay` do hydration nặng và `processing-duration` từ event handler React.
- **Quản lý SEO Baseline theo Git Branch trong PR:**

  ```bash
  # Trên nhánh main:
  seo-web baseline save <mainAuditId> --branch main
  # Trên nhánh PR (chặn merge nếu điểm giảm hoặc phát sinh lỗi mới):
  seo-web baseline diff <prAuditId> --branch main --fail-on-regression
  ```

- **Kết hợp GSC API xử lý lỗi index/schema thực tế:** Chạy `seo-web gsc audit --source auto --gsc-csv ./Table.csv` rồi xuất `ACTION-PLAN.md` kèm `--gsc-report` (xem chi tiết tại [`GSC_DEMO.md`](./GSC_DEMO.md)).
