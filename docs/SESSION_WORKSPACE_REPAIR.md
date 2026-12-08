<!--
  Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
  mydesignnexus
-->
# Session workspace repair evidence

## Scope

This note records the bounded source repair for the legacy `GET /api/v1/auth/me` handler and the API-owned monitor cadence initialization. It reports source and mocked-handler evidence only; it is not a production, deployment, HTTP, database, browser, restart, or full-role acceptance claim.

## Source-confirmed findings and repairs

Before the repair, `server/kote/api.ts` selected the first membership with `ORDER BY m.workspace_id LIMIT 1` and did not select `kote_sessions.workspace_id`. The workspace-switch handler writes that session field, so the legacy auth path could return a different workspace after a switch.

The repaired auth helper now:

- selects `s.workspace_id` with the authenticated session;
- validates an explicit session workspace ID and fails closed for invalid values;
- queries the membership with `m.user_id = ... AND m.workspace_id = ...` when the session contains an explicit workspace;
- does not fall back to the first membership when that explicit workspace has no membership/workspace join row;
- preserves the existing 12-hour sliding session renewal only after a valid membership is found; and
- keeps a platform admin's `/auth/me` response platform-admin-only, omitting tenant workspace data rather than presenting a customer workspace context.

The repaired auth logic is in `server/kote/api.ts:312-356`; the response boundary is in `server/kote/api.ts:505-518`.

The API-owned `POST /api/v1/monitors` handler now maps validated `daily` to a parameterized one-day interval and `weekly` to a parameterized seven-day interval while retaining the existing insert and response flow (`server/kote/api.ts:1493-1521`).

## Mocked fixture evidence

`server/kote/session-workspace.test.ts` directly invokes the mounted auth/me handler with mocked database helpers and realistic snake_case MySQL result rows. It covers:

1. Two memberships returned in reverse order: the session-selected workspace and exact membership role are returned, not the first row (`:139-165`).
2. Deleted and unauthorized selected-workspace bindings return `401 AUTH_REQUIRED` and do not renew the session (`:167-184`).
3. The same user identity remains stable while the mocked session workspace changes, and the returned workspace/role follows the switched session binding (`:186-211`).
4. A platform-admin session remains `role: "platformAdmin"` and receives no tenant workspace field (`:213-225`).

`server/kote/monitor-cadence.test.ts` directly invokes the API-owned POST monitor handler and asserts both daily/weekly cases use a parameterized `DATE_ADD(... INTERVAL ? DAY)` with parameters `1` and `7` (`:91-112`).

## Checks run

- `pnpm exec vitest run server/kote/session-workspace.test.ts server/kote/monitor-cadence.test.ts` — **2 test files passed, 7 tests passed**.
- `pnpm check` — **passed** (`tsc --noEmit`).

No server restart, HTTP request, live database query, browser capture, build, seed reset, Git operation, or production/deployment validation was performed.
