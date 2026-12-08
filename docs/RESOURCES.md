<!-- Kote resources · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->

# Kote resource routes

This document describes the resource module owned by this change: `server/kote/resources.ts` and the additive migration `drizzle/0002_resources.sql`. It deliberately does not modify `server/kote/api.ts`, `server/kote/db.ts`, the scanner, or the frontend.

## Wiring

The parent backend should call `await ensureResourceSchema()` once during bootstrap, after the existing Kote schema is available and before serving requests. It should then call `mountResourceRoutes(router)` on the `/api/v1` router. The root public helper intentionally registers only `/badge/:slug.svg`; the SPA must retain `/r/:token` and `/checked/:slug` for its designed React pages. The API router exposes `/api/v1/r/:token`, `/api/v1/checked/:slug`, and `/api/v1/badge/:slug.svg` for API-only consumers.

The module uses the existing `query`, `execute`, `hashToken`, and `newToken` helpers from `server/kote/db.ts` and the provisioned Drizzle connection from `server/db.ts`. No alternate database or static resource arrays are used.

## Implemented contracts

- `GET/PATCH /settings`: reads and updates the workspace name, retention days, and notification JSON. PATCH is owner/admin only and validates all fields.
- `GET /activity`: returns audit-log activity scoped to the current workspace and, for client viewers, only activities tied to their client’s apps/scans.
- `GET /fixes`: returns persisted fixes, scoped through the finding and app. Client viewers only receive fixes for their client.
- `POST /clients/:id/invites`: owner/admin only. It stores a SHA-256 token hash, `invite_role`, and `invite_client_id`, and queues a simulated email in `kote_outbox`. The raw token is returned only as `demoLink` when `DEMO_MODE=true`.
- `POST /auth/inviteaccept` and `/auth/invite-accept`: lock and consume a single-use invitation inside a database transaction, reject expired/used invites and existing accounts, require at least ten characters with a letter and digit, reject common demo passwords, hash with bcrypt cost 12, create the requested membership/client scope, and start an HttpOnly session.
- `POST/GET/DELETE /apps/:appId/test-accounts` and `POST/GET/DELETE /apps/:appId/policy-exports`: owner/admin, recent-step-up-only encrypted inputs. AES-256-GCM uses `MASTER_KEY` and associated data `${workspaceId}:${appId}`. The database stores only ciphertext, IV, and auth tag; list responses never return passwords or policy contents. `loadScanInputs(workspaceId, appId)` decrypts only in memory for the parent scanner, and `purgeScanInputs(workspaceId, appId, keep?)` removes expired inputs and optionally all inputs after a scan.
- `GET /outbox` and `GET /admin/outbox`: platform-admin-only database views of queued/sent outbox rows; no email is silently treated as sent.
- `PATCH /monitors/:id`: owner/admin monitor edits with workspace/app scoping.
- `POST /monitors/:id/run`: creates a persisted standard scan and queues a real `scan` job with payload `{ scanId }` for the parent worker instead of claiming that a scan ran.
- `POST /alerts/:id/read`: marks a scoped alert read idempotently.
- `GET /apps/:appId/compare` and `GET /compare`: compare two persisted scans by stable fingerprint and return new, fixed, reopened, or unchanged entries.
- `GET /reports/:scanId.json`: database-backed report JSON.
- `GET /reports/:scanId.csv`: database-backed CSV with escaped values.
- `GET /reports/:scanId.sarif`: SARIF 2.1.0 with no credit, footer, or marketing text in the machine payload.
- `GET /reports/:scanId.pdf`: renders actual app, scan, finding, and rule-title data with Playwright and A4/20 mm margins. If Chromium is unavailable it returns `501 PDF_UNAVAILABLE`, never a fake PDF.
- `GET/POST/DELETE /share-links` and `GET /share-links`: expiring, revocable, workspace-scoped links. Token hashes are persisted, optional passwords are bcrypt hashes, and the clear token is returned only on creation. Creation/revocation requires a recent step-up validated against the SHA-256 hash of the current `kt_session` and that session’s `step_up_until`.
- `GET /r/:token`: read-only, expiry/revocation/password checked report payload limited to the stored app/scan scope. Finding evidence is recursively redacted before export.
- `GET /badges/:slug`, `GET /badge/:slug.svg`, and `GET /checked/:slug`: badge state, dated summary, and public page sourced from app/scan/finding rows. The three states are `checked`, `issues`, and `stale`; a scan older than 30 days is stale. SVG labels include the latest check date. They say “Checked by Kote”, “High-risk issues open”, “No high-risk issues open”, or “Check older than 30 days”; they never claim “secure”. The public page has the small required credit.
- `GET /videos`: returns database-backed video metadata. `ensureResourceSchema()` reads the actual `film/media.json.videos[]` entries once when the table is empty and leaves `sync_passed=false` until a real QA-passed render is recorded.
- `POST /abuse-reports`: validates and stores a report for the scanner concern flow.
- Platform-admin-only actual database pages: `/admin/rules` (+ rule PATCH), `/admin/platforms`, `/admin/vuln-data` and `/admin/vuln`, `/admin/abuse`, `/admin/workspaces`, `/admin/watermark` (+ watermark PATCH), `/admin/system`, and `/admin/outbox`.

