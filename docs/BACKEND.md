<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->
# Kote backend status

The backend is an additive Express REST service under `/api/v1`, backed by the provisioned MySQL database through the existing Drizzle pool. Kote data lives in prefixed `kote_*` tables so the starter Manus OAuth `users` table remains untouched. `drizzle/0001_kote.sql` is the additive migration; startup also uses idempotent `CREATE TABLE IF NOT EXISTS` and seed preparation so a partially prepared database can recover without overwriting user edits.

## Working now

- Six seeded password accounts use bcrypt cost 12 and `Demo@12345`; sessions are random tokens with SHA-256 hashes in the database, HttpOnly `kt_session` cookies, 12-hour sliding expiry, lockout after five failures, logout invalidation, and a ten-minute password step-up endpoint.
- Pixelkatte Studio and Solo Maker have separate memberships, apps, clients, and query scopes. Client viewers are limited to their assigned client. Cross-workspace app and scan lookups return 404.
- Apps, ownership verification records, scans, scan requests, findings, fixes, monitors, alerts, rules, jobs, audit rows, and share-link storage are persisted. Every state-changing cookie request uses same-origin Origin/Referer validation. HTTPS preview requests receive `SameSite=None; Secure`; local requests use `SameSite=Lax`. Kote intentionally does not set `X-Frame-Options: DENY` because Cloud Preview embeds the app.
- Chai Corner and Tutorly are same-origin fictional demo apps served from `examples/demo-apps`. Standard scans make actual GET requests to those files/endpoints, log every request, parse the JavaScript fixture with Acorn, derive secret/source-map/header/access/dependency findings from response evidence, and never use a discovered key. Loopback is allowed only for these repository-owned demo targets; external origins go through DNS/private-address rejection and exact scope checks.
- Demo issue switches are persisted in `kote_demo_issues` and are exposed to platform-admin users through `/api/v1/admin/demo-apps`. Switching an issue changes the served bundle, source map, headers, or endpoint response; subsequent scans therefore re-evaluate the changed response rather than reading a preset finding array.
- `/api/v1/dashboard`, apps, app detail, verification, scan lifecycle/SSE/request logs, findings/status/recheck, fixes, monitors, clients, alerts, rules, reports JSON, admin queue status, `/api/v1/videos`, and public `/api/v1/demo-report` are available with the contract in `docs/API_CONTRACT.md`.
- API responses include `X-Built-By: mydesignnexus`, structured error envelopes, Zod validation for mutation payloads, and explicit “automated checks cannot prove business logic or app safety” report limitations.

## Remaining hard requirements

- Password reset and invitation endpoints are not yet wired to the simulated outbox; the durable token table exists, but email-link issuance and acceptance remain to be completed.
- Ownership verification currently creates durable method/token records and supports the built-in demo verification path. DNS TXT, meta-tag, and file retrieval checks for arbitrary external origins still need a production-safe verification worker with failed-attempt throttling.
- The queue tables and scan persistence exist, but scans currently execute in a bounded asynchronous runner rather than a separate row-locking worker with retries and node-cron monitor execution. A production deployment should add the worker lifecycle before enabling unattended rescans.
- CSV, SARIF, PDF, compare, public badge/share-link routes, test-account AES-GCM storage, policy-export cleanup, report retention/export/delete, and full Supabase/two-account checks remain to be completed. The implementation never claims these are complete and does not send writes or attack payloads.
- External crawling, source-map position mapping, advisory refresh, certificate checks, HMAC webhooks, and PDF rendering through Playwright are not enabled yet. The demo scanner is deliberately narrower and fail-closed.

## Validation

`pnpm exec tsc --noEmit` passes. `pnpm exec vitest run server/kote/backend.test.ts` covers the SSRF guard, exact scope guard, read-only method set, and redaction invariant. The managed-db smoke test confirms login, dashboard/app reads, cross-workspace 404 isolation, persisted scan rows, request logs, and six demo findings for Chai Corner.
