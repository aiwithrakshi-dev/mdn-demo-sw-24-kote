<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->
# Kote REST API contract

Base URL: `/api/v1`. Responses use camelCase and numeric IDs. All protected resources are workspace-scoped. Errors always use `{ "error": { "code": "CODE", "message": "Human-readable message", "fields": { } } }`; `fields` is optional. `X-Built-By: mydesignnexus` is sent on API responses.

## Authentication

`GET /auth/me` returns `{ user, workspace }` or `401 AUTH_REQUIRED`.

`POST /auth/login` body `{ email, password }` returns `{ user, workspace }` and sets an HttpOnly `kt_session` cookie. Passwords are checked with bcrypt cost 12. Five failed attempts lock the account for 15 minutes. `POST /auth/logout` clears the session and returns `{ success: true }`.

`POST /auth/signup` body `{ email, password, name, workspaceName? }` creates a workspace and owner and returns `{ user, workspace }`. `POST /auth/forgot-password` body `{ email }` always returns `{ success: true }`; demo mode includes a reset link in `demoLink`. `POST /auth/reset-password` body `{ token, password }` consumes a single-use token. `POST /auth/step-up` body `{ password }` returns `{ success: true, expiresAt }`; sensitive actions require a recent step-up.

`user`: `{ id, email, name, role, theme }`. `workspace`: `{ id, name, plan, agency, watermarkOn }`.

## Dashboard and workspace

`GET /dashboard` returns `{ workspace, apps, findings, scans, monitors, alerts, clients, activity, stats }`, where collection fields are arrays and `stats` includes `{ totalApps, openFindings, criticalFindings, highFindings, scansThisMonth, monitoredApps }`.

`GET /apps` returns `{ apps, nextCursor }`. `POST /apps` body `{ name, origin, scopePath?, platform?, repoUrl?, clientId?, tags? }` returns `{ app }`. `GET /apps/:id` returns `{ app, findings, scans, monitors }`. `DELETE /apps/:id` requires owner step-up. `POST /apps/:id/verify` body `{ method: "dns" | "meta" | "file" }` starts/returns `{ verification }`; `GET /apps/:id/verification` returns `{ verification, instructions }`.

App shape: `{ id, workspaceId, clientId, name, origin, scopePath, platform, platformConfidence, repoUrl, tags, riskLevel, lastScanId, verified, createdAt, updatedAt }`.

## Scans

`POST /scans` body `{ appId, profile: "standard" | "supabase" | "two-account" | "full", consents: { ownership: true, supabase?: true, twoAccount?: true }, password? }` returns `{ scan }`. Ownership is rechecked immediately and before every request; unverified or unsafe origins fail closed. Members may run standard scans only; Supabase/two-account/full requires owner/admin and step-up.

`GET /scans/:id` returns `{ scan, findings, app }`. `GET /scans/:id/stream` is SSE with `scan.progress`, `finding.created`, `scan.completed`, `scan.failed`, and `scan.cancelled` events; each event is JSON. `POST /scans/:id/cancel` returns `{ scan }`. `GET /scans/:id/requests` returns `{ requests, nextCursor }`, with method, URL, purpose, statusCode, bytes, durationMs.

Scan shape: `{ id, appId, profile, consents, status, phase, startedAt, finishedAt, pages, requests, bytes, error, createdAt }`. Scanner requests are GET/HEAD/OPTIONS only, rate-limited and scope/SSRF checked; response bodies are discarded after analysis and never persisted.

## Findings and fixes

`GET /findings` supports `appId`, `scanId`, `severity`, `status`, `cursor`, and `limit` (maximum 100). It returns `{ findings, nextCursor }`. `GET /findings/:id` returns `{ finding, app, rule, fixes }`. `POST /findings/:id/status` body `{ status: "open" | "fixed" | "acceptedRisk" | "falsePositive", reason?, acceptedUntil? }`; members may mark fixed/false positive but only owner/admin may accept risk. `POST /findings/:id/recheck` queues a targeted safe recheck and returns `{ scan }`.

