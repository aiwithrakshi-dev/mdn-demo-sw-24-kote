<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->
# Kote validation review

**Snapshot reviewed:** 4 December 2026, approximately 13:35 IST. **Scope:** read-only source review plus existing typecheck/unit tests. No database reset, delete, mutation, or production-readiness claim was made. This report is the sole validation output for this pass.

## Executive result

The repository currently typechecks and the narrow scanner-safety tests pass, but the requested managed web project is **not feature-complete or production-ready**. The material blockers are ownership enforcement for non-demo apps, a real persisted/resumable queue, a general response-derived scanner, the report/share/badge surface, and several frontend controls wired to absent or incomplete APIs. The live readiness smoke check could not be performed because nothing was listening on `127.0.0.1:3000` at review time.

## Passing evidence

- `pnpm check` passed (`tsc --noEmit`).
- `pnpm test -- --runInBand` passed: **3 files, 12 tests** (`server/platform.test.ts` 7, `server/auth.logout.test.ts` 1, `server/kote/backend.test.ts` 4).
- The existing backend tests cover basic private IPv4/link-local/metadata literals, basic origin/path scope, the allowed-method set, and one credential-like redaction case (`server/kote/backend.test.ts:8-32`). They do **not** prove DNS rebinding resistance, rate/size/time caps, queue recovery, ownership flows, roles, reports, or end-to-end demo scans.
- The current implementation does keep tenant IDs in the principal tables and has client-viewer joins for apps/findings/scans/monitors/alerts/dashboard in the current API slice. Those joins should be retained while the remaining resource lookups are completed.
- The current frontend copy avoids turning an empty report into a “secure” claim (`client/src/components/kote/WorkspaceResources.tsx:48,55`), and the public scanner page states the intended read-only limits (`client/src/pages/PublicPage.tsx:9`). These are copy-level positives, not proof that the backend enforces every stated limit.

## Prioritized confirmed gaps and minimal fixes

### P0 — ownership is not checked before every real scan

**Evidence:** `server/kote/api.ts:101-103` creates verification instructions and now exposes `/apps/:id/verification/check`, but `verifyOwnership` at `server/kote/api.ts:75-85` performs a real file check only for `chai-corner` and `tutorly`. For every other app it returns the persisted `app.verified` bit plus expiry without contacting DNS, the meta tag, or the verification file. The scan start path at `server/kote/api.ts:62-72` calls this function, so an external app marked verified can scan without a current proof. The frontend verify page only calls the instruction-creation endpoint (`client/src/components/kote/WorkspaceForms.tsx:42-46`) and has no “Check now” mutation to `/verification/check`.

**Minimal fix:** implement all three methods against the exact origin/base path, store only hashed proof evidence, invoke the same verifier immediately before queue execution and before each scanner request, and wire the frontend’s check button to the new check endpoint. A failed recheck must fail closed and must not set `apps.verified=true`.

### P0 — no real persisted queue or restart/resume behavior

**Evidence:** `kote_jobs` is created in `server/kote/db.ts:63-67` and only counted by `/admin/system` (`server/kote/api.ts:122`). Scan creation inserts directly into `kote_scans` and calls `void startScan(...)` (`server/kote/api.ts:104`); targeted recheck does the same (`server/kote/api.ts:112`). `startScan` runs in the request process (`server/kote/api.ts:62-72`), with no job insert, worker, row lock, retry, concurrency limit, cron, or restart recovery found in the reviewed implementation.

**Minimal fix:** enqueue scan/recheck/monitor/report jobs transactionally, run a worker that claims rows with a lock/lease, increments attempts, retries bounded failures, records `job_runs`, and resumes from the persisted phase after process restart. Do not report queue depth from a table that scan creation never populates.

### P0 — scanner is a fixed demo fixture, not the specified external scanner

**Evidence:** `scanner/demo-engine.ts:16-49` requests a hard-coded home page, `app.js`, source map, two Chai endpoints, and repeats a small set of phases. It does not use Playwright, crawl discovered routes/network calls, inspect cookies/assets/source maps generally, implement Supabase policy/table checks, two-account checks, dependency advisories, or the specified monitor/header/certificate work. A non-demo app uses `demoKey === "external"`, which skips the demo-only access/dependency branches and therefore cannot produce a meaningful general scan.

