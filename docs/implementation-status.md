# Implementation status

The baseline is commit `85eec5b628fb9980ec3dcb6ac7867b2da7140ab7` on `main` with package and CLI version 1.7.3. Verification used Debian 13.7 on Linux x86_64, Node 24.22.3, pnpm 11.25.0, Vitest 3.2.7, and system Chromium 156.0.8078.79.

## Phase 0

### BASE-01 — ACCEPTED

- Files changed and evidence: this inventory and the checkout at the baseline commit.
- `GIT_TERMINAL_PROMPT=0 git ls-remote origin refs/heads/main` in the shell sandbox exited 128 because the proxy socket was unavailable. `GIT_TERMINAL_PROMPT=0 git fetch origin main` with approved network access exited 0. `git rev-parse HEAD FETCH_HEAD refs/remotes/origin/main` exited 0 and returned the baseline SHA three times. `git status --short --branch` showed a clean worktree at the start. `git diff --stat 83cb91dc32c80dd505992ad2016089a1bf506259 HEAD` exited 0 and identified only `plan.md`.
- `node bin/seo-web.mjs --version` exited 0 and returned 1.7.3.
- Existing CLI aliases `seo-web`, `seo-web-mcp`, and `seo-check` share `bin/seo-web.mjs`. Commands are in `src/cli/commands.ts`; MCP tools are in `src/mcp/server.ts`. Six skills live under `skills/`; two agent definitions live under `agents/`. `assets/logo.svg` and `assets/banner.svg` are packaged project assets.

| Capability | Existing paths and contract | Planned addition or constraint |
| --- | --- | --- |
| Technical audit and comparison | `src/schemas/audit.schema.ts`, `src/lighthouse/runner.ts`, `src/plugins/seo-pro/`, `src/normalizer/comparator.ts`, `CompareAuditsOutputSchema` in `src/schemas/extended.schema.ts` | Preserve category provenance and partial coverage. Equivalent comparisons need source-run settings beyond the legacy comparison output. |
| Crawl and CWV | `src/crawl/`, `src/schemas/crawl.schema.ts`, `src/cwv/`, `CwvTraceOutputSchema` in `src/schemas/extended.schema.ts`, `src/browser/browser-pool.ts` | Keep crawl counts and sampled URLs distinct. Distinguish lab trace and CrUX p75 by scope and form factor. |
| GSC, rank and content | `src/gsc/client.ts`, `src/schemas/gsc.schema.ts`, `src/rank/`, `src/schemas/rank.schema.ts`, `src/content/`, `src/schemas/content.schema.ts` | GSC inspection and rank have Zod outputs. GSC audit has a TypeScript interface and needs runtime validation before unified ingestion. Preserve GSC average position, live position, and technical GEO as distinct observations. |
| Exports and templates | `src/export/exporter.ts`, `markdown-builder.ts`, `action-plan-builder.ts`, `sarif-builder.ts`, `extract-issues.ts`, `src/schemas/export.schema.ts`. `src/lighthouse/runner.ts` generates legacy HTML with upstream Lighthouse report assets, and the exporter copies cached `report.html`. | Add versioned report rendering and PDF/CSV separately. The baseline export tests validate copying HTML and output contracts. Full visual HTML behavior remains a Phase 1 check. |
| File stores and credentials | `src/lighthouse/store.ts` raw LHR/HTML and memory cache, `src/baseline/manager.ts` branch snapshots, `src/rank/history-store.ts` JSONL snapshots, `src/rank/quota-cache.ts`, `src/gsc/quota.ts`, `src/utils/http-cache.ts`, `src/wordpress/client.ts` | Add projects, durable jobs, immutable source links, issue state and dashboard APIs. Keep existing stores and WordPress authorization behavior. |
| Tests, build and CI | 15 Vitest files under `tests/`, `vitest.config.ts`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `scripts/postbuild.mjs`, `.github/workflows/seo-gate.yml`, `.github/workflows/release-npm.yml` | Published files include `dist`, `bin`, `assets`, and plugin folders. The SEO gate uses Node 22 and pnpm 10. Add offline rendered exports and package smoke tests before release. |

