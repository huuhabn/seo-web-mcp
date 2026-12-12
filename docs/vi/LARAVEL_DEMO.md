# Hướng dẫn Demo Thực chiến: Tối ưu SEO Laravel với `seo-web-mcp` 

[English](../en/LARAVEL_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](./README.md)

Tài liệu này hướng dẫn quy trình khép kín **Audit → Inspect → Fix Blade/Controller/Middleware → Verify Regression → Export CI/CD** dành cho dự án **Laravel 11+ (Blade SSR, Livewire/Filament, Inertia.js, và Multi-Tenant SaaS)** sử dụng `seo-web-mcp` v1.6.1.

---

## 1. Kiến trúc luồng xử lý trên Laravel

```text
[Laravel App (Blade / Livewire / Inertia / Multi-Tenant)]
        │
        ▼
[seo-web-mcp v1.6.1 — Isolated Chromium + Parallel Prefetch]
   ├── 1. seo_lighthouse_audit ──> Chấm điểm seo, ssr-parity, onpage-rich, ai-geo
   │                               (tự nhận diện siteType, pixel width, Schema 2026, Security Headers)
   ├── 2. seo_inspect_issue    ──> Gom lỗi DOM lặp theo Blade Component (patternSelector + semanticClasses),
   │                               bắt lỗi SSR của Inertia.js/Livewire (ssr-diff) & jsonPath Schema
   ├── 3. seo_cwv_trace        ──> Bắt TTFB chậm (N+1 query/cache), LCP (Vite assets), CLS layout
   ├── 4. seo_crawl_audit      ──> Quét sitemap.xml (spatie/laravel-sitemap), tìm trùng phân trang, 404,
   │                               redirect chain (http/www/slash) & hreflang đa ngôn ngữ
   ├── 5. seo_compare_audits   ──> Xác nhận verdict === "improved" & regressedCount === 0 sau khi sửa code
   └── 6. seo_export_report    ──> Xuất SARIF 2.1.0 (resources/views/layouts/app.blade.php) & ACTION-PLAN.md
```

---

## 2. Thiết lập môi trường Demo Laravel (3 phút)

### Bước 1: Build `seo-web-mcp` & chạy Preflight Doctor

```bash
# Build và đăng ký lệnh executable `seo-web` toàn cục (chạy 1 lần; tương thích nvm & pnpm v10+)
pnpm install && pnpm build && pnpm cli:link
# (hoặc: pnpm add -g link:.)

seo-web --version && seo-web doctor
```

### Bước 2: Chuẩn bị môi trường Laravel sạch để đo chính xác

> **Lưu ý quan trọng:** Trước khi chạy `seo_lighthouse_audit` và `seo_cwv_trace`, hãy **tắt Laravel Debugbar / Clockwork** (`DEBUGBAR_ENABLED=false`) và **build Vite production** (`pnpm build` hoặc `npm run build`). Debugbar bơm thêm hàng trăm KB HTML/JS vào cuối trang khiến `semantic-markdown-readiness`, `CLS` và `LCP` bị sai lệch nặng.

```bash
# Trong thư mục dự án Laravel của bạn:
pnpm build
php artisan config:cache && php artisan route:cache && php artisan view:cache
php artisan serve --host=127.0.0.1 --port=8000
# (Hoặc dùng domain local từ Laravel Herd / Valet / Sail, ví dụ https://app.test)
```

### Bước 3: Cài đặt MCP & Skills cho AI Coding Agent

- **Google Antigravity:** `agy plugin validate --strict . && agy plugin install .` → gọi `/seo-audit` hoặc `/seo-optimize`.
- **OpenAI Codex:** `seo-web setup codex --scope project --pm pnpm` → gọi `$seo-audit` hoặc `$seo-optimize`.
- **Cursor (`~/.cursor/mcp.json`):** Trỏ tới `seo-web serve`.

---

## 3. 5 Kịch bản Demo Thực chiến cho Laravel

### Demo 1: Sửa hàng loạt lỗi On-Page & Blade Components lặp (`layouts/app.blade.php`)

**Tình huống:** Trang danh sách sản phẩm/dịch vụ Blade render 20 thẻ `<x-service-card>` thiếu `alt`, navbar có thẻ `<h1>` logo làm trùng `<h1>` với tiêu đề trang, `<title>` vượt 580px và thiếu `<link rel="canonical">`.

