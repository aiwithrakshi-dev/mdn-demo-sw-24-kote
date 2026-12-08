<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Two-account runtime recheck audit

Status: **failed**. Checks: **3 passed**, **1 failed**, **0 blocked**.

## Evidence boundary

This audit uses fresh generated Chai fixtures only. The helper’s synthetic scan/finding rows are rendering fixtures (`syntheticFixture: true`, `executed: false`, `evidencePolicy: never-executed`) and are never treated as actual evidence. Actual proof comes only from fresh worker scans whose response has `executed: true`, `checkedRules` containing `KT-AC-002`, and a persisted request log showing a fresh B-owned GET followed by an A-session replay.

The fixture verification hash is prepared from the SHA-256 hash of the sanctioned built-in demo file response. The raw token is discarded and never written to output. Preparation remains pending/executed:false until the worker re-verifies ownership; it does not claim production external-origin proof.

Only safe metadata is persisted: Kote scan/finding identifiers, statuses, counts, SHA-256 fingerprints/hashes, request method/purpose/status/counters, and sanitized phase details. No raw cookie, password, secret, token, response body, demo record ID, row value, or credential is persisted.

Protected snapshots compare only the selected metadata fields for users, workspaces, rules, demo issues, scans, findings, jobs, scan requests and job runs. They are not an exhaustive snapshot of every table or column. All demo switch values and all other demo issue timestamps are included. Only the expressly toggled Chai IDOR switch's updated_at is excluded because legitimate apply/restore calls advance its audit timestamp. The original enabled value is restored and verified before fixture users/sessions are removed; failure to confirm restoration retains the fixture for recovery.

## Parent execution contract

The parent must freeze/restart the product and explicitly run the prepared command. This runner never starts or restarts the source or queue worker:

```bash
KOTE_BASE_URL=http://127.0.0.1:3000 pnpm tsx scripts/two-account-recheck-audit.ts --generation10-ready
```

The live queue worker must already be available. Each scan has a 240-second timeout and the whole run has a 20-minute deadline. No source flag is polled and no schedule is created.

## Assertions

| Check | Status | Duration | Sanitized details |
|---|---:|---:|---|
| baseline.safe-metadata-fingerprint | pass | 0 ms | `{"tables":["users","workspaces","rules","demoIssues","scans","findings","jobs","scanRequests","jobRuns"]}` |
| fresh-fixture-and-inputs | pass | 0 ms | `{"workspaceCount":2,"roleCount":6,"accounts":2,"policies":1,"syntheticRows":true}` |
| runtime-audit-fatal | fail | 0 ms | `{"error":"SCAN_REQUEST_SCOPE_OR_PRIVACY_FAILED:positive"}` |
| original-demo-idor-switch-restored | pass | 0 ms | `{"enabled":true}` |

## Safe run metadata

```json
{
  "generatedAt": "2026-12-04T10:40:34.536Z",
  "finalStatus": "failed",
  "apiCalls": 39,
  "elapsedMs": 155366,
  "fixture": {
    "fixtureId": "20261204103811-c458ebb2b2",
    "workspaceIds": [
      150011,
      150012
    ],
    "appId": 150009,
    "initialScanId": null,
    "negativeScanId": null,
    "reopenedScanId": null,
    "initialFindingId": null,
    "reopenedFindingId": null,
    "monitorId": null,
    "monitorScanId": null
  },
  "fixtureCleaned": true,
  "globalIssueRestored": true,
  "protectedSnapshotRestored": true,
  "cleanupErrors": [],
  "fatal": "SCAN_REQUEST_SCOPE_OR_PRIVACY_FAILED:positive"
}
```
