<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Two-account runtime recheck audit

Status: **failed**. Checks: **16 passed**, **1 failed**, **0 blocked**.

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
| baseline.safe-metadata-fingerprint | pass | 1 ms | `{"tables":["users","workspaces","rules","demoIssues","scans","findings","jobs","scanRequests","jobRuns"]}` |
| fresh-fixture-and-inputs | pass | 0 ms | `{"workspaceCount":2,"roleCount":6,"accounts":2,"policies":1,"syntheticRows":true}` |
| positive-exact-request-accounting-and-replay | pass | 0 ms | `{"scanId":60083,"persistedRequests":18,"loggedRequests":18,"persistedBytes":6560,"loggedBytes":6560,"freshBStatus":200,"replayAStatus":200,"scopeAndMethodsAllowed":true,"sourceProfile":"full","consentBooleansRetained":true}` |
| positive-actual-worker-evidence | pass | 216 ms | `{"scanId":60083,"findingId":60498,"profile":"full","consents":{"executionCheckStates":{"KT-AC-002":{"reason":"B-owned record replay was denied or leaked","status":"checked"}},"keepTestAccounts":true,"ownership":true,"supabase":true,"twoAccount":true}}` |
| positive-ac002-safe-evidence | pass | 0 ms | `{"matchedRecordCount":1,"matchedRecordHashCount":1,"fingerprintLength":64,"requestProof":"fresh B GET + A replay","rawRecordIds":"[REDACTED]"}` |
| phone-finding-ui-captured | pass | 0 ms | `{"viewport":"390x844","screenshot":"finding-initial-390x844.png"}` |
| phone-step-up-cancel-clears-password-no-queue | pass | 0 ms | `{"queued":false,"findingStatus":"open","focusReturned":true}` |
| phone-step-up-retry-exact-scan-no-optimistic-fixed | pass | 0 ms | `{"status":200,"scanId":60084,"findingStatus":"open","passwordClearedOnReopen":"[REDACTED]"}` |
| negative-exact-request-accounting-and-replay | pass | 0 ms | `{"scanId":60084,"persistedRequests":13,"loggedRequests":13,"persistedBytes":4067,"loggedBytes":4067,"freshBStatus":200,"replayAStatus":403,"scopeAndMethodsAllowed":true,"sourceProfile":"full","consentBooleansRetained":true}` |
| negative-checked-ac002-no-finding | pass | 0 ms | `{"scanId":60084,"checkedRulesIncludes":"KT-AC-002","findingPresent":false,"initialFindingStatus":"fixed","accountCount":2,"policyCount":1}` |
| reopened-exact-request-accounting-and-replay | pass | 0 ms | `{"scanId":60085,"persistedRequests":13,"loggedRequests":13,"persistedBytes":4129,"loggedBytes":4129,"freshBStatus":200,"replayAStatus":200,"scopeAndMethodsAllowed":true,"sourceProfile":"full","consentBooleansRetained":true}` |
| reopened-same-fingerprint-account-proof | pass | 0 ms | `{"scanId":60085,"findingId":60500,"status":"reopened","sameFingerprint":true,"matchedRecordCount":1,"matchedRecordHashCount":1,"accountCount":2,"policyCount":1}` |
| monitor-exact-request-accounting-and-replay | pass | 0 ms | `{"scanId":60086,"persistedRequests":18,"loggedRequests":18,"persistedBytes":6560,"loggedBytes":6560,"freshBStatus":200,"replayAStatus":200,"scopeAndMethodsAllowed":true,"sourceProfile":"full","consentBooleansRetained":true}` |
| manual-monitor-full-profile-exact-worker-and-job | pass | 0 ms | `{"monitorId":12,"scanId":60086,"jobId":27,"profile":"full","accountCount":2,"policyCount":1,"keepTestAccounts":true,"nativeCadenceProof":false,"publishedScheduleProof":false}` |
| manual-monitor-missing-input-409-no-queue | pass | 0 ms | `{"status":409,"code":"NEEDS_INPUT","queued":false}` |
| runtime-audit-fatal | fail | 0 ms | `{"error":"locator.waitFor: Timeout 15000ms exceeded.\nCall log:\n\u001b[2m  - waiting for getByRole('heading', { name: 'Confirm your password' }) to be visible\u001b[22m\n"}` |
| original-demo-idor-switch-restored | pass | 0 ms | `{"enabled":true}` |

## Safe run metadata

```json
{
  "generatedAt": "2026-12-04T10:51:34.181Z",
  "finalStatus": "failed",
  "apiCalls": 126,
  "elapsedMs": 472997,
  "fixture": {
    "fixtureId": "20261204104353-9afe88fa51",
    "workspaceIds": [
      150013,
      150014
    ],
    "appId": 150011,
    "initialScanId": 60083,
    "negativeScanId": 60084,
    "reopenedScanId": 60085,
    "initialFindingId": 60498,
    "reopenedFindingId": 60500,
    "monitorId": 12,
    "monitorScanId": 60086
  },
  "fixtureCleaned": true,
  "globalIssueRestored": true,
  "protectedSnapshotRestored": true,
  "cleanupErrors": [],
  "fatal": "locator.waitFor: Timeout 15000ms exceeded.\nCall log:\n\u001b[2m  - waiting for getByRole('heading', { name: 'Confirm your password' }) to be visible\u001b[22m\n"
}
```
