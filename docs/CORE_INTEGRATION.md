<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
<!-- mydesignnexus -->
# Core integration

The Kote server starts one Express process on the platform port. Bootstrap sets `DEMO_MODE=true` only when the environment does not define it, keeps the platform public-config route, limits JSON and URL-encoded bodies to 1 MB, and emits the shared `X-Built-By` credit header. Production responses receive the baseline content-security policy, `nosniff`, referrer, and permissions headers; Kote deliberately does not emit `X-Frame-Options` or a `frame-ancestors` directive so Preview can embed the app.

Startup mounts demo apps from `examples/demo-apps/index.ts`, then the shared cookie parser, public badge routes, the resource router, and finally the legacy `/api/v1` Kote API. Resource routes therefore win for settings, sharing, reports, monitor updates, encrypted scan inputs, admin resources, and other newer contracts; the legacy API remains for authentication, apps, scans, findings, and compatibility responses. OAuth and tRPC mounts are not part of the Kote server bootstrap.

Before the server listens, bootstrap prepares the Kote schema, resource schema, and queue schema, runs the additive/idempotent demo seed, recovers expired queue leases, and starts one durable scan queue. The queue has a global concurrency of two and a per-workspace concurrency of one. Job runs record safe payload-key metadata only; stale leases are fenced by worker ID.

`POST /scans`, monitor runs, and finding rechecks create a `kote_scans` row and call `enqueueScan`. A worker rechecks ownership with the imported `verifyOwnership` helper, loads short-lived encrypted test-account/policy inputs through `loadScanInputs`, calls the scanner with profile/consent/input/targeted-rule options, and purges those inputs in `finally`. It persists phases, request counters, pages, bytes, findings, risk, badge state, and alerts. Fingerprints are stable across scans: present findings reopen a prior fixed finding, while absent findings are marked fixed only when the scanner reports that their rule ID was checked. A failed targeted run (including missing required input) never marks a finding fixed. Cancelled or completed scans are protected by status predicates and queue lease fencing.

Marking a finding `fixed` is intentionally not terminal. The API records that a targeted recheck is queued, creates a standard scan, and enqueues the finding's rule/finding metadata. Only a successful worker reconciliation can write `fixed` with `fixed_scan_id`. Accepted-risk and false-positive transitions require a reason; accepted risk also requires an expiry.

App registration rejects credentials, query/hash components, unsafe/non-HTTP origins, path traversal, and cross-workspace client IDs. Cookie-authenticated writes use exact normalized host equality in a `try/catch`; platform-admin principals cannot use tenant mutation roles. Client-viewer child reads call the scoped app helper before returning verification or finding data.

Demo seed rows use `INSERT IGNORE` for accounts, apps, verifications, demo issues, and rules. Boot therefore never resets an existing password, verification state, rule edit, or app scan state. The queue and resource schemas remain additive for existing installations.

Known boundary: the database-provisioned `JWT_SECRET`/master-key derivation and the 90-day historical demo scan seed are owned by the parent integration pass. The scanner adapter is selected dynamically so the worker accepts the agent's `scanDemoApp7thScanOptions` export while retaining compatibility with the current scanner signature during the handoff.
