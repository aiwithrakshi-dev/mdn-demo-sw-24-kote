<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Scheduled maintenance callback

The callback is implemented in `server/kote/scheduled-maintenance.ts` and is intentionally separate from the existing native maintenance scheduler in `server/kote/maintenance.ts`. It is a platform Heartbeat callback, not an application-native cron replacement.

## Parent bootstrap integration

The parent bootstrap must ensure the additive scheduled schema before serving the first published callback, and mount the route under `/api/scheduled`:

```ts
import { Router } from "express";
import {
  ensureScheduledMaintenanceSchema,
  mountScheduledMaintenanceRoutes,
} from "../kote/scheduled-maintenance";

// During startup, after the core Kote database is available:
await ensureScheduledMaintenanceSchema();

// During route setup:
const scheduled = Router();
mountScheduledMaintenanceRoutes(scheduled);
app.use("/api/scheduled", scheduled);
```

That produces `POST /api/scheduled/maintenance`. The convenience export `mountScheduledMaintenanceHandler(router)` registers the complete path directly for a parent that does not use a prefix router. The parent owns this mount and bootstrap call; this change does not modify `server/_core/index.ts`.

The parent subsequently integrated both calls into `server/_core/index.ts`: the router is mounted after the cookie parser and before public/resource/static fallbacks, and its schema is ensured before readiness. This source integration is not a live callback or schedule-registration pass; the coordinated runtime restart and issued-ticket proof are separate evidence.

`ensureScheduledMaintenanceSchema()` creates two additive tables:

- `kote_system_business_bindings`: the trusted scheduler-task-to-business binding. A usable row must have the returned `task_uid`, `purpose='maintenance'`, the current `project_id`, and `enabled=true`.
- `kote_scheduled_maintenance_runs`: durable invocation idempotency, lease ownership, status, and `last_result` state. Its unique `(task_uid, invocation_key)` key makes a retry of the same signed ticket idempotent without storing the JWT.

## Authentication and identity binding

The callback accepts only the platform cookie `app_session_id`. It does not accept Kote's opaque application session cookie, an `Authorization` header, a callback-body identity, or a body row ID.

Authentication is performed in this order:

1. Verify the cookie as an HS256 JWT using the server-only `MANUS_JWT_SECRET` through `jose`.
2. Require a numeric, unexpired `exp`, an `openId` beginning with `cron_`, and `appId === MANUS_PROJECT_ID`.
3. POST the exact JSON contract below to the runtime OAuth endpoint, with a bounded five-second timeout:

   ```text
   POST $MANUS_OAUTH_API_URL/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt
   Content-Type: application/json

   {"jwt_token":"<cookie value>","project_id":"<MANUS_PROJECT_ID>"}
   ```

4. Require a non-empty returned `taskUid`, and require the returned `openId` and `projectId` to match the verified ticket and current project.
5. Look up the maintenance binding only by that trusted returned `taskUid`, purpose, project ID, and enabled flag.

A missing or disabled binding returns `403 SCHEDULE_NOT_REGISTERED`. Binding registration is deliberately not exposed by this callback.

JWTs, OAuth response bodies, request bodies, passwords, and secrets are not logged or persisted. Durable run metadata contains only status, bounded result counts/codes, phase, timing, and lease information.

## Accepted versus completed

A concurrently leased invocation returns `202` with an explicit shape like this while the
original claimant still owns the lease:

```json
{
  "accepted": true,
  "completed": false,
  "status": "in_progress",
  "taskUid": "trusted-task-uid",
  "runId": 41
}
```

`accepted` never means `completed`. The first claimant keeps its HTTP request open while
bounded maintenance and queue drain run, and replies only after its fenced terminal result
is durable. It returns `200` with `completed: true` only for actual `completed` work. A retry
while a live lease exists returns `202` with `completed: false` and `status: "in_progress"`.
Terminal `failed` and `timed_out` results return truthful non-2xx responses (`500` and `504`,
respectively), so the scheduler can retry without the same invocation being run again; replay
returns that durable terminal result rather than duplicating side effects. The callback persists
terminal `completed`, `failed`, or `timed_out` state in `last_result`, fenced by the durable lease
owner and a live `lease_until > CURRENT_TIMESTAMP` check. Claim and terminal UPDATEs must each
report exactly one affected row (whether returned directly by Drizzle or as a MySQL
`[ResultSetHeader, fields]` tuple); a missing database fails with `503 DATABASE_UNAVAILABLE`,
while a lost or zero-row lease fence fails with `409` and a constant lease error code rather than
acknowledging completion.

