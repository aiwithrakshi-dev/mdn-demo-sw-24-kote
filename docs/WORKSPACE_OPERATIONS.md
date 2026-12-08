<!-- Kote workspace operations · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->

# Workspace operations and native maintenance

This change adds two mountable Express modules. The parent bootstrap should call `ensureResourceSchema()` and `ensureMaintenanceSchema()` after the core schema, then mount `mountWorkspaceOperations(router)` and `mountMaintenanceRoutes(router)` on the `/api/v1` router. Finally, call `startMaintenance()` once after the queue is ready and keep its returned `stop()` for graceful shutdown.

## Workspace operations

- `GET /team` returns the current workspace's actual members. `POST /team/invites` accepts `{ email, role }` where the role is `member`, `admin`, `owner`, or `clientViewer`; only owners/admins may issue invites, and admins cannot issue admin invites. Invitation tokens are SHA-256 hashes, expire after seven days, are single-use through the existing invite acceptance transaction, and enqueue a simulated outbox payload. No email or webhook is sent.
- `POST /account/password` accepts `{ currentPassword, newPassword }`, verifies the current password, and writes a bcrypt cost-12 hash. It does not accept plaintext storage or tokens.
- `GET /integrations` and `PATCH /integrations/github` expose only a simulated GitHub adapter. The patch accepts a repository URL and enabled flag; it never accepts or stores a GitHub token and never makes an external call.
- `GET /workspaces` returns only workspaces for which the current user has a membership, along with the members in each workspace. `POST /auth/workspace-switch` accepts `{ workspaceId }`, verifies membership, and stores only that selected workspace ID on the hashed current session row. It cannot switch into an unowned workspace.
- `GET /data/export` (also `/workspaces/export`) returns a database-backed JSON export with passwords, password hashes, sessions, invitation hashes, ciphertext, IVs, auth tags, and token-like fields redacted or omitted. It has no branding or marketing text and is not a machine report format.
- Workspace deletion is deliberately fail-closed: the owner must supply a recent step-up and typed confirmation, but the endpoint returns `501 DESTRUCTIVE_DISABLED` before any existing workspace is invalidated. This prevents a partially implemented destructive path from deleting customer state.
- Demo reset accepts only owner step-up, demo workspaces `1` or `2`, and a `demo1`/`demo2` typed confirmation. It currently returns `409 RESET_REQUIRES_SEEDED_SCOPE` without writes because `seedDemoHistory` has a global marker and does not yet accept a workspace parameter. This is an explicit integration blocker, not a fake success: authentication, settings, rules, and the other workspace remain untouched.

All new request bodies use strict Zod schemas. Lookups are membership- and workspace-scoped. Cookie-authenticated mutations use same-origin checks.

## Videos

The resource schema stores and the `GET /videos` response flattens the actual manifest fields `mp4`, `mp4720`, `webm`, `captions`, and `chapterTrack`, alongside chapters, poster, duration, and metadata. A prepared manifest never changes `syncPassed` to true; that flag requires a real QA-passed render update.

## Native maintenance

`startMaintenance()` uses `node-cron` with `* * * * *` and also performs a startup drain for jobs already due. It is application-native only: it works while the Node process is running, has no separate daemon/service, and dormant autoscaled instances do not execute cron callbacks. Due work is recovered on the next startup drain. Each tick uses the MySQL named lock `kote:maintenance:minute` plus a locked maintenance row, so concurrent app instances do not duplicate the tick.

Maintenance effects are persisted and reported by `runMaintenance(reason)`:

- due daily/weekly monitors re-check ownership before scheduling; failed ownership disables the monitor and records an alert, so no scan is queued;
- the last completed scan profile is reused only with its still-present opt-in consent; missing consent safely downgrades to `standard` and ownership consent is explicit;
- expired encrypted test-account and policy-export rows are deleted;
- expired share links are revoked;
- accepted-risk findings whose expiry passed are reopened;
- old scan, finding, and request data is deleted according to workspace retention. Audit history is not appended with deletion promises or silently treated as append-only scan data;
- queued outbox rows transition to `simulated_sent` with a safe delivery marker. No external email is inferred from this status;
- webhooks are not delivered unless a future owner-supplied signed destination is present. `validateWebhookDestination()` applies the existing SSRF guard before such a destination could be used; this module makes no external call.

Platform admins can invoke `POST /maintenance/run` with optional `{ reason }`. The response contains the actual effect counts from that run, not a claimed queued operation. The maintenance route is intentionally separate from the scan queue and does not start another worker or daemon.

## Focused verification

`pnpm exec tsc --noEmit --pretty false` passes for the current tree. No server, browser, MCP, external account, or destructive-workspace test was started. Destructive workspace tests remain intentionally unrun; use a freshly created dummy workspace only after the seeded-reset contract is parameterized.
