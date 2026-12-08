<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Scanner notes

Kote scans only an origin whose ownership verification has passed immediately before the scan. For a built-in demo, use the local origin supplied by the server and the matching scope (`/demo-apps/chai-corner/` or `/demo-apps/tutorly/`). The scanner resolves the hostname before every request, rejects private/loopback/link-local/metadata destinations for external origins, pins the resolved address for the request, follows no redirects, and sends only `GET`, `HEAD`, or `OPTIONS` except the owner-supplied test-account sign-in in the opt-in two-account profile.

The demo login accounts are fictional and exist only for the Chai Corner two-account proof:

- `asha@chai.demo` / `Test@12345`
- `ravi@chai.demo` / `Test@12345`

A two-account run needs explicit owner/admin consent and both accounts. It signs in only at the app's discovered sign-in endpoint, records B's existing `GET` record request, and replays that `GET` with A's session. It never writes, guesses credentials, uses a discovered service key, or stores response rows. Evidence retains only matched record identifiers and redacted metadata.

A Supabase run is also opt-in. It discovers the project host, public key, and table names from the app's own browser code. It sends at most one count-oriented read and one single-row read per discovered table; response values are discarded in memory and findings retain only the count and column names. A policy export is owner-supplied JSON and is linted without executing SQL. Exports should be deleted by the backend after seven days.

The default scan budget is 200 pages, 600 requests, 15 minutes, 50 MB total response bytes, 1 MB per response, two concurrent requests, and two request starts per second. `429` and repeated `5xx` responses back off and stop. Robots is respected by the crawl integration unless the owner explicitly turns it off for their own verified app.

The demo issue switches are database-backed in the parent server. Use `registerDemoApps(app, { issueStore })`; only an admin-authorized parent control may call `setDemoIssueForAdmin`. Demo routes do not expose a public switch endpoint.
