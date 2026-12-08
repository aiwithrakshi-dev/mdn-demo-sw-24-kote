<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

# Request accounting

## Contract

A scan owns one `ScanBudget` for its complete lifetime. `runScanJob` creates it before the ownership re-verification and passes the same instance to `verifyOwnership` and the scan engine. The engine passes it to ordinary transport, Playwright interception, bundles and source maps, Supabase checks, and the optional two-account transport. Ownership verification therefore consumes the same request-start, concurrency, byte, duration, and repeated-error safety state as the scan itself.

The runner marks the engine invocation as already verified after this successful check, so the worker does not issue a second ownership request. A direct `scanDemoApp` fixture call without that internal marker still performs its own verification request; managed scans have exactly one ownership request.

The enforced limits remain unchanged: 2 request starts per second, 2 concurrent requests, 600 request starts, 50 MB of response bytes, 15 minutes, 200 crawl pages, 1 MB per response, and 15 seconds per request. Verification does not receive a separate budget and the limits are not increased to accommodate it.

## Persistence and final totals

Every transport request emits one `kote_scan_requests` row through the runner callback, including the ownership re-verification request and owner-supplied test-account sign-ins. The runner keeps the live `kote_scans.requests`, `kote_scans.bytes`, and page progress responsive while the scan runs. At completion it reconciles `requests` and `bytes` from `COUNT(*)` and `SUM(bytes)` over the persisted request rows for that scan. Engine-local result counters are never used to overwrite those final request and byte totals, so verification cannot disappear from the completed scan summary.

The request log retains transparent route and purpose metadata. Persisted URL values are sanitized before the callback: URL userinfo is removed, token-like query values are replaced with `[REDACTED]`, sensitive-looking JWT/key values are redacted, and fragments are removed. Query keys and ordinary route query values remain available for diagnostics. Request bodies and authorization headers are not persisted.

The engine response cache is keyed by the URL plus normalized request headers. An anonymous response cannot satisfy an owner-session request, account B cannot satisfy account A, and a Supabase request cannot reuse a response obtained with a different key. The opt-in two-account check requires a successful B-session `GET` and a successful A-session replay before `KT-AC-002` is marked checked. Its persisted evidence stores only the matched count and SHA-256 hashes, never raw record IDs. Cancellation and transport failures propagate instead of being converted into a false authorization result.

Historical findings whose scan consent metadata explicitly lists an invalidated rule are excluded from fresh finding comparisons. This preserves the prior row and its audit trail while preventing a withdrawn two-account proof from being treated as the baseline for a later scan.

## Validation boundary

The focused scanner fixtures cover positive and negative URL-redaction behavior, ordinary query preservation, transport-level log output, and injected-budget use by the demo engine. Focused typecheck and fixture results validate the implementation in the local built-in demo server only. They do not prove behavior of the managed runtime database, queue lease, or generation8 production integration; those require a separate read-only runtime audit against persisted rows.