All mutation payloads are validated with explicit Zod-equivalent field checks in this module’s route handlers; malformed values return the contract error envelope. All lookups apply workspace scope and client-viewer scope, with missing/out-of-scope resources returning `404 NOT_FOUND`.

## Migration and schema bootstrap

`0002_resources.sql` adds invitation role/client columns, an optional share-link password hash, workspace settings, badges, platform fingerprints, vulnerability data, abuse reports, outbox, job runs, and the `kote_videos` metadata table. `ensureResourceSchema()` repeats the new tables idempotently and tolerates already-applied additive columns so an existing preview database can recover safely. The seed is insert-once: it does not overwrite a rendered film manifest or user edits.

## Security properties

- Session lookup uses `hashToken(kt_session)` and requires `expires_at > CURRENT_TIMESTAMP`; the session expiry slides only after a successful lookup.
- Sensitive share-link actions require the database session row to have `step_up_until > CURRENT_TIMESTAMP`; a user-supplied timestamp or an unhashed cookie cannot pass.
- Public shared reports never expose the share token hash or optional password hash. The token is hashed at rest.
- Findings use only stored redacted evidence. Export redaction additionally masks values under credential-like keys, and report JSON/CSV/SARIF do not append the mydesignnexus credit or other branding. The PDF intentionally includes the small credit required by the product specification.
- Invite passwords are never stored in plaintext and are hashed with bcrypt cost 12. Invitation tokens are single-use and stored as SHA-256 hashes.
- Public badge/report routes read actual database rows and do not contain seeded UI/resource arrays.
- State-changing cookie-authenticated routes enforce same-origin Origin/Referer checks.

## Verification performed

- `pnpm exec tsc --noEmit --pretty false` was run after implementation. It reaches unrelated pre-existing scanner errors in `scanner/demo-engine.ts` (`safeSignIn` export and an implicit `any`) and `scanner/safe-scan.ts` (Node lookup callback typing); the new resource module no longer contributes diagnostics.
- The existing focused backend scanner tests remain the appropriate fast regression suite: `pnpm exec vitest run server/kote/backend.test.ts`.
- Database integration should be run by the parent after mounting and calling `ensureResourceSchema()`, because this sandbox has no guaranteed `DATABASE_URL` and the parent owns server bootstrap.

## Integration caveat to resolve in core wiring

The legacy `api.ts` already registers `POST /clients/:id/invites`, `GET/POST /monitors`, `GET /clients`, `GET /alerts`, `GET /admin/system`, and demo toggles. This module intentionally does not duplicate the listed monitor/client/alert/demo routes. Its invite issuer is included because the legacy issuer does not persist `invite_role`, `invite_client_id`, or an outbox row; the parent must replace/remove that legacy invite handler or mount this resource handler before it. Likewise, the legacy JSON report and videos routes should be replaced or ordered behind this module if the new report/video behavior is required. No existing core file was edited here.
