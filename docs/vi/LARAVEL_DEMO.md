# Tối ưu SEO Laravel 11+ với `seo-web`

[English](../en/LARAVEL_DEMO.md) | **Tiếng Việt** | [Mục lục Docs](../README.md)

Quy trình kiểm toán, sửa Blade/Controller/Middleware, xác minh chống hồi quy và xuất báo cáo CI/CD cho Laravel 11+ (Blade SSR, Livewire, Inertia.js và Multi-Tenant SaaS).

---

## 1. Luồng xử lý trên Laravel

```text
[Laravel App (Blade / Livewire / Inertia / Multi-Tenant)]
        │
        ▼
[seo-web — Isolated Chromium + Parallel Prefetch]
   ├── 1. seo_lighthouse_audit ──> seo, ssr-parity, onpage-rich, ai-geo + report.html
   ├── 2. seo_inspect_issue    ──> Gom lỗi Blade DOM, Inertia SSR diff & Schema jsonPath
   ├── 3. seo_cwv_trace        ──> Bắt TTFB (N+1 queries), Vite LCP, CLS & Lab INP (--inp)
   ├── 4. seo_crawl_audit      ──> spatie/laravel-sitemap (tĩnh hoặc --render-js cho Inertia CSR)
   ├── 5. seo_compare_audits   ──> Xác nhận regressedCount === 0 (hoặc seo_baseline diff)
   └── 6. seo_export_report    ──> SARIF 2.1.0 (resources/views/layouts/app.blade.php) & ACTION-PLAN.md
```

---

## 2. Thiết lập nhanh

### Build & Link `seo-web`

```bash
pnpm install && pnpm build && pnpm cli:link
seo-web --version && seo-web doctor
```

### Chuẩn bị môi trường Laravel sạch

Tắt Laravel Debugbar / Clockwork (`DEBUGBAR_ENABLED=false`) và build Vite production (`pnpm build`) trước khi chạy audit hoặc đo CWV. Debugbar chèn thêm HTML/JS làm sai lệch `semantic-markdown-readiness`, CLS và LCP.

```bash
pnpm build
php artisan config:cache && php artisan route:cache && php artisan view:cache
php artisan serve --host=127.0.0.1 --port=8000
```

### Kết nối AI Agent

- Antigravity: `agy plugin validate --strict . && agy plugin install .` → `/seo-optimize 127.0.0.1:8000`
- Codex: `seo-web setup codex --scope project --pm pnpm` → `$seo-optimize 127.0.0.1:8000`
- Cursor (`~/.cursor/mcp.json`): Trỏ `seo-check` tới `"command": "seo-web", "args": ["serve"]`

---

## 3. Các kịch bản thực tế trên Laravel

### 1. Sửa lỗi Blade Components lặp & On-Page Metadata

Chạy `/seo-optimize http://127.0.0.1:8000/services`. `seo_inspect_issue` gom các `<x-service-card>` thiếu `alt` và logo trùng `<h1>` để sửa một lần trong `layouts/app.blade.php` và `service-card.blade.php`, kèm `<link rel="canonical" href="{{ url()->current() }}">`.

### 2. SSR Parity (Inertia.js / Livewire) & Blade JSON-LD

Kiểm tra `ssr-meta-parity` và `schema-rich-results` (`SoftwareApplication`, `Article`, `Product`, `LocalBusiness`, `Event`, `VideoObject`, `JobPosting`, `Review`, kèm kiểm tra HTTP 200 ảnh):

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
      'author' => ['@type' => 'Person', 'name' => $post->author->name],
  ];
@endphp

@push('schema')
<script type="application/ld+json">
{!! json_encode($articleSchema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) !!}
</script>
@endpush
```

### 3. Tối ưu Core Web Vitals (`seo_cwv_trace --inp`)

- `ttfb`: Thay lazy loading bằng Eloquent eager loading (`->with([...])`) và Redis `Cache::remember(...)`.
- `load-delay` / `media-optimization`: Gỡ `loading="lazy"` khỏi ảnh hero, thêm `fetchpriority="high"` + `<link rel="preload" as="image">`, và chuyển ảnh >200KB sang WebP/AVIF.
- `inpBreakdown` & `clsCulprits`: Tối ưu handler Livewire/Alpine nặng và khóa `width`/`height` hoặc `aspect-ratio` cho các phần tử bị dịch chuyển.

### 4. Crawl Sitemap (`spatie/laravel-sitemap`) & Redirect Chain

Chạy `seo-web crawl http://127.0.0.1:8000 --max-pages 100 --concurrency 5 --fail-on-issues` (thêm `--render-js` cho Inertia CSR) để loại bỏ URL 404 đã soft-delete khỏi `sitemap.xml`, gộp redirect chain `http → https → www` thành 1 bước 301, thêm hậu tố phân trang (`- Trang {{ $items->currentPage() }}`) và kiểm tra `hreflang` đối xứng.

### 5. `SecurityHeadersMiddleware` & Multi-Tenant `robots.txt`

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
            $response->headers->set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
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
    $middleware->web(append: [\App\Http\Middleware\SecurityHeadersMiddleware::class]);
})
```

Với Multi-Tenant SaaS, xóa `public/robots.txt` và `public/sitemap.xml` tĩnh để phục vụ route động theo `$request->getHost()`.

---

## 4. Lệnh CLI nhanh

```bash
seo-web doctor
seo-web audit http://127.0.0.1:8000 --categories "seo,ssr-parity,onpage-rich,ai-geo" --min-score 85 --fail-on-critical
seo-web inspect <auditId> media-optimization
seo-web cwv http://127.0.0.1:8000 --network slow-4g --cpu 4 --inp --max-lcp 2500
seo-web crawl http://127.0.0.1:8000 --max-pages 100 --concurrency 5 --fail-on-issues
seo-web baseline save <auditId> --branch main
seo-web export <auditId> --format sarif --source-file resources/views/layouts/app.blade.php -o seo-results.sarif
seo-web export <auditId> --format action-plan -o ACTION-PLAN.md
```

---

## 5. Xử lý sự cố thường gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
| :--- | :--- | :--- |
| Tỷ lệ text/HTML thấp hoặc CLS cao | Đang bật Laravel Debugbar / Telescope / Ignition. | Đặt `DEBUGBAR_ENABLED=false` và `APP_DEBUG=false` khi đo. |
| Nhiều lỗi `429 Too Many Requests` khi crawl | Middleware `throttle` giới hạn request theo IP. | Giảm `--concurrency 2 --delay 250` hoặc miễn trừ IP staging/CI trên route GET public. |
| `canonical` hoặc `og:image` trỏ về `http://localhost` | Sai `APP_URL` hoặc thiếu `TrustProxies` sau Nginx/Cloudflare. | Cập nhật `APP_URL`, thêm `$middleware->trustProxies(at: '*')` vào `bootstrap/app.php` và chạy `php artisan config:cache`. |
| `renderBlockingResources` trỏ vào port `:5173` | Còn file `public/hot` từ `vite dev`. | Dừng `vite dev`, xóa `public/hot` và chạy `pnpm build`. |
