<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Workspace lifecycle managed-database audit

Run **086d4a04-034b-4443-930e-a2d235670931** completed with **17 passed**, **0 failed**, and **0 skipped** assertions. Exit status is strict: any failed assertion or cleanup error returns non-zero.

## Safety boundary

This audit creates a fresh user and two fresh workspaces only. It never resets, deletes, or mutates baseline workspace IDs 1/2, existing authentication, rules, history, scans, or settings. It does not start a queue worker. Both fixture jobs use a future `run_after` timestamp (2037-01-01), so current/new workers cannot execute them during the audit.

The full demo reset flow is **not run**: `resetDemoWorkspace` is asserted only for the expected `403 DEMO_ONLY` guard on a fresh non-demo workspace. A successful demo reset remains unproven because touching baseline workspaces 1/2 is intentionally disabled.

## Assertions

| Assertion | Status | Duration | Details |
|---|---:|---:|---|
| queue_schema_ready_without_worker_start | pass | 4973 ms |  |
| fresh_fixture_has_representative_rows | pass | 1569 ms | `{"workspaceA":150006,"encryption":"AES-256-GCM","tokens":"[REDACTED]"}` |
| reset_fresh_workspace_is_demo_only_403 | pass | 0 ms | `{"status":403,"code":"DEMO_ONLY"}` |
| reset_guard_did_not_mutate_fresh_fixture | pass | 0 ms |  |
| foreign_user_delete_is_404 | pass | 1569 ms | `{"status":404,"code":"NOT_FOUND"}` |
| foreign_user_delete_did_not_mutate_fresh_fixture | pass | 0 ms |  |
| running_job_delete_is_409 | pass | 2028 ms | `{"status":409,"code":"WORKSPACE_JOBS_RUNNING"}` |
| running_job_refusal_did_not_mutate_fixture | pass | 0 ms | `{"status":"running"}` |
| queued_future_job_delete_succeeds | pass | 8547 ms | `{"workspaceId":150006,"invalidated":{"jobs":1,"shares":1,"sessions":1}}` |
| delete_result_reports_selected_workspace_invalidations | pass | 0 ms | `{"jobs":1,"shares":1,"sessions":1}` |
| deleted_workspace_row_is_absent | pass | 0 ms | `{"workspaceA":150006}` |
| all_deleted_workspace_children_are_absent | pass | 0 ms | `{"remainingChildren":0}` |
| selected_workspace_settings_membership_and_sessions_are_removed | pass | 219 ms |  |
| other_fixture_workspace_is_unchanged | pass | 0 ms | `{"workspaceB":150007}` |
| fresh_user_auth_is_unchanged | pass | 0 ms | `{"userId":150027}` |
| global_rules_are_unchanged | pass | 0 ms | `{"ruleCount":7,"ruleFingerprint":"69457cb1ed3618f4ce095defb3a1d1ba160ee2199189cf1d8105a638f9efdf17"}` |
| fresh_fixture_cleanup_completed | pass | 0 ms |  |

## Redacted execution metadata (JSON)

```json
{
  "runId": "086d4a04-034b-4443-930e-a2d235670931",
  "generatedAt": "2026-12-04T09:12:49.474Z",
  "databaseBacked": true,
  "queueWorkerStarted": false,
  "baselineWorkspacesProtected": [
    1,
    2
  ],
  "fixture": {
    "userId": 150027,
    "workspaceA": 150006,
    "workspaceB": 150007,
    "appA": 150006,
    "appB": 150007,
    "clientA": 150006,
    "clientB": 150007,
    "scanA": 60063,
    "scanB": 60064,
    "jobA": 9,
    "jobB": 10
  },
  "futureQueuedJobRunAfter": "2037-01-01 00:00:00",
  "resetDemo": {
    "fullFlow": "disabled",
    "guardAssertion": "403 DEMO_ONLY",
    "baselineMutation": false
  },
  "encryption": "AES-256-GCM",
  "tokenStorage": "SHA-256 hashes only",
  "fatalError": null,
  "strictExit": true,
  "checks": [
    {
      "name": "queue_schema_ready_without_worker_start",
      "status": "pass",
      "durationMs": 4973
    },
    {
      "name": "fresh_fixture_has_representative_rows",
      "status": "pass",
      "durationMs": 1569,
      "details": {
        "workspaceA": 150006,
        "encryption": "AES-256-GCM",
        "tokens": "[REDACTED]"
      }
    },
    {
      "name": "reset_fresh_workspace_is_demo_only_403",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "status": 403,
        "code": "DEMO_ONLY"
      }
    },
    {
      "name": "reset_guard_did_not_mutate_fresh_fixture",
      "status": "pass",
      "durationMs": 0
    },
    {
      "name": "foreign_user_delete_is_404",
      "status": "pass",
      "durationMs": 1569,
      "details": {
        "status": 404,
        "code": "NOT_FOUND"
      }
    },
    {
      "name": "foreign_user_delete_did_not_mutate_fresh_fixture",
      "status": "pass",
      "durationMs": 0
    },
    {
      "name": "running_job_delete_is_409",
      "status": "pass",
      "durationMs": 2028,
      "details": {
        "status": 409,
        "code": "WORKSPACE_JOBS_RUNNING"
      }
    },
    {
      "name": "running_job_refusal_did_not_mutate_fixture",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "status": "running"
      }
    },
    {
      "name": "queued_future_job_delete_succeeds",
      "status": "pass",
      "durationMs": 8547,
      "details": {
        "workspaceId": 150006,
        "invalidated": {
          "jobs": 1,
          "shares": 1,
          "sessions": 1
        }
      }
    },
    {
      "name": "delete_result_reports_selected_workspace_invalidations",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "jobs": 1,
        "shares": 1,
        "sessions": 1
      }
    },
    {
      "name": "deleted_workspace_row_is_absent",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "workspaceA": 150006
      }
    },
    {
      "name": "all_deleted_workspace_children_are_absent",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "remainingChildren": 0
      }
    },
    {
      "name": "selected_workspace_settings_membership_and_sessions_are_removed",
      "status": "pass",
      "durationMs": 219
    },
    {
      "name": "other_fixture_workspace_is_unchanged",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "workspaceB": 150007
      }
    },
    {
      "name": "fresh_user_auth_is_unchanged",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "userId": 150027
      }
    },
    {
      "name": "global_rules_are_unchanged",
      "status": "pass",
      "durationMs": 0,
      "details": {
        "ruleCount": 7,
        "ruleFingerprint": "69457cb1ed3618f4ce095defb3a1d1ba160ee2199189cf1d8105a638f9efdf17"
      }
    },
    {
      "name": "fresh_fixture_cleanup_completed",
      "status": "pass",
      "durationMs": 0
    }
  ]
}
```