**Prompt mẫu (Antigravity: `/seo-optimize` · Codex: `$seo-optimize`):**
> Chạy `seo_lighthouse_audit` cho `http://127.0.0.1:8000/services` (`device: "mobile"`, `categories: ["seo", "onpage-rich"]`) và lưu `baselineAuditId`.
> 1. Với `image-alt` và `heading-hierarchy`, gọi `seo_inspect_issue(auditId, issueId, groupByPattern: true)` để lấy `patternSelector` và `semanticClasses`.
> 2. Sửa đúng 1 lần tại template Blade dùng chung (`resources/views/layouts/app.blade.php` và `resources/views/components/service-card.blade.php`): đổi logo navbar từ `<h1>` sang `<span>`/`<a>`, thêm `alt="{{ $service->name }}"`, bổ sung `@yield('meta_description')` và `<link rel="canonical" href="{{ url()->current() }}">`.
> 3. Đảm bảo `title-pixel-width` <= 580px và đủ thẻ Open Graph (`og:title`, `og:description`, `og:image`, `twitter:card`).
> 4. Chạy lại `seo_lighthouse_audit` và gọi `seo_compare_audits` xác nhận `verdict === "improved"` và `regressedCount === 0`.

---

### Demo 2: SSR Parity cho Inertia.js / Livewire & Schema.org Rich Results 2026

**Tình huống:** Dự án Laravel + Inertia (React/Vue) chưa bật Inertia SSR khiến `ssr-meta-parity` và `ssr-content-parity` bị 0 điểm; hoặc khối JSON-LD trong Blade thiếu trường bắt buộc (`author`, `datePublished`, `priceCurrency`) hay dùng nhầm schema đã bị Google gỡ (`HowTo`).

**Prompt mẫu:**
> Chạy `seo_lighthouse_audit` cho `http://127.0.0.1:8000/blog/toi-uu-hieu-nang-laravel` (`categories: ["seo", "ssr-parity", "onpage-rich"]`).
> - Nếu `ssr-meta-parity` hoặc `ssr-content-parity` báo lỗi, gọi `seo_inspect_issue` xem `ssr-diff`. Đảm bảo các thẻ `<title>`, `<meta name="description">`, `<link rel="canonical">` và JSON-LD được xuất trực tiếp trong `resources/views/app.blade.php` từ Controller/SSR (không chỉ gắn qua `<Head>` client-side).
> - Nếu `schema-rich-results` báo lỗi, gọi `seo_inspect_issue` xem đúng `jsonPath` vi phạm (`required_for_rich_result`, `invalid_enum`, `deprecated_rich_result`) và cập nhật khối `@push('schema')` trong Blade.
> - Xác minh lại bằng `seo_compare_audits`.

**Mẫu render JSON-LD an toàn trong Laravel Blade (không bị escape lỗi JSON):**

```blade
{{-- resources/views/layouts/app.blade.php --}}
@stack('schema')

{{-- resources/views/blog/show.blade.php --}}
@php
  $articleSchema = [
      '@context' => 'https://schema.org',
      '@type' => 'Article',
      'headline' => $post->title,
      'image' => [asset($post->cover_image)],
      'datePublished' => $post->published_at->toIso8601String(),
      'dateModified' => $post->updated_at->toIso8601String(),
      'author' => [
          '@type' => 'Person',
          'name' => $post->author->name,
      ],
  ];
@endphp

@push('schema')
<script type="application/ld+json">
{!! json_encode($articleSchema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) !!}
</script>
@endpush
```

---

### Demo 3: Tối ưu Core Web Vitals (`seo_cwv_trace`) — Bắt N+1 TTFB, Vite Assets & CLS

**Tình huống:** Trang Laravel có `TTFB > 800ms` do N+1 Eloquent queries trong Controller, `LCP > 2.5s` do ảnh banner thiếu `fetchpriority="high"`, và CSS/JS từ Vite hoặc CDN chặn render.

