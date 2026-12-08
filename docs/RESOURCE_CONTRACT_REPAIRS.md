<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->
# Resource contract repairs

**Scope.** This bounded note records the resource-owned repair from TA-09 in `docs/feature-evidence/two-account.md` and the verification boundary for MM-05 in `docs/feature-evidence/monitoring-maintenance.md`. It follows the master requirements in `docs/SPECIFICATION.md` §§9.8, 9.10, 10, and 16. No HTTP server, database, browser, runtime, restart, build, schedule, Git operation, seed reset, or real mutation was used.

## TA-09 collection-delete repair

The client calls `DELETE /api/v1/apps/:appId/test-accounts` before posting the replacement pair. `server/kote/resources.ts` now exposes that collection route in addition to the unchanged item route `DELETE /api/v1/apps/:appId/test-accounts/:id`.

The collection handler is deliberately narrow:

- `requireAuth` and `requireRoles("owner", "admin")` preserve the existing workspace-role and platform-admin boundary.
- A recent session step-up is required, using the same `STEP_UP_REQUIRED` status, code, and message as the existing create/item-delete input policy.
- The app is resolved through `scopedApp`, so hidden, cross-workspace, and otherwise out-of-scope apps return the existing `{ error: { code: "NOT_FOUND", message: "App not found." } }` shape.
- The only data inspection is a count of rows scoped by both `workspace_id` and `app_id`; no username, password, ciphertext, IV, or authentication tag is selected.
- The delete is tenant- and app-scoped and is safe to repeat when the collection is already empty.
- The response remains `{ "success": true }`, matching the existing item-delete UI contract.
- The audit row records only the workspace/user, the app resource, the action `test_accounts.cleared`, and a numeric `deletedCount` metadata field. Credential material is not included.

## MM-05 boundary

**Historical finding at this repair's start:** the API-owned `POST /api/v1/monitors` accepted `weekly` but initialized its due date one day ahead. This was subsequently repaired by the API owner: validated daily/weekly values now map to parameterized1/7days. `server/kote/monitor-cadence.test.ts` tests both mounted-handler cases, included in the actual combined112-test/21-file run. See `docs/SESSION_WORKSPACE_REPAIR.md` and `docs/GENERATION11_PREFLIGHT.md`. Native due processing and actual scheduled execution remain separate evidence boundaries.

The resource-owned change itself did not edit the weekly POST. The later API repair resolves that source/mock gap; it does not supply native cadence, scheduled callback, restart or deployed acceptance. No arbitrary cadence string reaches SQL interpolation.

## Mocked contract evidence

`server/kote/resource-contracts.test.ts` contains eight focused tests using mocked Express and Drizzle boundaries:

1. authorized owner deletion is scoped and returns no credentials;
2. repeated deletion of an empty collection is idempotent;
3. Member denial receives the existing `403 FORBIDDEN` shape;
4. Client viewer denial receives the existing `403 FORBIDDEN` shape;
5. platform administrators are denied on the ordinary workspace path;
6. a missing recent step-up returns the existing `403 STEP_UP_REQUIRED` shape before app lookup/deletion;
7. hidden workspace visibility returns `404 NOT_FOUND` without deletion or audit writes; and
8. hidden app visibility returns the same `404 NOT_FOUND` contract without deletion or audit writes.

The focused command actually passed:

```text
pnpm vitest run server/kote/resource-contracts.test.ts
Test Files  1 passed (1)
Tests       8 passed (8)
```

`pnpm check` was also attempted while the API-owned session repair was in progress and was blocked by this concurrent error outside the owned files (not established as pre-existing):

```text
server/kote/api.ts:327:52 - error TS18047: 'selectedWorkspaceId' is possibly 'null'.
```

This report makes no runtime, persistence, restart, weekly-cadence, full-role-matrix, Section 16, production-readiness, or all-feature claim.
