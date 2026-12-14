# SEO Web MCP — Implementation & Acceptance Plan

## 1. Mission and baseline

Upgrade SEO Web MCP from a CLI/MCP SEO toolkit into a reliable reporting and monitoring product. Prioritize customer-ready reports, persistent monitoring, and a local-first dashboard before expanding keyword, content, competitor, or AI visibility capabilities.

- Repository: https://github.com/huuhabn/seo-web-mcp
- Reviewed baseline: `main`, commit `83cb91dc32c80dd505992ad2016089a1bf506259` (v1.7.3, 2026-12-13).
- The baseline was reviewed statically; build, tests, live APIs, and complete HTML template behavior were not verified.
- Re-fetch HEAD before implementation. Record the actual SHA and reconcile this plan against newer code. Do not overwrite existing functionality or assume proposed modules already exist.
- Preserve MIT licensing, TypeScript, Node.js >=22.19.0 (baseline requirement), CLI aliases, MCP tools, skills, and existing public contracts.

### Existing capabilities to reuse

| Area | Existing implementation |
|---|---|
| Technical SEO | `src/lighthouse`, `src/plugins/seo-pro`, `src/crawl`, `src/cwv` |
| Browser management | `src/browser/browser-pool.ts` |
| Comparison and persistence | `src/baseline`, `src/normalizer`, `src/lighthouse/store.ts` |
| Reports | `src/export`: HTML, Markdown, action-plan, SARIF |
| Search Console | `src/gsc`: URL inspection, analytics, sitemap, traffic drops, cannibalization |
| Rank tracking | `src/rank`: GSC, Serper, SerpApi, DataForSEO; history, cache, credit ledger, AI Overview signals |
| Content | `src/content`: SERP research, brief, scoring, trends, multilingual research |
| WordPress | `src/wordpress`, `wordpress-plugin`, `seo-write` skill: draft workflow and publish confirmation |
| Interfaces | `src/cli/commands.ts`, `src/mcp/server.ts`, Zod schemas, six skills, two agent definitions |

## 2. Scope and constraints

### P0: current delivery scope

1. Unified report contracts and adapters for existing engines.
2. Shared report UI with standalone HTML, print/PDF and CSV output.
3. Projects, durable monitoring jobs, snapshots, metric history, issue lifecycle and budget controls.
4. Local dashboard for managing projects, viewing results, and configuring monitoring.
5. Basic notifications, operational recovery, regression tests, documentation and packaging.

### Deferred scope

Keyword research metrics and bulk discovery; competitor/content gap; clustering and topical maps; semantic content evaluation; cross-platform AI visibility; backlinks and local SEO; hosted SaaS, billing, multi-tenancy and distributed workers. Reuse existing rank/content/GEO features rather than rebuilding them. No standalone LLM runtime in P0.

### Proposed architecture (validate in Phase 0)

- React + Vite, Tailwind CSS, shadcn/ui, Apache ECharts, TanStack Table/Query.
- Hono API, Node.js, Zod, SQLite for structured state, filesystem for raw artifacts.
- Shared report components; bundle self-contained HTML with no runtime CDN dependencies.
- Chromium/Puppeteer for PDF, reusing the existing browser pool where compatible.
- Persistent SQLite-backed queue; one local service initially; SSE for progress, REST for commands and queries.
- Local-first; bind to loopback by default. Remote access requires explicit secure configuration and authentication. No mandatory database server or paid API.
- Target Linux VPS for unattended monitoring; retain supported local CLI behavior. Verify Node/Chromium compatibility on macOS 12.7.6 Intel separately; do not promise support without testing.
- Prefer minimal dependency and build changes. Do not introduce a monorepo migration unless justified by an ADR. Verify SQLite driver compatibility and packaged binary availability before choosing a driver.

## 3. Execution protocol for implementing LLM

