<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Keyboard and workspace lifecycle test report

Run **abd05118-2de4-4ee2-8a65-a04d56e87055** completed with **7 passed**, **0 failed**, and **0 blocked** checks.

## Scope and safety boundary

This was one bounded independent Playwright browser run at a 390 × 844 phone viewport for the mobile keyboard path. It audited the phone More sheet and read-only built-in owner Data dialogs, then created one fresh synthetic owner/workspace fixture for the real Data → Delete workspace path. It did not reset demo data, delete a built-in workspace, start a scan, create a new scan, change any account password, or edit product code.

The shared local server was already healthy (`/api/health` returned ready) when this audit began. A restart was intentionally not performed because the parent integration/UI jobs were actively using the same server; this is a bounded execution caveat, not a claim that restart persistence was tested.

Fixture boundary: user ID **150042**, workspace ID **150010**; the unique email, password, and workspace name are intentionally omitted from this report. Finally cleanup was guarded by the exact fixture IDs plus the exact generated workspace name and targeted no baseline workspace IDs 1 or 2.

## Executed checks

| Check | Status | Sanitized details |
|---|---:|---|
| server_ready_generation_already_running | pass | `{"status":200,"ready":true,"restartRequested":true,"restartPerformed":false,"restartReason":"shared parent integration jobs active"}` |
| fresh_owner_workspace_fixture_created | pass | `{"userId":150042,"workspaceId":150010,"unique":true,"baselineWorkspacesProtected":[1,2]}` |
| phone_more_sheet_keyboard_lifecycle | pass | `{"viewport":"390x844","backgroundInert":true,"tabFocusStayedInside":true,"shiftTabFocusStayedInside":true,"escapeClosed":true,"focusReturnedToTrigger":true}` |
| builtin_owner_data_dialogs_read_only_gates | pass | `{"resetDialogOpened":true,"resetTypedGate":"demo1","deleteDialogOpened":true,"deleteTypedGateMatchesCurrentWorkspace":true,"destructiveRequests":0,"existingDemoMutated":false}` |
| fresh_fixture_data_delete_step_up_and_absence | pass | `{"workspaceId":150010,"exactTypedNameSubmitted":true,"passwordStepUpSubmitted":true,"invalidTypedGateBlockedRequest":true,"browserReturnedToLogin":true,"invalidSessionStatus":401,"invalidSessionCode":"AUTH_REQUIRED","workspaceAbsentFromDatabase":true,"membershipAbsentFromDatabase":true,"dialogTitleObserved":true}` |
| fresh_fixture_cleanup_completed | pass | `{"exactUserId":150042,"exactWorkspaceId":150010}` |
| unrelated_users_workspaces_rules_unchanged_and_fixture_absent | pass | `{"protectedFingerprints":{"users":"95fd848dad8e958cb1f3d8aada6aafc479b83af0e9dc3c49f8eee25df61458dd","workspaces":"842c9f4b5d9916c70d2671e0bc33ac4b93999997fa77bc93edd9de8ea016c979","rules":"69457cb1ed3618f4ce095defb3a1d1ba160ee2199189cf1d8105a638f9efdf17"}}` |

## Evidence

- `audit/keyboard-lifecycle-v1/more-sheet-open-390x844.png` — More sheet open with phone dimensions.
- `audit/keyboard-lifecycle-v1/builtin-owner-reset-dialog-390x844.png` — built-in owner reset dialog; no submit.
- `audit/keyboard-lifecycle-v1/builtin-owner-delete-dialog-390x844.png` — built-in owner delete dialog; no submit.
- `audit/keyboard-lifecycle-v1/fixture-data-before-delete-390x844.png` — fresh fixture Data page after reload/API persistence check.
- `audit/keyboard-lifecycle-v1/fixture-login-after-delete-390x844.png` — browser returned to login after the fresh fixture delete.

## Accessibility boundary

The manual evidence covers keyboard focus containment, Escape dismissal, trigger focus return, background inertness, visible dialog labels, and typed-confirmation/password gating. It does **not** claim screen-reader behavior or all Section 15 passes.

## Sanitized execution metadata