`POST /findings/:id/fixes` body `{ kind: "prompt" | "sql" | "config" | "patch" | "pullRequest", builder? }` returns `{ fix }`. Simulated pull requests are labelled `simulated: true`; patches never contain secrets. `GET /fixes` returns `{ fixes, nextCursor }`.

Finding shape: `{ id, appId, scanId, ruleId, severity, confidence, fingerprint, location, evidenceRedacted, status, statusReason, acceptedUntil, firstSeenScanId, lastSeenScanId, fixedScanId, createdAt, updatedAt }`. Evidence is redacted and stores no complete secrets, tokens, passwords, or response rows.

## Monitors, clients, alerts, sharing, exports

`GET /monitors` returns `{ monitors }`; `POST /monitors` body `{ appId, cadence: "daily" | "weekly", checks? }`; `PATCH /monitors/:id` accepts the same fields plus `{ enabled? }`; `DELETE /monitors/:id` disables it. `GET /alerts` returns `{ alerts, nextCursor }`; `POST /alerts/:id/read` returns `{ alert }`.

`GET /clients` returns `{ clients }`; `POST /clients` body `{ name, contact? }`; `POST /clients/:id/invites` body `{ email, role?: "clientViewer" }` returns `{ invite, demoLink? }`. Client viewers can only see apps assigned to their client and cannot mutate workspace data.

`POST /share-links` body `{ scope: "app" | "scan" | "report", appId?, scanId?, expiresInDays, password? }` requires step-up and returns `{ shareLink }`; `DELETE /share-links/:id` revokes it. Public `GET /r/:token` returns a read-only report limited to the link scope. `GET /reports/:scanId.json`, `/reports/:scanId.csv`, `/reports/:scanId.sarif` return downloads; `GET /reports/:scanId.pdf` returns an A4 PDF when Playwright is available, otherwise a safe 501 response. Public `GET /demo-report` returns clearly labelled seeded Chai Corner demo data sourced from the database.

`GET /badges/:slug` returns `{ badge }`; public `GET /badge/:slug.svg` and `GET /checked/:slug` never say “secure” and expose only status/date/count summary.

## Rules and public resources

`GET /rules` returns `{ rules }` and is public. `GET /rules/:id` returns `{ rule }`. `GET /activity` returns `{ activity, nextCursor }`. `GET /settings` returns `{ workspace, retentionDays, notifications }`; `PATCH /settings` is owner/admin only. `GET /admin/*` endpoints are platform-admin only and return `403 FORBIDDEN` for all other roles.

## Permission summary

Platform admin: admin console only. Owner: all workspace operations. Admin: workspace/team/apps/scans/fixes/monitors, but not destructive workspace operations. Member: add/verify apps, standard scans, fixes, mark fixed/false positive, read reports. Client viewer: read-only reports for assigned client's apps only. Every resource lookup applies both workspace and client scope; cross-workspace and cross-client access returns `404 NOT_FOUND`.

## Security and consistency guarantees

CSRF is checked for cookie-authenticated state-changing requests using same-origin `Origin`/`Referer`; `kt_session` is HttpOnly and uses `SameSite=None; Secure` when the external request is HTTPS (including forwarded HTTPS preview), otherwise `SameSite=Lax`. Sessions store only a SHA-256 token hash, slide for 12 hours, and are deleted on logout/expiry. Tokens for reset/invites/share links are hashed at rest. Test-account credentials and policy exports use AES-256-GCM under `MASTER_KEY` and are deleted on schedule. Database-backed queue rows are locked before work; scans are resumable and idempotent. No scanner request uses a found secret, sends attack payloads, fuzzes, brute-forces, writes customer data, follows an out-of-scope redirect, or targets private/link-local/metadata addresses.
