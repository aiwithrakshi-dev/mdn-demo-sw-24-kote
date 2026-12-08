<!-- Kote workspace lifecycle · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->

# Workspace lifecycle

This document describes the owner-only reset and delete paths implemented in `server/kote/workspace-lifecycle.ts` and mounted by `server/kote/workspace-operations.ts`. The implementation uses only the managed Kote application database. It does not call a native cloud deletion API, an external database, or an external service.

## Authorization and confirmation

Both mutations require a cookie-authenticated request with a same-origin write, the selected workspace membership, and the `owner` membership role. A platform administrator does not bypass workspace ownership; the workspace role must still be `owner`. The route parameter, when present, must equal the selected workspace ID in the authenticated request. A missing, mismatched, or malformed parameter is rejected before lifecycle work.

The current session must have a password step-up valid for ten minutes. Delete accepts the exact workspace name in `typedConfirm`. Demo reset accepts only the exact lowercase value `demo1` for workspace `1` or `demo2` for workspace `2`. The selected workspace is rechecked inside the lifecycle transaction against the requesting user’s owner membership.

## Reset demo data

Endpoints:

- `POST /api/v1/workspace/reset-demo`
- `POST /api/v1/workspaces/:workspaceId/reset-demo`

Request body:

```json
{ "typedConfirm": "demo1" }
```

Success payload shape:

```json
{
  "success": true,
  "reset": true,
  "workspaceId": 1,
  "invalidated": {
    "jobs": 0,
    "shares": 0,
    "sessions": 0
  },
  "seed": {
    "seeded": true,
    "marker": "kote-demo-history:seeded-history-v1-workspace-1",
    "workspaces": [1],
    "apps": 8,
    "scans": 48,
    "findings": 336,
    "fixes": 6,
    "monitors": 8,
    "alerts": 8,
    "badges": 8,
    "shareLinks": 2
  }
}
```

The counts are the deterministic fixture counts for workspace 1; workspace 2 has one app, six scans, 42 findings, one monitor, one alert, one badge, and two share links. The response is the actual transaction result, not an acknowledgement of queued work.

Before any reset write, the transaction verifies the immutable mapping for the selected workspace: workspace 1 is Pixelkatte Studio, workspace 2 is Solo Maker, the selected workspace’s fixed app IDs map to the expected names/workspaces/clients, and the selected workspace’s fixed client IDs map to the expected clients. A mapping mismatch returns `409 DEMO_MAPPING_MISMATCH` and rolls back without changes.

The reset takes the queue claim lock, refuses `409 WORKSPACE_JOBS_RUNNING` if a workspace job or scan is running, fences and cancels queued jobs, then deletes only the selected workspace’s operational children in dependency order. It removes test-account and policy-export inputs, share links, badges, outbox rows, job runs/jobs, fixes, findings, scan requests/scans, monitors, alerts, verifications, integrations, apps, clients, workspace activity, and workspace-scoped invitation tokens. Explicitly selected workspace sessions are invalidated. Memberships, users, authentication data, workspace settings, rules, and the other workspace are preserved.

The selected deterministic demo clients/apps/verifications are restored and scoped history is reseeded in the same transaction. The global startup marker `kote-demo-history:seeded-history-v1` remains untouched. Reset uses a per-workspace marker (`...-workspace-1` or `...-workspace-2`), removes only that marker as part of the reset, and re-inserts it last after all fixture rows succeed. A failure rolls back fixture rows and marker changes together.

## Delete workspace

Endpoints:

- `DELETE /api/v1/workspace`
- `DELETE /api/v1/workspaces/:workspaceId`

Request body:

```json
{ "typedConfirm": "The exact workspace name" }
```

Success payload shape:

```json
{
  "success": true,
  "deleted": true,
  "workspaceId": 123,
  "invalidated": {
    "jobs": 0,
    "shares": 0,
    "sessions": 0
  }
}
```

Deletion uses the same queue lock, running-work refusal, queued-job fence, and child deletion order. It then deletes the selected workspace settings, memberships, and workspace row. It does not delete users, password hashes, or sessions that are not explicitly bound to the deleted workspace, so a user’s memberships and access to other workspaces are not changed by this operation. No demo workspace is deleted by the verification described below.

## Seed-history contract

`seedDemoHistory()` retains its original no-argument startup behavior and global marker. It now also accepts `{ workspaceId: 1 | 2 }`, checks a per-workspace version marker, and returns only the selected workspace’s counts. `seedDemoHistoryInTransaction()` is used by reset so base restoration and history insertion share one managed MySQL transaction. Imports remain lazy: importing the module does not access the database.

## Verification performed

The following repository-only checks were run after the implementation:

```text
pnpm exec tsc --noEmit --pretty false
pnpm exec vitest run server/kote/backend.test.ts
```

Result: both commands passed; TypeScript emitted no diagnostics and the focused suite passed 4 tests.

No server, browser, MCP tool, seed command, reset request, delete request, or database mutation was run. In particular, existing demo workspaces 1 and 2 were not reset or deleted. No claim is made here that a managed-DB fixture transaction has passed; that test must be performed later against a freshly created isolated test workspace owned by a test account, followed by cleanup of that same fixture only.