1. Inspect actual files, package manager/lockfile, schemas, tests, CI, assets and existing exporters. Establish baseline test/build results. Document failures before changing code.
2. Implement phases in dependency order. Keep changes small and backward compatible. Reuse application functions directly; do not spawn CLI subprocesses from the API unless justified.
3. For each task: inspect -> implement -> test -> review diff -> document -> update status and evidence. Do not mark a task complete on code generation alone.
4. Add tests for success, failure, empty/partial data, concurrency or security as applicable. Use deterministic fixtures and mocked external APIs in CI; live smoke tests are opt-in and budget-limited.
5. Do not fabricate metrics, test results, provider support or user approval. Preserve null/unknown/unsupported distinctions. No real production writes or paid API calls without authorization.
6. Use English for code, identifiers, tests and developer documentation. Support English report text first; Vietnamese localization follows the shared message catalog.
7. Stop only on a genuinely blocking decision; record alternatives, impact and reproducible evidence. Do not silently expand scope or alter public contracts.

## 4. Phase 0 — Baseline and technical design (P0)

| ID | Implementation task | Acceptance criteria |
|---|---|---|
| BASE-01 | Verify HEAD, version, tools, CLI, assets, export templates, stores and tests. | Inventory includes paths, actual SHA and existing vs new capabilities. |
| BASE-02 | Run clean dependency install, typecheck, tests, build and CLI help. | Commands, exit codes, environment and baseline failures recorded. |
| BASE-03 | Establish fixtures from existing schemas for audit, crawl, CWV, GSC, rank and comparison. | Fixtures contain no customer secrets; include missing and partial data cases. |
| BASE-04 | ADR for frontend bundling, SQLite driver, migration and scheduling model. | Document compatibility, dependency costs, alternatives, packaging and recovery approach. |
| BASE-05 | Review network and file access boundaries. | Threat model covers SSRF, redirects, local targets, XSS, secrets, artifact access and WordPress writes. |

Gate: No implementation phase starts until baseline and contract inventory are recorded. Existing failures may be accepted only if explicitly documented and isolated from the new feature.

## 5. Phase 1 — Unified reporting model and UI (P0)

### Contract

Introduce a versioned `ReportDocument` Zod schema with report ID/type/version, project/site, generation timestamp, coverage and scope, source runs, sections, metric observations, issue groups, evidence references, recommendations and runtime errors. Each metric records source, unit, observed time/window, dimensions and availability. Distinguish Lighthouse lab values, CrUX field values and GSC average position from live SERP ranking. Do not aggregate incompatible observations.

Use adapters around existing schemas; preserve raw outputs and existing `seo_export_report` behavior. Keep existing report paths and output formats functional.

| ID | Implementation task | Acceptance criteria |
|---|---|---|
| RPT-01 | Define schema, adapter registry and validation. | All fixture engines map to valid documents; malformed data rejected; unavailable data never becomes zero. |
| RPT-02 | Shared components and report navigation. | Responsive layouts, keyboard navigation, semantic headings, accessible charts with tabular equivalents, no layout overflow. |
| RPT-03 | Executive summary, KPI cards, coverage and source labels. | Values match fixtures; dates, units, scope and missing data are explicit. No undocumented composite SEO score. |
| RPT-04 | Issue explorer: search, severity/category/status filters, sort, pagination, affected URLs. | Controls work on realistic fixture; evidence, rule ID, confidence, recommended action and source are accessible. |
| RPT-05 | Technical, crawl, CWV, GSC, rank, AI/GEO and content sections. | Render only supported data; distinguish observed AI Overview citations from technical AI readiness. |
| RPT-06 | Before/after comparison and historical summaries. | Compare equivalent runs; incompatible settings flagged; regression/fix conclusions backed by evidence. |
| RPT-07 | Standalone HTML export. | Opens offline via file URL; styles, scripts and charts bundled; no third-party calls; untrusted strings escaped. |
| RPT-08 | Print/PDF export and CSV exports. | A4 print layout, readable tables, repeated headers where needed, no clipped content; CSV escaping and spreadsheet formula-injection mitigation. |
| RPT-09 | Branding and report types. | Technical audit, WordPress fix verification, monthly report and executive summary share components; configurable logo/name with safe assets. |
| RPT-10 | Integrate CLI/MCP and package distribution. | Existing export commands remain compatible; new formats documented; installed package contains required assets. |