The invocation key is a SHA-256 digest of the signed cookie. The raw JWT is not stored. If a callback process disappears after acceptance, the lease eventually expires and a later retry can reclaim the same durable invocation; an active concurrent callback cannot overwrite a newer lease.

## Bounded work and queue drain

The first claimant keeps the request open while it runs the existing `runMaintenance`
implementation and polls the existing durable queue only for a bounded window. The total
scheduled work window is 90 seconds, with at most a 20-second queue-drain window; both are
below the platform callback's approximately 125-second response-start limit. Those windows
cannot complete an arbitrary full scan, and queue polling is status/count metadata only; it does
not select arbitrary workspace rows from the request body.

The existing maintenance routine has no cancellation token. If it exceeds the work deadline, the callback records `timed_out`/`work_window_exceeded`; a timed-out in-flight operation cannot be forcibly cancelled by this wrapper. If queue work remains after the drain window, it records `timed_out`/`queue_drain_window_exceeded` with the remaining count. Therefore this endpoint does **not** claim that every scan or queue item completes before the callback, and it does not claim autoscaled work continues after a process is terminated. Existing queue leases and the next authenticated retry are the recovery mechanisms.

This callback does not create a schedule, call a schedule-management API, restart the server,
alter the existing queue or scan-runner, or run a separate queue worker. No external schedule
is registered and no external schedule pass is included in this change.

## Registration after publication

The application code and schema helper must be included in the first published version and verified before creating a Heartbeat schedule. After publication, register the schedule through the platform's supported Heartbeat surface with:

- callback path `/api/scheduled/maintenance`;
- a UTC six-field cron expression with at least a 300-second interval;
- the published application target;
- the returned `taskUid` inserted into `kote_system_business_bindings` with `purpose='maintenance'`, the exact `MANUS_PROJECT_ID`, and `enabled=true`.

There is **no actual schedule registration or schedule pass in this change**: no valid issued cron ticket exists in the fixture environment. Registration must happen only after the published route is available, and the binding must be created from the trusted returned schedule identity rather than from a callback request body.

## Fixture verification

`server/kote/scheduled-maintenance.test.ts` contains 14 mocked fixtures. They do not contact
OAuth, the managed database, the scanner, or the running queue. Their locally signed tokens are
not issued platform tickets, so these unauthenticated fixtures do not prove a live schedule or
live ticket issuance. The passing cases cover:

- wrong JWT algorithm;
- expired JWT;
- non-cron `openId`;
- wrong project;
- exact OAuth JSON request and lookup response mismatch;
- missing binding;
- trusted returned-task binding;
- zero-row claim failing closed;
- zero-row fenced terminal write failing closed;
- database disappearance before claim failing closed;
- forged body task/workspace IDs being ignored;
- concurrent callback lease handling and terminal idempotent replay;
- response lifetime through deferred work and bounded queue-drain metadata;
- parent-owned route mounting.

Verification commands:

```text
pnpm exec vitest run server/kote/scheduled-maintenance.test.ts --reporter=verbose
pnpm exec tsc --noEmit --pretty false
```


## Generation 10 managed-runtime evidence boundary — 4 December 2026

The coordinated Generation 10 restart was confirmed with PID `93205` ready at `10:35:18Z`. The live callback authorization checks reported:

- `POST /api/scheduled/maintenance` with no ticket: `401 SCHEDULE_AUTH_REQUIRED`.
- The same endpoint with a forged body `taskUid`: `401 SCHEDULE_AUTH_REQUIRED`.

These outcomes support the fail-closed authorization boundary only. No issued platform ticket, trusted returned `taskUid`, binding registration, schedule verification, schedule creation, public URL, or publication was observed. The callback remains distinct from a schedule-registration pass. The missing-ticket/forged-body checks do not establish maintenance completion, queue drain, retry behavior, or production scheduling.
