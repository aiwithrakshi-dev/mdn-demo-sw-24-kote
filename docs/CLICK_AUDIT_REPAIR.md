<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

# Click-audit harness repair

This document records the bounded harness repair only. It is not a Section 16 acceptance result, and it does not claim that the application’s full feature audit has passed.

## Exact changes

### Settling and evidence windows

`scripts/click-audit.ts` no longer treats a fixed 350 ms delay as settled. It tracks same-origin `/api/v1/` requests until `requestfinished` or `requestfailed`, excluding only SSE/event-source requests (including `/stream` and `text/event-stream`). It waits for `main`, browser fonts, zero non-SSE API requests, no known skeleton/loading selectors, and a non-`Loading` main heading. The bounded wait is 10 seconds with stable polling. Navigation, safe-control replays, and bounded form cases use this same window, so response 4xx/5xx evidence is collected after the API work that caused it.

Request, response, failed-request, and console/page-error buffers are reset at each navigation/action boundary. The active route is held in an event context, so runtime issues are attributed to the route that generated them rather than being reported as `login`. Each unexpected response is classified against the active route and role. Expected denials are narrow: invalid fixture-token routes may return exactly 400/401/403/404, and non-platform-admin requests to `/api/v1/admin/*` may return exactly 401/403. Other 4xx/5xx responses, including platform-admin admin failures and all 5xx responses, remain failures.

### Durable progress, interruption, and resume

The runner emits a progress line before and after every selected route and persists a redacted `click-audit.partial.json` / `click-audit.partial.md` snapshot before starting and after completing each route. Writes use a temporary JSON file and rename. SIGTERM/SIGINT marks the run stopped and persists the completed-route snapshot; it does not start another route. The snapshot contains only route/control/runtime evidence, never credentials or session-token fields.

Read-only runs may resume completed `role:routeId` results only when all of these match:

- audit schema version;
- package version;
- a content fingerprint of the repository’s tracked/untracked source files (excluding generated audit/output directories);
- base URL;
- mode (`readonly` only);
- selected roles in order; and
- route filter in order.

A mismatch discards the old partial snapshot. Full mode never resumes a partial result. A source change therefore cannot reuse previous route evidence.

### Targeted routes and dynamic fixture safety

The default inventory remains all 47 route entries. `--routes=` accepts route IDs or exact paths for targeted regressions; unknown filters fail closed. The seeded public badge path is now the actual `seeded-v1-app-1` slug.

Full-mode fixture routes are resolved from fixture-owned app, scan, finding, and badge IDs. The fixture creates those generated-prefix rows and cleanup remains ownership-scoped. If a fixture is missing any required route ID, full mode fails closed instead of falling back to `/app/apps/1`, `/app/scans/1`, `/app/findings/1`, or a seeded badge. No existing demo row is used as a mutation target.

The standalone fixture CLI now prints only generated IDs/slugs and counts. It does not print passwords, session tokens, or credential objects. Encrypted test-account rows are optional and are created only when an explicit valid project `MASTER_KEY` is present; the fixture does not derive or invent a fallback key. Environments that require encrypted fixtures without that project key fail closed rather than creating unverifiable data.

Controls remain individually attributable. Every safe control is replayed from a fresh route navigation, with request/response/navigation/visible-change evidence. Unsupported or mutation-adjacent controls remain explicitly `not-executed`; there is no blind destructive action path.

## Focused checks completed

The following checks were run without starting a server, restarting a server, invoking full mode, deleting/resetting demos, or claiming Section 16:

```bash
pnpm exec vitest run server/click-audit-harness.test.ts --reporter=dot
pnpm exec tsc --noEmit --pretty false
```

The focused suite covers the 47-route default, route filters, dynamic full-mode IDs, exact authorization/token denial handling, evidence redaction, and identity-checked read-only resume. TypeScript checking passed.

## Safe next invocation

After the parent’s coordinated generation-9 repairs are complete, use the existing server and run a targeted read-only regression first:

```bash
AUDIT_BASE_URL=http://127.0.0.1:3000 \
pnpm audit:click -- --routes=P-07,A-03,A-07,A-08,A-09 --roles=owner --output=audit-results/click-targeted
```

Then, if that targeted run is reviewed and authorized, the default read-only inventory remains:

```bash
AUDIT_BASE_URL=http://127.0.0.1:3000 \
pnpm audit:click -- --roles=owner --output=audit-results/click-readonly
```

Do not use `--full`, `CLICK_AUDIT_ALLOW_MUTATIONS=1`, fixture creation, demo reset/delete, or a server restart as part of this repair verification. Inspect `click-audit.partial.json` after an interrupted run and verify the build fingerprint, route progress, completed-route count, redaction, and exact runtime/response evidence before resuming.
