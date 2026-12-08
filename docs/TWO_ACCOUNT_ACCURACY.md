<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

# Two-account accuracy

## Defect confirmation

The reported defect was confirmed in the local Chai Corner fixture. The previous two-account check treated every record returned to account B as B-owned, even when the response contained account A rows. The built-in `/api/orders` collection also ignored `Authorization`, so it returned all rows to both authenticated accounts. That combination could not distinguish a meaningful cross-account failure from a public collection response.

The repair keeps the two signals separate:

- An authenticated Chai Corner `/api/orders` request now returns only the signed-in user's own rows. Anonymous reads still follow the `supabase` demo issue toggle, so the public-read Supabase finding remains independently testable.
- `/api/orders/:id` retains its independent `idor` toggle. With IDOR enabled, account A can receive B's owned record; with IDOR disabled, A receives a denial.
- The scanner accepts a B record only when the sign-in response supplies an authenticated `user.id` and the record includes an allowlisted owner field (`user_id`, `userId`, `owner_id`, `ownerId`, `account_id`, `accountId`, `user_uuid`, or `userUuid`) whose value matches B. All present owner fields must agree. IDs are compared as strings after primitive normalization.

## Result semantics

`scanDemoApp` exposes an in-memory `checkStates["KT-AC-002"]` state for the current run. This is deliberately separate from `checkedRules`, which remains the existing persistence/reconciliation contract:

- `checked`: a B-owned record was replayed with A and either a cross-account record ID was returned or the replay was denied with HTTP 401, 403, or 404.
- `unresolved`: the response had no known owner metadata, contained no record owned by authenticated B, or the A replay was a successful non-leaking response, a redirect/other status, or unavailable. A transport failure, HTTP 5xx, or other unavailable replay is never treated as a denial confirmation.
- `not-checked`: accounts were missing, sign-in failed (including invalid credentials), a sign-in response had no `user.id`, both sign-ins resolved to the same identity, or no in-scope sign-in/record endpoint was discovered.

Only a checked cross-account leak creates `KT-AC-002`. Findings retain endpoint metadata, the count of matched record IDs, and SHA-256 hashes of those IDs. They do not retain response values, emails, tokens, authenticated identities, or raw record IDs. Unresolved and not-checked states are not added to `checkedRules`, so an earlier finding is not incorrectly marked fixed.

### Exact absence confirmation

Rule-level `checkedRules` alone is insufficient to fix a previous cross-account finding: another endpoint may have been denied while the original endpoint remains unresolved. The engine now returns `confirmedAbsentFingerprints` only for the exact B-owned endpoint denied to A with HTTP 401/403/404. The runner requires that exact SHA-256 fingerprint, calculated as `KT-AC-002|<normalized endpoint pathname>`, before fixing a prior `KT-AC-002` finding. A neighbouring checked endpoint cannot close an unresolved record.

Successful fenced completion persists allowlisted constant `checkStates` diagnostics under `consents.executionCheckStates`. Completed actual non-withdrawn scan evidence exposes those sanitized diagnostics; seeded, unfinished and withdrawn check results cannot expose them as live proof. Unknown diagnostic text is replaced with `Diagnostic text withheld.` Five pure fixtures cover exact fingerprint gating and diagnostic privacy, and the scanner denial fixture asserts the canonical endpoint fingerprint.

## Local fixtures and verification

`scanner/demo-engine.test.ts` exercises:

- IDOR on: one authenticated B-owned record is replayed to A and produces one Critical finding with one record hash.
- IDOR off: B succeeds and A receives 403; the result is checked, has no finding, and the denial request is logged.
- Unknown-owner, public, and shared records: no owner proof means no Critical finding and an unresolved state.
- Invalid credentials and missing sign-in ID: both remain not-checked.
- The built-in collection: anonymous public read returns all demo rows when Supabase is enabled, while an authenticated collection returns only that user's rows.

Focused commands:

```bash
pnpm exec vitest run scanner/demo-engine.test.ts scanner/safe-scan.test.ts
pnpm exec tsc --noEmit --pretty false
```

The scanner remains read-only. It does not create, update, or delete application records, and this repair does not restart workers, run managed scans, write the demo database, or change the UI. The demo users, routes, and fictional data are local fixtures only; real applications may use different identity envelopes, ownership fields, shared-record semantics, or authorization responses. When those signals cannot be established conservatively, Kote reports unresolved/not-checked rather than manufacturing proof.

Source credit: Kote is designed and developed by [mydesignnexus](https://www.mydesignnexus.in/).