```json
{
  "sourceHeader": "Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/",
  "runId": "abd05118-2de4-4ee2-8a65-a04d56e87055",
  "generatedAt": "2026-12-04T09:57:54.129Z",
  "baseUrl": "http://127.0.0.1:3000",
  "viewport": "390x844",
  "browser": "independent Playwright Chromium headless",
  "fixture": {
    "userId": 150042,
    "workspaceId": 150010
  },
  "baselineFingerprints": {
    "users": {
      "count": 6,
      "sha256": "95fd848dad8e958cb1f3d8aada6aafc479b83af0e9dc3c49f8eee25df61458dd"
    },
    "workspaces": {
      "count": 2,
      "sha256": "842c9f4b5d9916c70d2671e0bc33ac4b93999997fa77bc93edd9de8ea016c979"
    },
    "rules": {
      "count": 7,
      "sha256": "69457cb1ed3618f4ce095defb3a1d1ba160ee2199189cf1d8105a638f9efdf17"
    }
  },
  "baselineWorkspacesProtected": [
    1,
    2
  ],
  "server": {
    "ready": true,
    "restarted": false,
    "restartWithheldBecause": "parent integration/UI jobs active"
  },
  "destructiveScope": {
    "builtInReset": false,
    "builtInDelete": false,
    "freshFixtureDelete": true,
    "newScans": false,
    "accountPasswordChanged": false
  },
  "cleanupErrors": 0,
  "fatalError": null,
  "strictExit": true,
  "checks": [
    {
      "name": "server_ready_generation_already_running",
      "status": "pass",
      "details": {
        "status": 200,
        "ready": true,
        "restartRequested": true,
        "restartPerformed": false,
        "restartReason": "shared parent integration jobs active"
      }
    },
    {
      "name": "fresh_owner_workspace_fixture_created",
      "status": "pass",
      "details": {
        "userId": 150042,
        "workspaceId": 150010,
        "unique": true,
        "baselineWorkspacesProtected": [
          1,
          2
        ]
      }
    },
    {
      "name": "phone_more_sheet_keyboard_lifecycle",
      "status": "pass",
      "details": {
        "viewport": "390x844",
        "backgroundInert": true,
        "tabFocusStayedInside": true,
        "shiftTabFocusStayedInside": true,
        "escapeClosed": true,
        "focusReturnedToTrigger": true
      }
    },
    {
      "name": "builtin_owner_data_dialogs_read_only_gates",
      "status": "pass",
      "details": {
        "resetDialogOpened": true,
        "resetTypedGate": "demo1",
        "deleteDialogOpened": true,
        "deleteTypedGateMatchesCurrentWorkspace": true,
        "destructiveRequests": 0,
        "existingDemoMutated": false
      }
    },
    {
      "name": "fresh_fixture_data_delete_step_up_and_absence",
      "status": "pass",
      "details": {
        "workspaceId": 150010,
        "exactTypedNameSubmitted": true,
        "passwordStepUpSubmitted": true,
        "invalidTypedGateBlockedRequest": true,
        "browserReturnedToLogin": true,
        "invalidSessionStatus": 401,
        "invalidSessionCode": "AUTH_REQUIRED",
        "workspaceAbsentFromDatabase": true,
        "membershipAbsentFromDatabase": true,
        "dialogTitleObserved": true
      }
    },
    {
      "name": "fresh_fixture_cleanup_completed",
      "status": "pass",
      "details": {
        "exactUserId": 150042,
        "exactWorkspaceId": 150010
      }
    },
    {
      "name": "unrelated_users_workspaces_rules_unchanged_and_fixture_absent",
      "status": "pass",
      "details": {
        "protectedFingerprints": {
          "users": "95fd848dad8e958cb1f3d8aada6aafc479b83af0e9dc3c49f8eee25df61458dd",
          "workspaces": "842c9f4b5d9916c70d2671e0bc33ac4b93999997fa77bc93edd9de8ea016c979",
          "rules": "69457cb1ed3618f4ce095defb3a1d1ba160ee2199189cf1d8105a638f9efdf17"
        }
      }
    }
  ]
}
```
