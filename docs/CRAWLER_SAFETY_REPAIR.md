<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Crawler safety repair

## Scope

This repair is limited to the scanner crawler and transport. It does not change queue behavior, API contracts, UI behavior, Supabase scope rules, or the built-in demo allowlist.

## Enforced request path

- Every Playwright request is intercepted by the route handler; no request uses `route.continue()`.
- Requests are checked against the exact verified origin and base-path segment boundary before transport.
- Only `GET`, `HEAD`, and `OPTIONS` are served through the shared DNS-pinned transport. Other methods, cross-origin requests, malformed/ambiguous paths, and cancelled requests are aborted.
- Browser `GET`/`HEAD`/`OPTIONS` responses are fulfilled from the shared `ScanBudget`, so the browser cannot bypass the 2-request/second, 2-concurrent, 600-request, 50 MB, 15-minute, response-size, timeout, and repeated-error limits.
- `safeSignIn` remains the only write-method exception and is used only for owner-supplied test accounts at a discovered exact sign-in endpoint during the opt-in two-account check. Browser form submission is not enabled.
- A fresh browser context disables downloads, blocks service workers from bypassing routing, and dismisses dialogs. Context and browser cleanup run in `finally` blocks.
- Cancellation is checked before browser requests and before analysis, Supabase, and two-account transport requests.
- Each transport request emits one request record with method, purpose, status, byte count, and duration. Callback rejection is awaited and propagated without duplicate records.
- Linked URL extraction uses exact path boundaries (`/scope` or `/scope/...`), not `startsWith('/scope')`.

## Evidence honesty

Source-map presence is reported, but original source positions are not claimed without a real mapping lookup. Evidence now marks the position as unresolved instead of hard-coding `sourceLine: 1`.

## Validation

Focused scanner typecheck:

```text
pnpm exec tsc --noEmit --target ES2022 --module ESNext --moduleResolution bundler --strict --esModuleInterop --skipLibCheck --types node scanner/safe-scan.ts scanner/demo-engine.ts
```

Result: passed with exit code 0.

Focused scanner fixtures (using a temporary Vitest config because the repository's default config includes only `server/**/*.test.ts`):

```text
pnpm exec vitest run --config /tmp/vitest-scanner.config.ts --reporter=verbose
```

Result: 2 files passed, 10 tests passed. The fixtures use only the local built-in Chai Corner/Tutorly demo server; no external or real application was scanned.
