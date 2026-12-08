<!-- Kote monitor atomicity · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->

# Monitor atomicity

## Contract

A due monitor is selected with an explicit tenant join: the monitor workspace must equal the app workspace. Ownership verification remains mandatory for every due monitor. The ownership worker performs network verification before the maintenance transaction starts; this avoids opening a second database connection while the global maintenance mutex is held.

The maintenance transaction re-reads and locks the exact monitor row. For an eligible monitor it inserts a scan, obtains that insert's ID with transaction-connection-local `LAST_INSERT_ID()`, enqueues the scan through the same transaction executor, and advances the monitor cadence in the same transaction. The queue uses its stable `scan:<workspaceId>:<scanId>` key. A queue failure therefore rolls back the scan and cadence together, while a repeated maintenance tick cannot enqueue a second scan after the cadence fence has committed.

The profile and allowlisted boolean consents come from the latest completed scan for the same workspace and app. `ownership` is always true for a queued scan; `supabase`, `twoAccount`, and `keepTestAccounts` are copied only when they were true in the source policy. A profile is reduced only when its corresponding opt-in consent is no longer present. A consented `two-account` or `full` monitor is not silently reduced to Standard when fewer than two unexpired test accounts remain: it is disabled and emits a `monitor.inputs_unavailable` alert with the non-sensitive reason `MISSING_TEST_ACCOUNTS`.

## Manual-run counterpart

`POST /api/v1/monitors/:id/run` is owner/admin-only and looks up an enabled monitor and its app in the caller's workspace. It now uses `createQueuedScan` rather than a newest-row selector: the response carries the exact scan and job identity from the same transaction. The source profile and boolean optional consents, including `keepTestAccounts`, are retained. Missing two-account inputs return `409 NEEDS_INPUT` with no scan/job; missing optional consent returns `409 CONSENT_REQUIRED` rather than silently downgrading a manually requested run. Ownership is still re-verified by the scan worker. Runtime coverage of this new path remains pending.

## Focused evidence

`server/kote/maintenance-atomic.test.ts` uses mocked database executors only. It covers:

- positive scheduling with an exact transaction-local scan ID and tenant-correct monitor joins;
- failed ownership, including monitor disablement and a `verification.failed` alert;
- missing required two-account inputs, including disablement and an explicit alert;
- queue failure rollback, proving the cadence update is not reached after enqueue failure; and
- repeated maintenance after the cadence fence, proving idempotent enqueue behavior.

Run only the affected checks with:

```text
pnpm exec vitest run server/kote/maintenance-atomic.test.ts
pnpm exec tsc --noEmit --pretty false
```

## Deliberate scope limits

This change does not implement certificate-expiry checks, header-drift checks, advisory refresh, webhook delivery, simulated email delivery, or published callbacks. Webhook delivery remains disabled and `validateWebhookDestination()` remains validation-only. Those are separate maintenance capabilities and must not be inferred from the monitor scan being queued. The test fixtures do not connect to the managed database, call a scanner, or execute a managed scan.
