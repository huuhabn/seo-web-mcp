# ADR — Reporting and monitoring architecture

Status: selected for incremental implementation. Baseline: `85eec5b628fb9980ec3dcb6ac7867b2da7140ab7`.

## Frontend and packaging

Keep the existing single TypeScript package. Keep the versioned report model independent of DOM and CLI/MCP. Build shared React report views with Vite in library mode, then inline the emitted JS and CSS into standalone HTML with embedded report data. The dashboard can import the same views. Keep tables as the accessible view of chart data. Start with native controls and small charts. Add Tailwind, shadcn/ui, ECharts or TanStack components only where a report or dashboard screen justifies the resulting dependencies and bundle size. A plain HTML renderer would minimize dependencies, but a separate implementation of interactive report views would add maintenance and drift between dashboard and exported HTML.

Include compiled UI assets under the existing published `dist/` tree and preserve `bin/seo-web.mjs` and all aliases. Check package content and install a packed tarball before accepting RPT-10. Leave the Lighthouse HTML export on its existing path and expose the versioned UI through an additive interface. Use Chromium through the existing Puppeteer pool for A4 PDF, subject to file-loading, offline, and print tests. Dashboard transport can use Hono with shared Zod schemas, REST for commands and queries, and SSE for progress and resynchronization. Bind to loopback by default.

## Storage and migrations

Choose Node’s built-in `node:sqlite` for the local service. It avoids a second native binary and dependency installation step. Import it through the storage entry point so legacy commands can retain their startup behavior. Its synchronous API requires short statements and transactions. Keep network and browser work outside the DB transaction. Node 22 may emit an experimental API warning, so pin the supported Node floor in CI. A native addon such as better-sqlite3 would require a verified prebuild matrix or toolchain, while a WASM database would need additional care for durable files and cross-process writes. Neither is currently required. Verify macOS 12.7.6 Intel, the matching Node binary and Chromium separately before claiming support.

Keep immutable raw artifacts under an application-owned data root, with generated relative names and structured metadata in SQLite. Enable foreign keys per connection and WAL on a local filesystem. Apply numbered migrations in order, recording each migration within its transaction. Take a consistent database and artifact backup before migrations, verify schema compatibility at startup, and use the backup for rollback. Retain existing file stores for legacy callers. Import their data through idempotent adapters with source IDs and explicit availability.

## Scheduling and recovery

Run one local service with a persisted queue. Record schedule timezone and UTC slots and enforce a unique monitor/slot key. Claim work in a short write transaction using a lease token and heartbeat. Fence completion by the same token so an expired process cannot overwrite a newer attempt. Recover expired leases at restart, with bounded attempts and backoff. Put per-project overlap and budget reservations in the same transactional decision as the claim. Commit result metadata after staged artifacts are complete. Clean up unreferenced files conservatively after interrupted writes. Treat cancellation and partial runs as explicit states and preserve previous valid observations. Tests for duplicate slots, lease rotation, artifact recovery, and restarts are required before monitoring acceptance.

A timer-only approach loses work while the service is unavailable. A separate task broker adds operational dependencies before the local service needs distributed workers. While the service is stopped, missed slots remain subject to a documented catch-up policy.