Gate: Generate HTML, PDF and CSV from deterministic fixtures, open the HTML offline, inspect rendered desktop/mobile/print output, verify numeric reconciliation and execute export regression tests. Monthly report can initially use imported historical fixtures until Phase 2 exists.

## 6. Phase 2 — Projects and persistent monitoring (P0)

### Storage and jobs

SQLite tables (adapt to actual code): `projects`, `project_urls`, `monitors`, `job_runs`, `audit_runs`, `audit_artifacts`, `issues`, `issue_observations`, `metric_points`, `keyword_targets`, `keyword_snapshots`, `reports`, `provider_usage`, `alert_rules`, `notifications`. Add migrations, indexes, foreign keys, transaction boundaries and retention rules. Store credential references, not raw secrets; keep raw reports on disk under a controlled project directory.

Job states: queued, running, succeeded, partial, failed, cancelled. Persist scheduled time, attempt count, lease/heartbeat, timestamps, error and artifact references. Define restart recovery, bounded retry/backoff, cancellation, per-project concurrency, resource limits, overlap policy and idempotency. Store UTC timestamps and explicit schedule timezone. Avoid duplicate runs for the same monitor and scheduled slot.

| ID | Implementation task | Acceptance criteria |
|---|---|---|
| MON-01 | Project CRUD, configuration and safe artifact paths. | Two projects remain isolated; invalid URLs and path traversal rejected according to deployment policy. |
| MON-02 | Durable scheduler, executor and monitor registry. | Manual and scheduled jobs survive restart; duplicate slot does not create duplicate logical run. |
| MON-03 | Integrate existing audit, crawl, GSC, rank and CWV services. | Results and partial errors persist; no redundant engine implementation; mocked integration tests pass. |
| MON-04 | Snapshot storage, metric history and coverage. | Reports link to immutable source runs; history queries preserve dimensions; failed jobs cannot erase valid history. |
| MON-05 | Issue fingerprint and lifecycle. | Stable identities across equivalent runs; new, existing, resolved and reopened changes verified by fixtures. |
| MON-06 | Retry, lease recovery, timeout, cancellation and concurrency. | Tests cover interrupted jobs, duplicate workers, exhausted retries and cancellation without data corruption. |
| MON-07 | Provider quota, budget preflight and usage ledger. | Reuse existing rank/GSC quota logic; cache hits distinguished; paid calls gated by budget; unknown pricing disclosed; concurrent jobs cannot overspend configured reservations. |
| MON-08 | Alerts with deduplication and threshold configuration. | Critical issue event recorded once per dedup window; failed notification delivery retryable; no alerts from missing data alone. |
| MON-09 | Monthly aggregation and generation. | Date windows and timezone explicit; totals match source snapshots; repeat generation is deterministic for identical inputs. |
| MON-10 | CLI/MCP project and monitor controls. | Create/configure/list/run/history work; machine-readable output and meaningful errors; approval required for writes. |

### Default monitor presets (configurable, opt-in)

| Monitor | Default cadence | Source |
|---|---|---|
| Availability | 15 minutes | Lightweight HTTP probe |
| Robots/sitemap changes | Daily | Existing SEO Pro/sitemap helpers |
| Indexability | Daily, selected URLs | Crawl; GSC inspection separately quota-limited |
| GSC performance | Daily | GSC Search Analytics; respect reporting delay |
| Technical crawl/audit | Weekly | Crawl and sampled Lighthouse/SEO Pro |
| Rank and AI Overview | Weekly | Existing rank providers; paid live SERP opt-in |
| CWV | Weekly | Lab tests / CrUX independently |
| Full audit and report | Monthly | Configured engines, within scope and budget |