**Prompt mẫu:**
> Chạy `seo_cwv_trace` cho `http://127.0.0.1:8000/` (`device: "mobile"`, `networkThrottle: "slow-4g"`, `cpuSlowdown: 4`).
> Phân tích `lcpBreakdown.bottleneckPhase`, `clsCulprits` và `renderBlockingResources` rồi tối ưu theo đúng pha nghẽn:
> - **`ttfb`:** Kiểm tra Controller tương ứng, thay lazy loading bằng Eloquent eager loading (`->with([...])`), thêm `Cache::remember(...)` (Redis/Upstash) cho dữ liệu ít thay đổi.
> - **`load-delay` / `load-duration`:** Gỡ `loading="lazy"` khỏi ảnh LCP, thêm `fetchpriority="high"` + `<link rel="preload" as="image" href="...">` trong `@push('head')`, chuyển ảnh sang WebP/AVIF.
> - **`clsCulprits`:** Bổ sung `width`, `height` hoặc `aspect-ratio` cho các phần tử nằm trên `shiftedNodes`.
> Chạy lại `seo_cwv_trace` để so sánh `ttfbMs`, `lcpMs`, `cls` trước vs sau khi sửa.

---

### Demo 4: Crawl toàn site (`spatie/laravel-sitemap`), Redirect Chain & Đa ngôn ngữ

**Tình huống:** Site Laravel có hàng trăm trang, bộ lọc/phân trang `?page=2` gây trùng Title/Description, bài đã xóa vẫn nằm trong `sitemap.xml` trả 404, hoặc cấu hình redirect `http → https → non-www → bỏ dấu /` tạo chuỗi 3 hop.

**Prompt mẫu:**
> Chạy `seo_crawl_audit` cho `http://127.0.0.1:8000` (`maxPages: 100`, `concurrency: 5`, `delayMs: 0`).
> 1. Xử lý `brokenPages` (404/500): loại bỏ bản ghi chưa publish/soft-deleted khỏi lệnh sinh `sitemap.xml` và sửa link hỏng trong các Blade view thuộc `linkedFromSample`.
> 2. Xử lý `redirectIssues` (`chain`/`loop`): gộp rule redirect (HTTPS + canonical host + trailing slash) thành 1 bước 301 duy nhất.
> 3. Xử lý `duplicates` (Title / Description / H1): thêm hậu tố phân trang (`- Trang {{ $items->currentPage() }}`) và thẻ `<link rel="canonical">` chuẩn cho các trang có query filter.
> 4. Xử lý `hreflangIssues` cho các route đa ngôn ngữ (đảm bảo có self-reference và liên kết đối xứng giữa các locale).

---

### Demo 5: Security Headers Middleware, AI Bot 3 tầng & Multi-Tenant SaaS (`robots.txt` / `llms.txt`)

**Tình huống:** Hệ thống Laravel B2B SaaS chạy đa tenant theo subdomain/domain riêng (ví dụ `tenant.example.com`) cần vượt audit `security-headers` và phát hành `robots.txt` / `llms.txt` động theo từng tenant.

**Prompt mẫu:**
> Chạy `seo_lighthouse_audit` (`categories: ["onpage-rich", "ai-geo"]`, `noCache: true`) cho `https://tenant.example.com/`.
> 1. Tạo `App\Http\Middleware\SecurityHeadersMiddleware` và đăng ký vào nhóm `web` trong `bootstrap/app.php` để thêm đủ `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` và `Referrer-Policy`.
> 2. Cập nhật `public/robots.txt` (hoặc route `/robots.txt` động theo tenant) tách rõ 3 tầng bot AI (**Search**, **User-triggered**, **Training**) kèm chỉ thị `Content-Signal` và `Sitemap:` đúng domain của tenant hiện tại.
> 3. Thêm `/llms.txt` chuẩn Markdown liệt kê các trang sản phẩm/tài liệu chính của tenant.
> Chạy lại audit với `noCache: true` và xuất `ACTION-PLAN.md`.

**Mẫu `SecurityHeadersMiddleware` cho Laravel 11+:**

```php
<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SecurityHeadersMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        /** @var Response $response */
        $response = $next($request);

        if ($request->isSecure()) {
            $response->headers->set(
                'Strict-Transport-Security',
                'max-age=63072000; includeSubDomains; preload'
            );
        }

        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'SAMEORIGIN');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');

        return $response;
    }
}
```

Đăng ký trong `bootstrap/app.php`:

```php
->withMiddleware(function (Middleware $middleware) {
    $middleware->web(append: [
        \App\Http\Middleware\SecurityHeadersMiddleware::class,
    ]);
})
```

---

## 4. Bộ lệnh CLI Demo nhanh cho Laravel

