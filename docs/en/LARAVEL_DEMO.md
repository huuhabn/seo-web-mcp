# Optimizing Laravel 11+ SEO with `seo-web`

**English** | [Tiếng Việt](../vi/LARAVEL_DEMO.md) | [Docs Index](./README.md)

Audit, inspect, patch Blade/Controller/Middleware, verify regressions, and export CI/CD reports for Laravel 11+ (Blade SSR, Livewire, Inertia.js, and Multi-Tenant SaaS).

---

## 1. Workflow

```text
[Laravel App (Blade / Livewire / Inertia / Multi-Tenant)]
        │
        ▼
[seo-web — Isolated Chromium + Parallel Prefetch]
   ├── 1. seo_lighthouse_audit ──> seo, ssr-parity, onpage-rich, ai-geo + report.html
   ├── 2. seo_inspect_issue    ──> Blade component DOM groups, Inertia SSR diffs & Schema jsonPath
   ├── 3. seo_cwv_trace        ──> TTFB (N+1 queries), Vite LCP assets, CLS & Lab INP (--inp)
   ├── 4. seo_crawl_audit      ──> spatie/laravel-sitemap (static or --render-js for Inertia CSR)
   ├── 5. seo_compare_audits   ──> Confirm regressedCount === 0 (or seo_baseline diff)
   └── 6. seo_export_report    ──> SARIF 2.1.0 (resources/views/layouts/app.blade.php) & ACTION-PLAN.md
```

---

## 2. Setup

### Build & Link `seo-web`

```bash
pnpm install && pnpm build && pnpm cli:link
seo-web --version && seo-web doctor
```

### Prepare a Clean Laravel Environment

Disable Laravel Debugbar / Clockwork (`DEBUGBAR_ENABLED=false`) and build production Vite assets (`pnpm build`) before running audits or CWV traces. Debugbar injects extra markup/JS that distorts `semantic-markdown-readiness`, CLS, and LCP.

```bash
pnpm build
php artisan config:cache && php artisan route:cache && php artisan view:cache
php artisan serve --host=127.0.0.1 --port=8000
```

### Connect AI Agent

- Antigravity: `agy plugin validate --strict . && agy plugin install .` → `/seo-optimize 127.0.0.1:8000`
- Codex: `seo-web setup codex --scope project --pm pnpm` → `$seo-optimize 127.0.0.1:8000`
- Cursor (`~/.cursor/mcp.json`): Point `seo-check` to `"command": "seo-web", "args": ["serve"]`

---

## 3. Common Laravel Scenarios

### 1. Repeated Blade Components & On-Page Metadata

Run `/seo-optimize http://127.0.0.1:8000/services`. `seo_inspect_issue` groups repeated `<x-service-card>` missing `alt` tags and duplicate logo `<h1>` headings so `layouts/app.blade.php` and `service-card.blade.php` can be patched once with `<link rel="canonical" href="{{ url()->current() }}">`.

### 2. Inertia.js / Livewire SSR Parity & Safe Blade JSON-LD

Check `ssr-meta-parity` and `schema-rich-results` (`SoftwareApplication`, `Article`, `Product`, `LocalBusiness`, `Event`, `VideoObject`, `JobPosting`, `Review`, plus HTTP 200 image verification):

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

### 3. Core Web Vitals (`seo_cwv_trace --inp`)

- `ttfb`: Replace lazy-loaded Eloquent queries with `->with([...])` eager loading and Redis `Cache::remember(...)`.
- `load-delay` / `media-optimization`: Remove `loading="lazy"` from hero `<img>`, add `fetchpriority="high"` + `<link rel="preload" as="image">`, and convert >200KB images to WebP/AVIF.
- `inpBreakdown` & `clsCulprits`: Optimize heavy Livewire/Alpine click handlers and lock `width`/`height` or `aspect-ratio` on shifting Blade sections.

### 4. Site-Wide Crawl (`spatie/laravel-sitemap`) & Redirect Chains

Run `seo-web crawl http://127.0.0.1:8000 --max-pages 100 --concurrency 5 --fail-on-issues` (add `--render-js` for CSR Inertia apps) to remove soft-deleted 404 URLs from `sitemap.xml`, collapse `http → https → www` redirect chains into one 301 hop, append pagination suffixes (`- Page {{ $items->currentPage() }}`), and verify `hreflang` reciprocity.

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

Register in `bootstrap/app.php`:

```php
->withMiddleware(function (Middleware $middleware) {
    $middleware->web(append: [\App\Http\Middleware\SecurityHeadersMiddleware::class]);
})
```

For Multi-Tenant SaaS, remove static `public/robots.txt` and `public/sitemap.xml` and serve dynamic routes keyed by `$request->getHost()`.

---

## 4. Quick CLI Commands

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

## 5. Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Low text-to-HTML ratio or CLS spikes | Laravel Debugbar / Telescope / Ignition enabled locally. | Set `DEBUGBAR_ENABLED=false` and `APP_DEBUG=false` when benchmarking. |
| `429 Too Many Requests` during crawl | Laravel `throttle` middleware rate-limiting requests. | Lower `--concurrency 2 --delay 250` or exempt staging/CI IPs on public GET routes. |
| `canonical` or `og:image` points to `http://localhost` | Stale `APP_URL` or missing `TrustProxies` behind Nginx/Cloudflare. | Update `APP_URL`, add `$middleware->trustProxies(at: '*')` in `bootstrap/app.php`, and run `php artisan config:cache`. |
| `renderBlockingResources` references port `:5173` | Leftover `public/hot` file from `vite dev`. | Stop `vite dev`, delete `public/hot`, and run `pnpm build`. |