Content decay and advanced anomalies are follow-up monitors; existing GSC traffic-drop heuristics can be reused. Do not imply 24/7 operation when the local service is stopped.

### Issue identity and lifecycle

Fingerprint based on project, source/rule, canonicalized target URL and stable issue subject (e.g. normalized selector or affected asset where appropriate), not `auditId` or volatile evidence. Maintain first/last seen, occurrence count, severity, status, evidence history and manual disposition. Separate observation state (detected/not detected/not assessed) from workflow status (open/in progress/verifying/resolved/reopened/archived). Resolve automatically only when a successful comparable run covers the same target and rule; missing, failed, skipped or partial coverage is not resolution.

Gate: Demonstrate two projects, scheduled and manual runs, restart recovery, budget enforcement and issue transitions with deterministic fixtures. Verify no false resolution after partial or failed scans.

## 7. Phase 3 — Dashboard and operational UI (P0)

| ID | Screen / task | Acceptance criteria |
|---|---|---|
| UI-01 | Project list, creation, configuration | Create/select/edit project; show last run and monitor health. |
| UI-02 | Overview | Coverage-aware KPIs, trends, recent activity; no fabricated metrics. |
| UI-03 | Technical audit and issues | Reuse report components; drill down to evidence and URL; status changes persisted. |
| UI-04 | Performance and indexing | Lab/field labels, GSC inspection coverage, filtered history. |
| UI-05 | Rank tracking | Keyword filters, position history, GSC/live distinction, AI Overview observations. |
| UI-06 | Monitoring center | Enable/pause monitors, edit cadence, run now, view queue/history, cancel eligible jobs; real API integration. |
| UI-07 | Reports | Generate, preview, download HTML/PDF/CSV, compare runs. |
| UI-08 | Settings and notifications | Credential presence only, budget settings, alert history, delivery configuration. |
| UI-09 | API and SSE | Validated request schemas, pagination, stable errors, reconnect/resync, progress tied to persistent jobs. |
| UI-10 | Accessibility and packaging | Keyboard navigation, responsive layout, loading/error/empty states, packaged assets served without dev server. |

Content and expanded AI Visibility/Competitor screens are P1. The dashboard must not require a paid AI provider to function.

Gate: End-to-end scenario: create project -> configure monitor -> run -> view issues and metrics -> compare -> generate/download report -> restart and verify history. Test API validation, XSS, unauthorized access, and local-only binding. Remote mode is not release-ready until authenticated and hardened.

## 8. Phase 4 — Hardening and release (P0)

- Audit network egress for redirects, DNS/private addresses and browser subrequests; distinguish explicitly authorized local development targets from remote/untrusted targets. Do not break existing localhost audit workflows by default without an intentional migration.
- Mask secrets in logs, exports and errors. Prevent untrusted HTML/script injection and artifact traversal. Treat fetched page content as untrusted data, not agent instructions.
- Preserve WordPress explicit publish confirmation; monitoring is read-only by default. Fix actions remain scoped and approval-gated; document backup and rollback limitations.
- Verify existing content scorer and AI/GEO findings are described as heuristics, not Google ranking factors. Improvements to semantic scoring are deferred unless required for accurate reporting.
- Add CI for unit/integration tests, API/UI smoke tests, package installation and CLI/MCP contract regression. Document setup, backup/restore, scheduler operation, retention, provider costs, troubleshooting and upgrade path.
- Validate report outputs against real authorized test sites only when credentials and budget are supplied; otherwise record live API tests as blocked, not passed.

## 9. Proposed module boundaries and interfaces

