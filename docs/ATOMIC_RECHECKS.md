# Atomic scan creation and targeted rechecks

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

## What is guaranteed

The API creates a `kote_scans` row and its durable `kote_jobs` row in one Drizzle transaction. The scan id comes from that transaction's `LAST_INSERT_ID()` connection state, and the queue row is addressed by the stable `scan:<workspaceId>:<scanId>` job key. The API never selects the newest scan or job in a workspace to identify the request that it just created. If either insert fails, the transaction rolls back.

The same transaction is used when `POST /findings/:id/status` queues a `fixed` recheck. The finding is returned to `open` with a clear “Recheck queued” reason only if the scan and queue job can be persisted together. The response includes `scan`, and `scanId`, so the UI can track the queued work without guessing from a list.

## Targeted recheck policy

A targeted recheck derives its profile and boolean consent policy from the finding's actual source scan. It does not silently downgrade a Supabase, two-account, or full finding to a Standard scan. Optional targeted rechecks require Owner or Admin authorization and a recent step-up. Standard rechecks remain available to members, as does the member `falsePositive` status change. Members cannot change a finding to `open` or `acceptedRisk`; accepted risk remains Owner/Admin only.

For two-account checks, the API checks that two unexpired encrypted test-account records still exist. It checks counts and expiry only; it does not decrypt or log credentials. When required input is gone, the API returns `409 NEEDS_INPUT` and does not queue a run or mark a finding fixed. Similar input requirements must remain explicit in the scanner's targeted rule contract.

For standard checks, a finding can be marked fixed only when its rule id was actually reported as checked and its fingerprint was absent from the result. `KT-AC-002` additionally requires the exact fingerprint in `confirmedAbsentFingerprints`, emitted only after the same authenticated B-owned endpoint denies A's replay with 401/403/404. A checked neighbouring endpoint, unresolved response, failed transport, or successful scan status alone cannot confirm the original finding absent.

## Risk and audit semantics

Live risk is calculated from the latest actual finding row for each fingerprint. Seeded-history scans are excluded using the strict seeded-history marker. Info-only open findings produce `Clear`; higher severities remain the app risk. Risk and finding-status audit metadata contains ids, statuses, profiles, severities, and counts only; it does not contain passwords, tokens, policy exports, response rows, or raw evidence.

## Limitations

This design provides transactional identity and conservative targeted-recheck gating; it does **not** prove that all checks passed, that an app is secure, or that a queue worker completed successfully. Ownership is verified again by the worker, network checks remain subject to their safety limits, and a failed, cancelled, fenced, or missing-input run cannot confirm a fix. Existing non-scan resource creation paths retain their own legacy newest-row selectors and are outside this repair.