### BASE-02 — ACCEPTED

Files changed and evidence: this log. The original source and tests were unchanged during the baseline checks.

| Executed command | Exit | Observed result |
| --- | ---: | --- |
| `pnpm install --frozen-lockfile --reporter=append-only --fetch-retries=0` | 254 | Default store creation under the home directory failed with ENOENT. |
| `pnpm install --frozen-lockfile --store-dir /tmp/seo-web-mcp-pnpm-store --reporter=append-only --fetch-retries=0` | 1 | Shell sandbox could not reach the package registry during lockfile policy checks. |
| `PUPPETEER_SKIP_DOWNLOAD=true pnpm install --frozen-lockfile --store-dir /tmp/seo-web-mcp-pnpm-store --reporter=append-only --fetch-retries=0` | 0 | Approved network run installed 312 packages from the lockfile. The existing system Chromium was selected for verification. pnpm 11 warned about the legacy package.json pnpm key; build approvals in pnpm-workspace.yaml were used. |
| `pnpm typecheck` | 0 | TypeScript passed. |
| `CHROME_PATH=/usr/bin/chromium pnpm test` | 1 | 65 passed and 4 failed. All failures came from the sandbox denying a local listener in `tests/gsc-oauth-server.test.ts` with `listen EPERM`. |
| `CHROME_PATH=/usr/bin/chromium pnpm test` with approved loopback access | 0 | All 69 tests passed across 15 files. |
| `pnpm build && node bin/seo-web.mjs --help && node bin/seo-web.mjs export --help` | 0 | Build and both help commands passed, including the four legacy formats. |

Live credentials, paid APIs and production writes were outside this baseline. No product regression was observed in the authorized rerun.

### BASE-03 — ACCEPTED

- Files changed and evidence: [synthetic source fixtures](../tests/fixtures/report-sources.ts) and [fixture validation](../tests/report-fixtures.test.ts).
- `pnpm test tests/report-fixtures.test.ts` exited 0 with 1 test. It covers all six source families, including null and absent metrics, a true zero, a partial crawl, an inspection failure, incomplete rank coverage, and an unavailable comparison delta.
- Fixtures use fixed values on the reserved `example.test` domain and require no provider access. GSC fixture coverage is URL Inspection, whose existing runtime schema is available.

### BASE-04 — ACCEPTED

- Files changed and evidence: [reporting and monitoring ADR](reporting-architecture.md). Records frontend and package boundaries, driver alternatives and dependency costs, migrations, recovery and scheduler decisions.
- A `node --input-type=module -e` in-memory `DatabaseSync` probe exited 0 on Node 24.22.3 and printed SQLite 3.54.1. A separate temporary WAL database probe exited 0, committed a queued row, closed and reopened the database, and retrieved the row.
- `npm exec --yes --cache /tmp/seo-web-mcp-npm-cache --package=node@22.19.0 -- node --input-type=module -e '…'` exited 0 with SQLite 3.50.4 on the minimum Node release and printed the experimental API warning. The probe imported `DatabaseSync`, enabled foreign keys, created a table and queried the SQLite version.
- macOS 12.7.6 Intel, production migration recovery and package installation remain unverified.

### BASE-05 — ACCEPTED

- Files changed and evidence: [reporting threat model](reporting-threat-model.md).
- Static review covers redirects, DNS and browser subrequests, local targets, report injection, provider secrets, file and artifact access, WordPress and GSC writes. This accepts the threat model. Implementation and verification of its controls remain with the affected phases.

Phase 0 passed on the verified baseline with the contract inventory recorded.

## Phase 1