The findings are also partly synthetic: `scanner/demo-engine.ts:31-47` hard-codes endpoints and evidence such as `count: 3`, `columns: ["id", "name", "phone"]`, and dependency version `1.2.0`. `server/kote/api.ts:68-71` inserts each result for the scan and updates the app risk, but never compares fingerprints with the prior scan, marks fixed/reopened findings, or sets `fixed_scan_id`.

**Minimal fix:** separate a general scanner from the demo adapter; derive every finding and evidence field from the current response/asset analysis, implement the stated phases and caps, and run fingerprint reconciliation in a transaction. Keep the demo fixture only as a deterministic target, not as the scanner implementation.

### P0 — SSRF/scope enforcement is incomplete for the stated threat model

**Evidence:** `scanner/safe-scan.ts:13-17` resolves the origin once, then calls `fetch()` by hostname; it does not resolve and pin/check the destination IP for each request or protect against DNS rebinding. `inExactScope` uses a raw `pathname.startsWith(normalizedScope)` (`:15`), so `/app2` matches a `/app` scope. The private-address lists (`:10-12`) omit several special-use ranges and IPv4-mapped IPv6 handling. The built-in demo bypass (`:14`) trusts any `127.0.0.1`, `localhost`, or `::1` origin when the caller supplies a demo key; it is not tied to a canonical allowlist of the two built-in app origins.

**Minimal fix:** canonicalize path segment boundaries, resolve each outbound URL and connect through an IP-checked agent/request layer, re-check redirects and DNS, reject all special-use/private/mapped forms, and allow only a server-owned demo-origin allowlist for the demo bypass. Add tests for rebinding, encoded paths, `/app2`, IPv4-mapped IPv6, CGNAT, benchmark/documentation ranges, and redirect destinations.

### P0 — report, sharing, badge, and comparison contracts are not implemented

**Evidence:** the backend route list ends with only `/reports/:id.json` (`server/kote/api.ts:120-126`). There are no CSV, SARIF, PDF, share-link create/revoke/public-report, badge SVG/public badge page, compare, or monitor update/delete routes in the current API. `client/src/components/kote/WorkspaceResources.tsx:55` nevertheless renders links to `.csv`, `.sarif`, and `.pdf`; those links are currently dead. `client/src/pages/App.tsx:12` routes `/checked/:slug` and `/r/:token` to a page, but `client/src/pages/PublicPage.tsx:8-9` calls API paths that have no matching backend routes. `/badge/:slug.svg` is not in the React route list at all.

**Minimal fix:** implement and test each contract route before exposing its control, including expiring/revocable hashed share tokens, client-scope checks, SARIF 2.1.0, CSV, Playwright PDF/501 fallback, badge state rules, and compare classification. Until then, hide or disable the corresponding controls with a truthful reason rather than shipping dead links.

### P1 — client isolation has a remaining verification lookup gap

**Evidence:** most current client-viewer list queries are filtered, but `GET /apps/:id/verification` at `server/kote/api.ts:103` queries only `workspace_id` and `app_id`; it does not first apply `scopedApp`. A client viewer who knows another app ID in the same workspace can receive that app’s verification metadata/instructions. The app-create route at `server/kote/api.ts:99` also accepts `clientId` without checking that the client belongs to the current workspace.

**Minimal fix:** call `scopedApp` before every app-child lookup, including verification, and validate `clientId` with a same-workspace client query before insert. Add cross-client and cross-workspace tests for every child endpoint.

### P1 — authentication/security requirements remain incomplete

- The CSRF host comparison is unsafe: `server/kote/api.ts:60` uses `new URL(source).host.endsWith(host)`, which permits a hostile suffix such as `evil-example.com` when the request host is `example.com`. Compare normalized exact origin/host and handle malformed `Origin`/`Referer` without an uncaught exception.
- Password validation is only `min(10)` in `server/kote/api.ts:24,93,95`; it does not enforce the required letter/number/common-password rules. Apply one shared password schema to signup/reset/invite acceptance.
- `hasRecentStepUp` is now used for opt-in scans (`server/kote/api.ts:104`), but deletion/share-link/test-account/policy-export actions are absent, so the required step-up coverage cannot be demonstrated. There is no invite acceptance endpoint; the invite UI deliberately throws “Invitation acceptance is not available” (`client/src/pages/Auth.tsx:73-80`).
- The implementation does not show the required audit writes for verification checks, scan consent/status changes, share/export actions, or reset/invite completion. Add audit events as part of the same transactions as those mutations.