```text
src/
  projects/       # Project service and repository
  monitoring/     # Scheduler, executor, monitor registry
  issues/         # Fingerprint, lifecycle, observations
  reports/        # Report schema adapters and aggregation
  storage/        # DB, migrations, artifact store
  notifications/  # Alert policies and delivery
  api/            # Hono routes and middleware
  export/         # Extend existing exporters
  cli/            # Extend existing commands
  mcp/            # Extend existing tool registry
apps/dashboard/   # Proposed dashboard application
packages/report-ui/ # Proposed shared report UI
```

Paths are indicative; use existing conventions after Phase 0. Keep core engines independent of dashboard and transport layers.

Proposed CLI (not existing commands):

```bash
seo-web dashboard --port 3100
seo-web project create example.com
seo-web project list
seo-web monitor add example.com --type technical
seo-web monitor list
seo-web monitor run example.com
seo-web monitor start
seo-web monitor history example.com
seo-web issues list example.com
seo-web report generate example.com --type monthly
seo-web report export <reportId> --format pdf
```

Proposed MCP tools: `seo_project_manage`, `seo_monitor_configure`, `seo_monitor_run`, `seo_monitor_status`, `seo_monitor_history`, `seo_issues_list`, `seo_issues_diff`, `seo_report_generate`, `seo_report_history`, `seo_metrics_query`. Confirm naming and input/output schemas before exposing public contracts. Mutating tools must clearly document effects and approval boundaries.

## 10. Milestones and release gates

| Milestone | Proposed version | Effort estimate | Exit gate |
|---|---|---:|---|
| Baseline + report contracts | 1.7.4 (if patch-compatible) | 10–16h | BASE and RPT-01 accepted |
| Report UI and exports | 1.8.0 | 20–30h | Phase 1 gate |
| Projects and monitoring | 1.9.0 | 25–40h | Phase 2 gate |
| Dashboard and issue management | 1.10.0 | 35–50h | Phase 3 gate |
| Hardening and documentation | 1.10.1 (if patch-compatible) | 15–24h | Phase 4 and final gate |

Total preliminary estimate: 105–160 engineering hours; target approximately 30 days, not a guaranteed deadline. Version numbers are proposals; apply semantic versioning based on actual compatibility and current HEAD. Do not publish releases or push changes without authorization.

## 11. Final definition of done

- All P0 tasks accepted with evidence or explicitly approved deferral; no unresolved critical security or data-integrity defects.
- Existing CLI, MCP, skills, native exports and tests remain functional; no unapproved breaking changes.
- Clean install, typecheck, full test suite, build, package smoke test and new end-to-end tests pass in the documented environment.
- Offline HTML report, PDF and CSV are generated and visually/data-verified; metrics reconcile with source fixtures.
- Persistent monitoring survives restart; no duplicate logical runs, false issue resolutions, silent failures or unbounded paid API usage.
- Dashboard operates on real stored data with functional controls and safe local defaults.
- No secrets exposed, no unauthorized publishing, no invented rankings or SEO guarantees.
- README, migration notes, examples and operational documentation updated.

## 12. Acceptance evidence template

Maintain an implementation log per phase (e.g. `docs/implementation-status.md`). For every task record:

```text
Task ID:
Status: NOT_STARTED | IN_PROGRESS | BLOCKED | ACCEPTED | DEFERRED
Baseline / implementation commit:
Files changed:
Acceptance criteria covered:
Test commands and actual exit codes:
Evidence paths (fixtures, report artifacts, screenshots, logs):
Known limitations / regressions:
Open decisions / approval reference:
```

Never report a command as executed unless it was actually run. Never mark a live provider test passed based only on mocks. Initial status of every implementation task in this plan is `NOT_STARTED`.

## 13. Post-P0 roadmap

After final acceptance, reassess demand and extend in this order: keyword intelligence (volume, difficulty, bulk discovery), competitor/topic intelligence, content quality and source verification, cross-platform AI visibility, then advanced automation and optional SaaS. Reuse the established report, monitoring, provider, and storage contracts. Keep customer-facing reports evidence-based and avoid guaranteed ranking, traffic or indexing claims.