The implementation was published in [commit `3c918c5`](https://github.com/huuhabn/seo-web-mcp/commit/3c918c5ec4e643d916144152d26d531037ce163d). Nine tasks passed acceptance. RPT-07 still requires a direct offline `file:` check. Verification used synthetic fixtures and system Chromium. Browser and loopback runs used approved local execution where the default shell sandbox blocked the browser or listener.

| Executed command | Exit | Observed result |
| --- | ---: | --- |
| `PUPPETEER_SKIP_DOWNLOAD=true pnpm install --frozen-lockfile --offline --store-dir /tmp/seo-web-mcp-pnpm-store --reporter=append-only` | 0 | The final lockfile and installed packages reconciled. |
| `pnpm typecheck && pnpm build` | 0 | Core and React UI typechecks passed. Vite emitted 231.87 kB of JS and 3.78 kB of CSS into `dist/report-ui/`. |
| `CHROME_PATH=/usr/bin/chromium pnpm test` | 0 | 80 tests passed across 18 files, including five legacy export tests. |
| `CHROME_PATH=/usr/bin/chromium node --import tsx scripts/verify-report.mts /workspace/scratch/seo-web-phase1-final` | 0 | Generated four report types and checked the saved HTML bytes with networking disabled. The script separately logged the managed Chromium denial of `file:` navigation. |
| `pdfinfo`, `pdftotext` and `pdftoppm` on the final fixture PDF | 0 | 11 A4 pages, repeated issue headers and all 24 generated issue identifiers. A text bounding-box check found all extracted words within the page bounds. Reviewed rendered pages 1 and 2. |
| `node --import tsx scripts/verify-report-mcp.mts /workspace/scratch/seo-web-phase1/request.json` | 0 | Full MCP server listed both export tools, returned a version 1 report and rejected an invalid version. The unapproved shell run exited 1 because its stdio connection closed. |
| `npm exec --offline --cache /tmp/seo-web-mcp-npm-cache --package=node@22.19.0 -- node bin/seo-web.mjs report export /workspace/scratch/seo-web-phase1/request.json --format json --output /workspace/scratch/seo-web-phase1-package/node22-report.json` | 0 | Reports can be generated at the baseline Node floor. |
| `npm --cache /tmp/seo-web-mcp-npm-cache pack --pack-destination /workspace/scratch/seo-web-phase1-package-final --ignore-scripts --silent` | 0 | Tarball contains both report UI assets and the unified report documentation. An earlier attempt using the default npm cache failed with ENOENT. |
| `PUPPETEER_SKIP_DOWNLOAD=true npm --cache /tmp/seo-web-mcp-npm-cache --prefix /workspace/scratch/seo-web-phase1-package-final/install install --no-audit --no-fund /workspace/scratch/seo-web-phase1-package-final/seo-web-mcp-1.7.3.tgz` | 0 | Installed 289 production packages in an isolated directory. An offline install attempt exited 1 because npm lacked registry metadata. |
| Installed `seo-web export --help`, `seo-check --version`, `seo-web-mcp report export … -f html -o …` and `cmp` | 0 | All three aliases resolved. The installed package generated HTML byte-for-byte identical to the worktree export. |

The original evidence was saved to `/workspace/scratch/seo-web-phase1-final/` in the verification workspace. To regenerate the synthetic request, reports, CSV files, and desktop and mobile screenshots from a checkout with dependencies installed, run the following commands with a compatible Chromium. Adjust `CHROME_PATH` for your installation.

```bash
pnpm build
output_dir=$(mktemp -d)
CHROME_PATH=/usr/bin/chromium node --import tsx scripts/verify-report.mts "$output_dir"
```

The script logs whether direct local file navigation succeeded or Chromium blocked it. Only a successful direct open provides the remaining RPT-07 evidence.

| Task and status | Files and acceptance evidence | Known limitations and decisions |
| --- | --- | --- |
| RPT-01 **ACCEPTED** | `src/reports/document.ts`, `src/reports/adapters.ts`, `tests/fixtures/report-sources.ts`, `tests/report-document.test.ts`. All baseline source fixture families validate. Tests reject invalid input, conflicting rank sources, duplicate IDs, dangling references and values attached to missing observations. | This release consumes supported engine outputs via adapters. It has no monitoring-backed source registry. |
| RPT-02 **ACCEPTED** | `report-ui/main.tsx`, `report-ui/report.css`, `scripts/verify-report.mts`. Reviewed 1280 px desktop and 390 px viewport captures. Checked first keyboard focus, named controls, headings, a labeled score meter and the matching metrics table. The 390 px report had no page overflow. | Wide tables scroll in labeled, keyboard-focusable regions. |
| RPT-03 **ACCEPTED** | Overview and metric views in `report-ui/main.tsx`. Browser checks reconciled fixture lab LCP 2,100 ms and CrUX p75 LCP 2,600 ms. Document tests cover score 75, a true zero, missing values, provider labels and run scope. | Highlights are source observations selected from the supplied sections. |
| RPT-04 **ACCEPTED** | Issue view in `report-ui/main.tsx` and `scripts/verify-report.mts`. The fixture includes 24 generated issues plus the existing findings. Browser checks pagination, severity, category and status filters, sorting, search, evidence and rule details. | Imported coverage controls the number of known URLs and confidence. Fixture confidence defaults to unknown. |
| RPT-05 **ACCEPTED** | Source adapters and `tests/report-document.test.ts` cover technical, crawl, CWV, GSC, rank, AI/GEO and content. Separate fixture assertions preserve lab/field provenance and distinguish technical AI readiness from observed AI Overview citation. | GSC audit groups cover indexing and rich results. Rank uses rank check results. Live providers were outside fixture acceptance. |
| RPT-06 **ACCEPTED** | Comparison and history in `src/reports/adapters.ts`, `src/reports/history.ts` and `tests/report-document.test.ts`. Tested a 20-point change and a fix with matching run settings and assessed rules. Mismatched settings and missing rule coverage suppress fix claims. Historic observations preserve source, scope and unit. | Older comparisons display source scores and identify the absence of comparable settings. Run context is supplied by the caller until durable monitoring is implemented. |
| RPT-07 **BLOCKED** | `src/reports/export.ts`, `report-ui/vite.config.mjs`, `scripts/verify-report.mts`. Saved HTML rendered from the exact file bytes with offline mode enabled. Browser recorded zero HTTP requests and the synthetic untrusted markup remained text. Scripts and styles are inlined with a restrictive CSP. | Direct navigation to the saved report returned `net::ERR_BLOCKED_BY_ADMINISTRATOR`. The required `file:` open remains unverified. |
| RPT-08 **ACCEPTED** | `src/reports/export.ts`, `report-ui/report.css`, `tests/report-export.test.ts` and final PDF/CSV artifacts. A4 render checks include repeated headers and PDF text bounds. CSV tests cover formula-like text, quotes, line breaks, true zero and unknown metrics. | Print captures were checked with Chromium on Linux. |
| RPT-09 **ACCEPTED** | `src/reports/document.ts`, `report-ui/main.tsx` and final HTML artifacts. Browser checked all four report titles with the shared component and configured brand. Tests reject remote and SVG branding URLs. | Monthly history can use supplied fixture observations. |
| RPT-10 **ACCEPTED** | `src/cli/commands.ts`, `src/mcp/server.ts`, `package.json`, `pnpm-lock.yaml`, `docs/unified-reports.md`. Legacy export regression tests, MCP smoke test, minimum Node CLI check and isolated tarball installation passed. | Local installation was tested from a tarball. No package was published. |

Phase 1 acceptance is pending the direct `file:` check. Phase 2 starts after Phase 1 acceptance.

## Later phases

MON-01 through MON-10, UI-01 through UI-10, and Phase 4 hardening and release tasks are NOT_STARTED.
