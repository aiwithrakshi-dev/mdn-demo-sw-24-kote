<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Privacy v1 integration security test report

Run **e158630e-9296-4a2f-8336-fa4f60fa817b** completed with **17 passed**, **0 failed**, and **0 blocked** checks. Only checks actually executed are listed below; a blocked check is not a pass.

## Scope and safety boundary

This was a bounded live verification against the already-running local server. It did not restart the server, start a scanner or queue worker, run a new scan, invoke the integration audit, or use built-in demo users/workspaces. The fixture workspace, user, app, synthetic report scan, finding, and four share links were fresh and uniquely named. The synthetic report is explicitly marked `syntheticFixture: true`, `executed: false`, and `evidencePolicy: never-executed`; it is not executed scan evidence.

Fixture cleanup ran in `finally` and targeted only the fixture workspace/user IDs. Protected baseline fingerprints cover users, workspaces, rules, built-in-workspace share metadata, outbox metadata, and abuse-report metadata. No capability payload was migrated or modified.

## Executed checks

| Check | Status | Duration | Sanitized details |
|---|---:|---:|---|
| server_ready_before_tests | pass | 121 ms | `{"status":200,"ready":true}` |
| fresh_synthetic_fixture_created | pass | 4913 ms | `{"workspaceId":150008,"userId":150034,"appId":150008,"scanId":60071,"shareCount":4}` |
| malformed_json_returns_400 | pass | 13 ms | `{"status":400,"code":"VALIDATION_ERROR"}` |
| server_ready_after_malformed_json | pass | 9 ms | `{"status":200,"ready":true}` |
| invalid_zod_body_returns_400 | pass | 5 ms | `{"status":400,"code":"VALIDATION_ERROR"}` |
| server_ready_after_invalid_zod_body | pass | 4 ms | `{"status":200,"ready":true}` |
| excessive_body_returns_413 | pass | 11 ms | `{"status":413,"code":"PAYLOAD_TOO_LARGE","bodyBytes":1100000}` |
| server_ready_after_excessive_body | pass | 2 ms | `{"status":200,"ready":true}` |
| active_synthetic_report_is_retrievable_and_marked_unexecuted | pass | 884 ms | `{"status":200,"syntheticFixture":true,"executed":false,"cacheControl":"no-store","referrerPolicy":"no-referrer"}` |
| missing_password_returns_404_without_consuming_attempt | pass | 439 ms | `{"status":404,"code":"NOT_FOUND","failedAttempts":0,"locked":false}` |
| five_concurrent_wrong_attempts_create_durable_lock | pass | 3526 ms | `{"responses":5,"allGeneric404":true,"failedAttempts":5,"locked":true}` |
| correct_password_is_denied_while_link_locked | pass | 451 ms | `{"status":404,"code":"NOT_FOUND","failedAttempts":5,"locked":true}` |
| expired_share_denies_access | pass | 219 ms | `{"status":404,"code":"NOT_FOUND"}` |
| revoked_share_denies_access | pass | 219 ms | `{"status":404,"code":"NOT_FOUND"}` |
| server_ready_after_privacy_checks | pass | 2 ms | `{"status":200,"ready":true}` |
| fresh_fixture_cleanup_completed | pass | 0 ms |  |
| unrelated_data_unchanged_and_fixture_absent | pass | 1748 ms |  |

## Confirmed behavior

- Malformed JSON is expected to return `400 VALIDATION_ERROR` and invalid Zod input is expected to return `400 VALIDATION_ERROR` through the unauthenticated abuse-report parser path.
- A body over the configured 1 MiB parser limit is expected to return `413 PAYLOAD_TOO_LARGE`; health readiness is checked immediately afterward.
- Missing password on a protected share returns generic `404 NOT_FOUND` without incrementing the durable failure counter.
- Five concurrent wrong-password attempts are expected to persist five failures and a non-null lock, and a correct password during the lock is denied with the same generic `404 NOT_FOUND`.
- Expired and revoked links are expected to deny access with generic `404 NOT_FOUND`.

## Read-only outbox capability-format counts

The outbox inspection selected aggregate counts only: kind, status, total rows, encrypted-envelope rows identified by the `kote-capability-v1` format marker, and legacy/unformatted rows. It did not print or migrate payloads, tokens, passwords, or row values.

```json
[]
```

## Sanitized execution metadata

