<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Generation 11 resource runtime contract verification

**Date:** 2026-12-04  
**Base URL:** `http://127.0.0.1:3000`
**Scope:** bounded live verification of the three repaired resource contracts only. This is not the full feature audit and does not rerun the existing full suite.

## Result

The authorized fresh v2 run passed all 21 checks. It used only generated click fixtures and the live HTTP server. Cleanup completed with `fixtureRowsAbsent: true` and zero cleanup errors. No product source, existing script, test, server process, worker, native maintenance pass, schedule, built-in app, built-in workspace, original user, or rule was changed.

- **Workspace identity and selected-role contract:** passed.
- **Scoped test-account collection DELETE contract:** passed, including step-up, idempotence, role denial, and cross-workspace 404 behavior.
- **Monitor creation timing contract:** passed for daily and weekly creation/readback.
- **Selected metadata protection:** stable snapshot restored exactly; no changed stable tables. Session expiry/step-up fields were separately classified as volatile and volatile restoration was not claimed.

The live artifacts are [v2 checks](/home/ubuntu/koteapp/output/reports/resource-identity-runtime-v2/checks.json), [v2 progress](/home/ubuntu/koteapp/output/reports/resource-identity-runtime-v2/progress.json), and [v2 summary](/home/ubuntu/koteapp/output/reports/resource-identity-runtime-v2/summary.json).

## Commands and attempts

Strict standalone TypeScript checking passed with:

```bash
pnpm exec tsc --noEmit --strict --target ES2022 --module ESNext \
  --moduleResolution bundler --esModuleInterop --skipLibCheck \
  scripts/resource-identity-runtime-audit.ts
```

The first live attempt was run once into the fresh v1 directory:

```bash
pnpm exec tsx scripts/resource-identity-runtime-audit.ts
```

It failed at the first workspace-switch assertion and was preserved unchanged in [v1](/home/ubuntu/koteapp/output/reports/resource-identity-runtime-v1/). The v1 summary is one failed check, one passed check, zero cleanup errors, and `fixtureRowsAbsent: true`. No v1 result was overwritten.

Source review established the harness cause: `POST /api/v1/auth/workspace-switch` intentionally returns `{ workspace, membership }`, not a `user` object. The original v1 assertion incorrectly required a user object in that response. The subsequent `/auth/me` check was the correct place to prove same-user identity, but v1 did not reach it. The original v1 checked helper also defaulted to empty details, so its artifact does not retrospectively claim exact response metadata.

After that diagnosis, only the new runner was repaired and strict-checked. The one authorized fresh v2 attempt was:

```bash
test ! -e output/reports/resource-identity-runtime-v2 && \
RESOURCE_IDENTITY_RUNTIME_OUT=output/reports/resource-identity-runtime-v2 \
pnpm exec tsx scripts/resource-identity-runtime-audit.ts
```

No v3 run was made.

## Contract 1: workspace identity, switching, and fail-closed scope

The runner used a newly created owner session and added one fixture-local membership so the same generated owner had explicit memberships in both generated workspaces with different roles. It never addressed the seeded workspaces.

- Initial `GET /api/v1/auth/me`: HTTP 200, generated owner identity, primary fixture workspace, role `owner`.
- `POST /api/v1/auth/workspace-switch` to the second fixture workspace: HTTP 200, selected workspace, role `admin`.
- Follow-up `GET /api/v1/auth/me`: HTTP 200, the same generated user identity, second fixture workspace, role `admin`.
- Switchback to the primary fixture workspace: HTTP 200, role `owner`.

The switch response was asserted only against fields it actually returns; same-user continuity was asserted through the following `/auth/me` response.

## Contract 2: scoped test-account collection deletion

The test used the fixture’s fictional accounts and never called DELETE on a built-in app.

1. Owner collection DELETE without step-up returned **403 `STEP_UP_REQUIRED`**.
2. Owner step-up returned **200**. The password was sent only in the request and was not retained in output.
3. A fixture-local fictional account was added to the other generated app to make the scope comparison non-vacuous.
4. Owner DELETE of the primary fixture app returned **200**. Database count readback was **2 → 0** for that app, while the other fixture app remained at **1** and the other fixture workspace remained at **0**.
5. Repeated owner DELETE returned **200** and remained at count **0**, proving idempotence.
6. Under the selected second workspace and its allowed `admin` role, deleting the primary-workspace app returned exact **404 `NOT_FOUND`**.
7. A non-empty primary fixture collection was recreated through the existing API. Member, client viewer, and platform-admin requests each returned **403**. Count readback remained primary **1** and other app **1** after all three denials, proving the denials were not vacuous and did not mutate credentials.
8. Owner’s final scoped DELETE returned **200** and cleared the anti-vacuity account. Cleanup then removed the remaining fixture-local account rows.

