<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Managed scanner integration v3 — development evidence, not acceptance

The generation8 run completed 45 assertions: 43 passed and 2 failed. Its JSON evidence is `output/reports/integration-v3/integration-results.json`. The two failing assertions remain preserved; changing the test harness does not retroactively make this run pass.

## Real execution demonstrated

All six demo logins, both built-in file verifications, sampled workspace/client isolation and optional-check permission restrictions passed. The managed queue executed fresh Standard Chai scan60065 in114387ms, Standard Tutorly60066 in73704ms, and Full Chai60067 in105717ms. PDF, CSV, JSON and SARIF endpoints returned all three report sets. An explicitly triggered monitor also produced a completed real scan60070. Seeded historical scans are not counted as execution evidence.

Tutorly produced exactly three findings: KT-EX-001 Medium and KT-HD-004/KT-HD-005 Low. Actual Chai secret findings included exact source-map fields, and the Supabase finding retained counts and column names. These observations do not prove the complete rule suite, all negative cases, or production safety.

## Failed assertions and confirmed defects

The Standard request-scope assertion rejected the exact allowed base path `/demo-apps/chai-corner` because it accepted only descendant paths ending after a slash. Inspection of the persisted request metadata found the same origin and valid exact base/descendants. The predicate has been corrected, but still needs an executed retest.

The removed-token assertion expected immediate403/409. The API instead enqueued202 and the harness restored the token before the worker checked it. The corrected test holds the token off until the worker reaches a terminal state. A queued row is not proof that a scan started without verification; worker refusal must be demonstrated in the next run.

Final counters omitted the worker's verification request: Chai11 versus12 persisted logs, Tutorly8 versus9, Full Chai14 versus15. Ownership verification was duplicated by the worker and engine. A shared-budget/counter repair is underway; these v3 counters are not an all-request accounting pass.

More importantly, the Full Chai two-account result reused URL-only cached unauthenticated responses after two real sign-ins. No fresh B-session or A-session reads were logged. Therefore KT-AC-002 from scan60067 is **invalid evidence**, not a proven cross-account access result. `scripts/withdraw-invalid-scan-check.ts` withdraws this exact check, labels its finding falsePositive with an explicit audit-invalidity reason, removes raw matched-record IDs, and preserves the scan and safe audit metadata. Future reconciliation must exclude this withdrawn observation so it cannot suppress a fresh valid finding. The original full report must not be handed off as a passing two-account report.

## Remaining proof

Re-run affected scope, ownership refusal, counters, cancellation while running, actual two-account positive/negative reads, fix/reopen reconciliation, and atomic queued identities after a coordinated restart loads the repaired source. Regenerate valid current reports. The read-only click run was interrupted without a persisted control result because its350ms settling and end-only report writes could not support reliable asynchronous evidence; it is not a six-role control pass.

Sections15/16 are still incomplete. The film must remain gated, and the project is not published or production-ready.