```bash
# 1. Kiểm tra môi trường
seo-web doctor

# 2. Audit trang Laravel (SSR parity, Blade On-Page, Schema 2026, Security Headers, AI/GEO)
seo-web audit http://127.0.0.1:8000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical

# 3. Drill-down lỗi DOM Blade hoặc Schema JSON-LD
seo-web inspect <auditId> image-alt
seo-web inspect <auditId> schema-rich-results

# 4. Đo CWV (TTFB Eloquent/Redis + LCP + CLS)
seo-web cwv http://127.0.0.1:8000 --network slow-4g --cpu 4 --max-lcp 2500

# 5. Crawl toàn site (tự động bỏ delay trên localhost/127.0.0.1)
seo-web crawl http://127.0.0.1:8000 --max-pages 100 --concurrency 5 --fail-on-issues

# 6. Xuất SARIF gắn vào layout Blade gốc & Action Plan P0-P3
seo-web export <auditId> --format sarif --source-file resources/views/layouts/app.blade.php -o seo-results.sarif
seo-web export <auditId> --format action-plan -o ACTION-PLAN.md
```

---

## 5. Xử lý sự cố thường gặp trên Laravel

| Triệu chứng | Nguyên nhân trên Laravel | Cách xử lý |
| :--- | :--- | :--- |
| `semantic-markdown-readiness` báo tỷ lệ text/HTML rất thấp hoặc CLS cao | **Laravel Debugbar / Telescope / Ignition** đang bật ở môi trường local. | Đặt `DEBUGBAR_ENABLED=false` và `APP_DEBUG=false` khi chạy audit/CWV benchmark. |
| `seo_crawl_audit` trả về nhiều mã HTTP `429 Too Many Requests` | Middleware `throttle` / RateLimiter của Laravel giới hạn request theo IP. | Giảm `--concurrency 2 --delay 250` hoặc miễn trừ rate-limit cho IP staging/CI trên route public GET. |
| `canonical` hoặc `og:image` trỏ sai về `http://localhost` trên staging | Biến `APP_URL` trong `.env` chưa cập nhật đúng domain thực tế hoặc thiếu `TrustProxies` sau Cloudflare/Nginx. | Cập nhật `APP_URL=https://your-domain.com`, cấu hình `$middleware->trustProxies(at: '*')` trong `bootstrap/app.php` rồi chạy `php artisan config:cache`. |
| `seo_cwv_trace` báo lỗi `renderBlockingResources` từ port `:5173` | Đang để file `public/hot` của `vite dev` thay vì bản build production. | Dừng `vite dev`, xóa `public/hot` (nếu còn) và chạy `pnpm build`. |
| Hệ thống Multi-Tenant trả chung 1 `sitemap.xml` hoặc `robots.txt` cho mọi domain | Dùng file tĩnh trong `public/` thay vì route động theo host hiện tại. | Xóa file tĩnh trùng tên trong `public/` và phục vụ `/robots.txt`, `/sitemap.xml`, `/llms.txt` qua Controller đọc tenant từ `$request->getHost()`. |

---

## 6. Tính năng nâng cao trên `v1.6.1` dành cho Laravel

- **Crawl SPA Inertia.js / Livewire với `--render-js`:** Nếu dự án Laravel + Inertia chưa bật SSR đầy đủ, chạy `seo-web crawl http://127.0.0.1:8000 --render-js --max-pages 30` để render DOM qua Chromium khi kiểm tra link nội bộ và trùng metadata.
- **Đo Lab INP & Audit Media Optimization:** Dùng `cwv --inp` bắt độ trễ tương tác Livewire/Alpine.js, và dùng `inspect <auditId> media-optimization` phát hiện ảnh Blade thiếu `width`/`height` hoặc >200KB chưa chuyển WebP/AVIF.
- **Mở rộng Schema Rich Results 2026:** Tự động kiểm định `SoftwareApplication` (cho Laravel SaaS), `LocalBusiness`, `Event`, `VideoObject`, `JobPosting`, `Review`/`AggregateRating` kèm xác thực HTTP 200 cho URL ảnh JSON-LD.
- **Git Branch Baseline & GSC API:** Lưu baseline nhánh `main` (`baseline save <auditId> --branch main`), chặn hồi quy trên PR (`baseline diff`), và đối chiếu lỗi index/schema thực tế từ Google Search Console qua [`GSC_DEMO.md`](./GSC_DEMO.md).
