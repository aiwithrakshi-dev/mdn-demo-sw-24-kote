# Kote queue and verification contract

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

This document describes the helpers owned by `server/kote/queue.ts` and `server/kote/verification.ts`. The parent bootstrap should call `ensureQueueSchema()` and `ensureKoteSchema()` during startup, then start one queue pump with the scan handler.

## Queue API

```ts
import {
  ensureQueueSchema,
  enqueueScan,
  enqueueJob,
  startQueue,
  cancelJob,
  recoverQueueLeases,
} from "./queue";

await ensureQueueSchema();
const scanJob = await enqueueScan(workspaceId, scanId, { ruleId, findingId });
const queue = startQueue(async (job, context) => {
  if (await context.isCancelled()) return;
  // Run the existing scan engine. Check context.isCancelled() between phases.
});
```

`enqueueScan(workspaceId, scanId)` is idempotent. Its durable unique key is `scan:<workspaceId>:<scanId>`; duplicate requests return the original job rather than creating a second scan. Optional `ruleId` and `findingId` are payload metadata for targeted rechecks. `enqueueJob` provides the same behavior for monitors and maintenance tasks when a caller supplies its own stable `jobKey`.

`startQueue(handler, options)` runs at most two handlers globally and at most one handler for any workspace. Claiming is performed inside a MySQL transaction with `SELECT ... FOR UPDATE SKIP LOCKED`. A claim increments `attempts`, sets `locked_by`, `locked_at`, `lease_until`, and `heartbeat_at`, and is fenced by the worker ID on every heartbeat and terminal update. A handler cannot complete a job after a stale lease has been recovered by another worker.

The default lease is 60 seconds. A heartbeat runs roughly every third of the lease and the handler can force one with `context.heartbeat()`. `context.isLeaseOwner()` is useful before committing long-running phase output. `context.isCancelled()` checks both the queue row and the associated `kote_scans` row, so the scan cancel route can stop a running scan between safe requests. The handler must still pass this callback to the scanner and check it at phase boundaries.

Transient failures (database/network timeouts, deadlocks, connection resets, and errors marked `{ transient: true }`) are retried up to three total attempts with 1s, 2s, and 4s exponential backoff (capped at five minutes). Non-transient failures and exhausted retries are terminal. A stale `running` row whose lease has expired is moved back to `queued` before another claim. `cancelJob(id)` marks queued or running jobs cancelled; cancellation and fencing updates include the worker ID so an old worker cannot overwrite a newer claim.

Every attempt creates a `kote_job_runs` row with `attempt`, `worker_id`, a safe job key/payload-key metadata object, status, timing, and a redacted/truncated error. The payload metadata deliberately stores only JSON key names, not token values or response bodies. `recoverQueueLeases()` is an optional cron/health-check hook; the queue also recovers stale leases before claims. `stop()` clears the local pump timer; it does not cancel durable jobs.

## Ownership verification API

```ts
import { checkOwnership, verifyOwnership } from "./verification";

const detail = await checkOwnership(appRow, workspaceId, requestLogger);
const verified = await verifyOwnership(appRow, workspaceId, requestLogger); // boolean
```

`verifyOwnership` is a boolean-compatible wrapper for scan code. It **never** falls back to `kote_apps.verified`; a current `kote_verifications` row and a fresh proof are required. `checkOwnership` returns `{ verified, method, reason, appId, workspaceId, lastCheckedAt, expiresAt, evidence }` for UI/admin use. Valid proofs set `kote_verifications.status='verified'`, set `last_checked_at`, expire after 30 days, and set `kote_apps.verified=true`. Failed checks set the app false and persist only a reason, masked token hint, URL/record name, response status, and match boolean. The token itself is never persisted in evidence or logs; only its SHA-256 hash is compared.

Supported proofs are:

- **DNS:** TXT at `_kote.<host>`, extracting the exact `kote-verify=<token>` value.
- **Meta:** the home page at the exact origin/base path, finding the actual `<meta name="kote-verify" content="...">` regardless of attribute order or quote style.
- **File:** the exact `origin/<basepath>/.well-known/kote-verify.txt` resource.

HTTP checks use the scanner's `safeGet`, which resolves and rejects private/loopback/cloud-metadata addresses for external sites and never follows redirects. Requests remain on the exact protocol, host, port, and base path. Only the exact demo keys `chai-corner` and `tutorly` receive the built-in loopback allowance, and only for `http://localhost:<PORT>/` or `http://127.0.0.1:<PORT>/` with their exact `/demo-apps/<demo-key>` base path. Any other demo key or mismatched runtime port/path fails closed.

Failed checks are rate-limited with an additive `failed_attempts` counter and an increasing `next_check_at` delay (15 seconds initially, capped at 15 minutes), preventing repeated origin/DNS load. A rate-limited request returns `reason: "RATE_LIMITED"` without performing another network request. Callers should show the masked `tokenHint` already present in the verification row, not the proof body.

## Parent integration notes

The existing API's route-level ownership check should import `verifyOwnership` and pass the scan/app row plus its workspace ID. The scan handler should be moved behind `enqueueScan`/`startQueue`; it should not start a second queue or launch a detached scan directly from the request handler. A cancellation route can continue updating `kote_scans.status='cancelled'`; the queue context observes that status. Monitor and cron code can use `enqueueJob` with stable keys and the same handler contract.
