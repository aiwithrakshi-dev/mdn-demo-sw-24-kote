# Queue repair

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

## Scope

This repair is limited to the durable queue claim path, the lifecycle lock helpers that coordinate with it, and queue-focused tests. It does not start the server, queue worker, or any scan against the existing workspace data.

## Repairs

- The MySQL 8 claim query now uses `ORDER BY j.id LIMIT 20 FOR UPDATE SKIP LOCKED`. The previous `ORDER BY ... FOR UPDATE SKIP LOCKED LIMIT 20` ordering was invalid, and the pump's broad catch hid the resulting claim failure.
- `kote_queue_mutex` is an additive, single-row table. The queue and workspace lifecycle acquire the existing named lock first, then select the same mutex row `FOR UPDATE`. The named lock may be released before the Drizzle callback returns, but the row lock remains held by the transaction until commit, so there is no claim/reset gap.
- Claims recover expired leases and count active `running` rows while holding the mutex. A claim stops when the database-backed active count is already two, so the limit is enforced across workers/processes rather than only by each process's local counter. The existing workspace predicate remains the per-workspace fence.
- Queue schema setup creates and seeds the mutex row idempotently. Nested duplicate schema errors are recognized through a bounded `cause` chain, while unrelated schema errors still propagate.
- Job-run metadata insertion and lookup are inside the `runOne` try/catch. Heartbeat timer promises, run promises, and pump promises have safe rejection handling. Queue failure observability exposes only `{ phase, code, workerId, jobId?, workspaceId? }`; persisted queue/job-run errors are stable codes rather than raw driver errors, SQL, parameters, or response bodies.

## Verification

`server/kote/queue.test.ts` uses mocked Drizzle-style transactions only. It verifies the rendered MySQL clause order, the mutex acquisition sequence, and the database-backed two-running-job gate across three independent queue instances. It does not use the real database, existing queued scans, a server, or a queue worker.

Passed:

- `pnpm exec vitest run server/kote/queue.test.ts` — 2 tests passed.
- `pnpm test` — 4 test files, 14 tests passed.
- `pnpm check` — passed.

No unrelated lifecycle or client file was changed. No live MySQL `EXPLAIN`, server smoke test, or real cross-worker concurrency test was run, so global concurrency is covered here by the mock transaction contract only.