Only status codes, error codes, response key names, response byte counts, and count metadata were retained. No response body, password, cookie, ciphertext, raw database row, or secret value was written to an artifact.

## Contract 3: monitor creation timing

The owner created both monitors through `POST /api/v1/monitors` against the generated Chai fixture app:

| Cadence | HTTP | DB readback | Initial delta | Result |
|---|---:|---|---:|---|
| daily | 201 | `created_at` and `next_run_at` present | 24 hours | pass |
| weekly | 201 | `created_at` and `next_run_at` present | 168 hours | pass |

The tolerance was two minutes. The runner did not force a due monitor, run maintenance, start a worker, enqueue a scan, or claim native cadence execution. During cleanup it disabled the generated monitors through the existing PATCH route, then `cleanupClickFixtures` removed all generated rows.

## Metadata protection and cleanup

Before fixture creation, the runner captured a bounded, explicit metadata snapshot over 13 tables using only non-secret fields. It hashed canonical selected rows and retained only table counts and SHA-256 fingerprints in the report. It did not select password hashes, session token hashes, encrypted credential columns, policy ciphertext, test-account ciphertext, JSON payloads, or response bodies.

The v2 stable snapshot counts were:

| Selected table | Before | After | Changed |
|---|---:|---:|---|
| users | 6 | 6 | no |
| workspaces | 2 | 2 | no |
| memberships | 6 | 6 | no |
| sessions (stable fields only) | 125 | 125 | no |
| clients | 4 | 4 | no |
| apps | 9 | 9 | no |
| scans | 72 | 72 | no |
| findings | 474 | 474 | no |
| monitors | 11 | 11 | no |
| test accounts | 0 | 0 | no |
| audit log | 135 | 135 | no |
| jobs | 16 | 16 | no |
| job runs | 12 | 12 | no |

The exact before/after fingerprints are in the v2 `checks.json` metadata section. `stableChangedTables` is an empty list. The v2 volatile session snapshot also had count 125 before and after with no changed fingerprint. The fields `kote_sessions.expires_at` and `kote_sessions.step_up_until` are classified volatile because authenticated reads can renew them; the report explicitly does **not** claim blanket volatile restoration.

Cleanup evidence:

- generated workspaces, users, memberships, sessions, apps, clients, monitors, test accounts, scans, findings, badges, verification rows, audit rows, jobs, and related fixture rows were absent on DB readback;
- `fixtureRowsAbsent: true`;
- cleanup error count: `0`;
- owner session workspace was restored before cleanup;
- only the standalone runner’s dedicated mysql2 pool was closed by the runner; the managed server pool was never closed.

The completed runner wrapper was terminated after artifact completion because the imported fixture helper left another process-local `getDb()` pool open **inside the runner process**. That pool is not owned by the separate managed server process. Terminating the finished wrapper did not restart or stop the managed server. The21contract checks and fixture cleanup passed, but natural runner exit/pool finalization was not proven by that run and must not be inferred.

## Source changes

The only new source file is [scripts/resource-identity-runtime-audit.ts](/home/ubuntu/koteapp/scripts/resource-identity-runtime-audit.ts). It:

- imports and uses `createClickFixtures` and `cleanupClickFixtures`;
- performs no server start, build, Git operation, seed/reset, global demo toggle, scan, worker, native maintenance, or schedule action;
- uses a dedicated read/write metadata pool for its own fixture-local membership/session fallback and safe readback, while leaving the managed server pool alone;
- refuses to reuse an existing output directory;
- writes progress continuously and retains failed attempts in versioned output directories;
- logs only safe HTTP metadata and count/hash metadata.

The new documentation file is this report. The new generated output directories are `resource-identity-runtime-v1` and `resource-identity-runtime-v2`; v1 is intentionally retained as the failed harness attempt.

## Gaps and honest boundary

This result is not a full Section 16 audit. It proves the three requested live contracts only. It does not prove monitor due execution, worker locking, native maintenance cadence, scan production, scanner safety, UI behavior, or any other feature. Synthetic fixture scans and findings remained rendering fixtures with `executed:false`; no scan or worker was started. The existing full-suite result was not rerun, as instructed.

## Later standalone pool finalizer repair

After v2, the parent corrected `closeStandalonePool()` to close both DB pools created inside the standalone runner process: its direct mysql2 pool and the fixture helper's process-local Drizzle `$client`. Neither is the separate managed server's pool. The live21-check v2 output remains unchanged; no third fixture run was made.

A separate `--pool-lifecycle-only` probe strict-checked and exited naturally with code0 in3,174ms. It executed two read-only `SELECT 1` queries, created no fixture, touched no server process and closed both pools. Its output is `output/reports/resource-identity-pool-lifecycle-v1.json`. This proves the standalone finalizer path, not a new scan, live contract rerun, native cadence or all-feature acceptance.