```json
{
  "sourceHeader": "Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/",
  "runId": "e158630e-9296-4a2f-8336-fa4f60fa817b",
  "generatedAt": "2026-12-04T09:44:13.510Z",
  "baseUrl": "http://127.0.0.1:3000",
  "databaseBacked": true,
  "serverRestarted": false,
  "scannerStarted": false,
  "queueWorkerStarted": false,
  "newScanStarted": false,
  "fixture": {
    "userId": 150034,
    "workspaceId": 150008,
    "appId": 150008,
    "scanId": 60071,
    "shareIds": [
      11,
      12,
      13,
      14
    ],
    "syntheticReport": true,
    "executedEvidence": false
  },
  "baselineProtected": {
    "users": {
      "count": 6,
      "fingerprint": "1248d94dfa56d52a12b6d9e95ca8ae45ead7e1956aa08e06f962d104e045246d"
    },
    "workspaces": {
      "count": 2,
      "fingerprint": "2577c6ccbe75d9664ab60504f8ffe169de0e134a6928f08faf38d17b217cbc6d"
    },
    "rules": {
      "count": 7,
      "fingerprint": "69457cb1ed3618f4ce095defb3a1d1ba160ee2199189cf1d8105a638f9efdf17"
    },
    "demoWorkspaceLinks": {
      "count": 4,
      "fingerprint": "a593f192a71c1e7c9dc989a1ef492c83a002e69f16299cbd0c6be731f5f62fd1"
    },
    "outboxMetadata": {
      "count": 0,
      "fingerprint": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"
    },
    "abuseReports": {
      "count": 0,
      "fingerprint": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"
    }
  },
  "outboxFormatCounts": [],
  "outboxFormatCountsAfter": [],
  "outboxUnchanged": true,
  "cleanupErrors": 0,
  "fatalError": null,
  "strictExit": true,
  "checks": [
    {
      "name": "server_ready_before_tests",
      "status": "pass",
      "durationMs": 121,
      "details": {
        "status": 200,
        "ready": true
      }
    },
    {
      "name": "fresh_synthetic_fixture_created",
      "status": "pass",
      "durationMs": 4913,
      "details": {
        "workspaceId": 150008,
        "userId": 150034,
        "appId": 150008,
        "scanId": 60071,
        "shareCount": 4
      }
    },
    {
      "name": "malformed_json_returns_400",
      "status": "pass",
      "durationMs": 13,
      "details": {
        "status": 400,
        "code": "VALIDATION_ERROR"
      }
    },
    {
      "name": "server_ready_after_malformed_json",
      "status": "pass",
      "durationMs": 9,
      "details": {
        "status": 200,
        "ready": true
      }
    },
    {
      "name": "invalid_zod_body_returns_400",
      "status": "pass",
      "durationMs": 5,
      "details": {
        "status": 400,
        "code": "VALIDATION_ERROR"
      }
    },
    {
      "name": "server_ready_after_invalid_zod_body",
      "status": "pass",
      "durationMs": 4,
      "details": {
        "status": 200,
        "ready": true
      }
    },
    {
      "name": "excessive_body_returns_413",
      "status": "pass",
      "durationMs": 11,
      "details": {
        "status": 413,
        "code": "PAYLOAD_TOO_LARGE",
        "bodyBytes": 1100000
      }
    },
    {
      "name": "server_ready_after_excessive_body",
      "status": "pass",
      "durationMs": 2,
      "details": {
        "status": 200,
        "ready": true
      }
    },
    {
      "name": "active_synthetic_report_is_retrievable_and_marked_unexecuted",
      "status": "pass",
      "durationMs": 884,
      "details": {
        "status": 200,
        "syntheticFixture": true,
        "executed": false,
        "cacheControl": "no-store",
        "referrerPolicy": "no-referrer"
      }
    },
    {
      "name": "missing_password_returns_404_without_consuming_attempt",
      "status": "pass",
      "durationMs": 439,
      "details": {
        "status": 404,
        "code": "NOT_FOUND",
        "failedAttempts": 0,
        "locked": false
      }
    },
    {
      "name": "five_concurrent_wrong_attempts_create_durable_lock",
      "status": "pass",
      "durationMs": 3526,
      "details": {
        "responses": 5,
        "allGeneric404": true,
        "failedAttempts": 5,
        "locked": true
      }
    },
    {
      "name": "correct_password_is_denied_while_link_locked",
      "status": "pass",
      "durationMs": 451,
      "details": {
        "status": 404,
        "code": "NOT_FOUND",
        "failedAttempts": 5,
        "locked": true
      }
    },
    {
      "name": "expired_share_denies_access",
      "status": "pass",
      "durationMs": 219,
      "details": {
        "status": 404,
        "code": "NOT_FOUND"
      }
    },
    {
      "name": "revoked_share_denies_access",
      "status": "pass",
      "durationMs": 219,
      "details": {
        "status": 404,
        "code": "NOT_FOUND"
      }
    },
    {
      "name": "server_ready_after_privacy_checks",
      "status": "pass",
      "durationMs": 2,
      "details": {
        "status": 200,
        "ready": true
      }
    },
    {
      "name": "fresh_fixture_cleanup_completed",
      "status": "pass",
      "durationMs": 0
    },
    {
      "name": "unrelated_data_unchanged_and_fixture_absent",
      "status": "pass",
      "durationMs": 1748
    }
  ]
}
```