### P1 — opt-in profiles and live scan controls are only partially wired

**Evidence:** the frontend presents Supabase/two-account/full profiles and a password field (`client/src/components/kote/WorkspaceForms.tsx:50-54`), while the backend validates only the profile/consent shape and then calls the same `scanDemoApp` path (`server/kote/api.ts:26,104`; `scanner/demo-engine.ts:23-49`). The scanner has no Supabase, policy-export, test-account, or two-account implementation. The SSE endpoint (`server/kote/api.ts:108`) emits only repeated `scan.progress` snapshots and terminal events, not the contract’s `finding.created`; the report UI polls every 2.5 seconds and explicitly says progress is not returned (`client/src/components/kote/WorkspaceResources.tsx:53-55`). The backend has cancel, but the report UI exposes no Cancel control (`:55`).

**Minimal fix:** implement persisted opt-in inputs and encrypted lifecycle, consume profile/consent in the worker, emit finding events, subscribe to SSE, and add a role-aware cancel control with cancellation checks between requests and phases.

### P1 — frontend exposes controls that are absent, dead, or not role-aware

**Evidence:** resource metadata calls `/api/v1/fixes`, `/api/v1/activity`, and `/api/v1/settings` (`client/src/components/kote/WorkspaceResources.tsx:13-20,72-77`), but the backend has no corresponding routes in `server/kote/api.ts:88-126`. Monitor toggle calls `PATCH /monitors/:id` (`WorkspaceResources.tsx:34-37`), also absent. Data settings explicitly says export/deletion controls are not exposed (`:83`). Finding detail has only Recheck/fix controls and no status action despite the backend status endpoint (`:59-63` versus `server/kote/api.ts:111`).

`WorkspaceShell` renders the complete primary navigation and “New scan” for every role (`client/src/components/kote/WorkspaceShell.tsx:47-58,122-132,159`); app overview always renders Verify/New scan (`client/src/components/kote/WorkspaceResources.tsx:48`), and finding detail always renders Recheck (`:63`). Server-side rejection is not a substitute for the specified hide/disable-with-reason behavior for client viewers and members.

**Minimal fix:** either implement each API before exposing it or remove the control; derive a capability map from `/auth/me`, hide/disable controls by role and scope, and add visible reasons. Add status controls, deletion with step-up, data export/deletion, and real settings only when their APIs exist.

### P2 — film/public delivery is not evidenced

**Evidence:** the repository has `film/script.json`, audio fragments, and storyboard material, but no rendered MP4/WebM, poster, captions, chapters, transcript, `media.json`, `SYNC_REPORT.md`, or `QA.md` in the reviewed `film/` tree. The API catches a missing `film/media.json` and returns a placeholder message (`server/kote/api.ts:125`); landing playback falls back to missing `/media/kote-product-film-720p.mp4`, `/media/poster.webp`, and `/media/captions.en.vtt` (`client/src/pages/Landing.tsx:18`). Therefore the required 100–130-second film, embedded media, captions/chapters, and sync evidence are not passing artifacts.

**Minimal fix:** render and publish the required media files, add the manifest and range-serving paths, run the sync/QA checks, and only then keep the landing film control enabled.

## Review boundary and next validation gate

No live login, GET, database query, scan, or restart test was claimed because `curl -sS -i http://127.0.0.1:3000` failed with connection refused during this snapshot. The next gate should first bring the app to a confirmed `ready200` state, then execute read-only end-to-end checks for all six demo accounts, ownership failure/recheck, client-viewer isolation, persisted queue restart, full Chai/Tutorly scans, cancellation, findings reconciliation, every report/share/badge format, and the frontend click audit. Passing TypeScript and the 12 narrow tests must not be reported as production readiness.
