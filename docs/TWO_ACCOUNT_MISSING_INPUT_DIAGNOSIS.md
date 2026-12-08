<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Two-account missing-input diagnosis

Status: **passed**. Checks: **6 passed**, **0 failed**, **0 blocked**.

## Evidence boundary

This bounded probe uses one fresh generated Chai fixture only. Its scan and finding rows are synthetic rendering fixtures (`syntheticFixture: true`, `executed: false`, `evidencePolicy: never-executed`). The probe never queues a scan and makes no claim of actual HTTP worker proof.

The fixture verification hash is prepared from the SHA-256 hash of the sanctioned built-in demo file response. The raw token is discarded and never written to output. Preparation remains pending/executed:false until the worker re-verifies ownership; it does not claim production external-origin proof.

Only safe metadata is persisted: Kote scan/finding identifiers, statuses, counts, SHA-256 fingerprints/hashes, request method/purpose/status/counters, and sanitized phase details. No raw cookie, password, secret, token, response body, demo record ID, row value, or credential is persisted.

Protected snapshots compare only the selected metadata fields for users, workspaces, rules, demo issues, scans, findings, jobs, scan requests and job runs. They are not an exhaustive snapshot of every table or column. All demo switch values and all other demo issue timestamps are included. Only the expressly toggled Chai IDOR switch's updated_at is excluded because legitimate apply/restore calls advance its audit timestamp. The original enabled value is restored and verified before fixture users/sessions are removed; failure to confirm restoration retains the fixture for recovery.

## Diagnosis

The original v2 timeout's first status response was not retained before the dialog wait, so that particular response and its immediate cause cannot be recovered or conclusively classified as a product or harness failure. A source-confirmed expiry-helper defect was found during this new diagnostic: it filtered the browser-login session by fixture `workspace_id`, although that session stores the workspace as NULL, and could therefore match zero rows without asserting the update. This explains an unreliable expiry setup, but is not per-response proof of what v2 returned. The harness now targets the exact current session token and verifies the expiry readback. The fresh probe confirmed the expected product path: first `403 STEP_UP_REQUIRED`, visible password dialog, then `409 NEEDS_INPUT` after the correct password, with no scan/job and no finding change. The old v2 full run remains failed.

No product defect is confirmed by this probe. It uses synthetic rows only, does not run a worker, and does not toggle the global demo vulnerability.

## Exact next step

Keep the product unchanged. If full runtime acceptance is required, run the existing full command only after the parent preserves the v2 full report; do not relabel the prior v2 result as passed. The bounded probe result itself is complete at `output/reports/two-account-missing-input-v1/results.json`.

## Parent execution contract

The parent supplied the already-running product. This probe never starts or restarts the source or queue worker and never toggles the global Chai demo vulnerability:

```bash
KOTE_BASE_URL=http://127.0.0.1:3000 KOTE_TWO_ACCOUNT_OUT=output/reports/two-account-missing-input-v1 pnpm tsx scripts/two-account-recheck-audit.ts --generation10-ready --missing-input-only
```

The live queue worker must already be available. Each scan has a 240-second timeout and the whole run has a 20-minute deadline. No source flag is polled and no schedule is created.

## Assertions

| Check | Status | Duration | Sanitized details |
|---|---:|---:|---|
| baseline.safe-metadata-fingerprint | pass | 0 ms | `{"tables":["users","workspaces","rules","demoIssues","scans","findings","jobs","scanRequests","jobRuns"]}` |
| fresh-fixture-and-inputs | pass | 0 ms | `{"workspaceCount":2,"roleCount":6,"accounts":2,"policies":1,"syntheticRows":true}` |
| missing-input-own-synthetic-full-fixture-prepared | pass | 0 ms | `{"profile":"full","consents":"all boolean true","syntheticFixture":true,"executed":false,"workerProof":false,"findingRule":"KT-AC-002","scopedPath":"/demo-apps/chai-corner/api/orders/2"}` |
| missing-input-step-up-expiry-readback | pass | 0 ms | `{"expired":true,"readbackCount":1,"cookiePersisted":"[REDACTED]"}` |
| missing-input-first-403-step-up-then-409-no-queue | pass | 0 ms | `{"firstStatus":403,"firstCode":"STEP_UP_REQUIRED","dialogVisible":true,"retryStatus":409,"retryCode":"NEEDS_INPUT","setupHref":"/app/apps/150017/scan","noNewScanOrJob":true,"findingCountUnchanged":true,"pageErrorCount":0,"responseBodiesRetained":false,"actualHttpWorkerProof":false}` |
| missing-input-unrelated-users-workspaces-rules-and-history-unchanged | pass | 0 ms | `{"baselineFingerprints":9,"fixtureHistoryDeleted":true,"globalDemoIssueTouched":false}` |

## Safe run metadata

```json
{
  "generatedAt": "2026-12-04T11:02:15.401Z",
  "finalStatus": "passed",
  "apiCalls": 4,
  "elapsedMs": 58101,
  "fixture": {
    "fixtureId": "20261204110129-cc8cecb88d",
    "workspaceIds": [
      150019,
      150020
    ],
    "appId": 150017,
    "initialScanId": null,
    "negativeScanId": null,
    "reopenedScanId": null,
    "initialFindingId": null,
    "reopenedFindingId": 60518,
    "monitorId": null,
    "monitorScanId": null
  },
  "fixtureCleaned": true,
  "globalIssueRestored": false,
  "protectedSnapshotRestored": true,
  "missingInputOnly": true,
  "missingInputDiagnostics": {
    "firstStatusResponse": {
      "status": 403,
      "errorCode": "STEP_UP_REQUIRED",
      "responseBodyRetained": false
    },
    "dialogVisibleAfterFirstResponse": true,
    "pageErrorsBeforeDialogWait": 0,
    "correctPasswordRetryResponse": {
      "status": 409,
      "errorCode": "NEEDS_INPUT",
      "responseBodyRetained": false
    },
    "noNewScanOrJob": true,
    "findingCountUnchanged": true,
    "pageErrorsAfterRetry": 0
  },
  "globalDemoIssueTouched": false,
  "cleanupErrors": []
}
```
