# Click-fixture safety

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

The click-audit fixture helper creates disposable rows only for an explicitly approved full-mode browser run. It never starts a scanner, queue worker, real scan, or server. The parent click-audit script owns the `finally` cleanup call.

## Creation boundary

`createClickFixtures()` performs the managed encryption preflight before schema preparation or fixture data writes. The preflight encrypts the fictional password `Test@12345` with the managed `encryptSecret` helper. If the helper is unavailable, the encryption configuration is invalid, or the result is malformed, creation fails closed before database work. The parent exported the existing server-only managed helper from `server/kote/resources.ts`; this does not add an HTTP credential-export endpoint. This fixture file deliberately does not reimplement encryption or edit product source.

After preflight, all fixture row writes run in one database transaction. Every generated ID is read with `SELECT LAST_INSERT_ID()` on that same transaction connection. No “newest row” lookup is used, so concurrent fixture creation cannot cross IDs. Any later insert, encryption, or validation error is propagated through the transaction and must roll back the partial fixture.

The generated workspaces and all users, clients, apps, scans, findings, badges, verification rows, encrypted test accounts, and sessions use the generated `qa-click-*` scope. Seeded workspace IDs 1 and 2 are rejected as fixture workspace IDs and are never targeted.

## Fictional Chai accounts

The Chai app receives exactly two encrypted test-account rows for route rendering and bounded form preparation:

- label `A`, username `asha@chai.demo`, password `Test@12345`;
- label `B`, username `ravi@chai.demo`, password `Test@12345`.

These are owner-supplied fictional Chai demo accounts, not real identities. The plaintext password is never returned in the fixture object or persisted as plaintext. The fixture uses the managed AES-GCM helper with workspace/app associated data.

## Evidence boundary

The two completed scan rows are synthetic route-rendering history. Their `consents` JSON includes all exact scan-evidence markers:

```json
{
  "syntheticFixture": true,
  "executed": false,
  "evidencePolicy": "never-executed",
  "seededHistory": true,
  "demo": true,
  "seedMarker": "seeded-history-v1"
}
```

The exact `seeded-history-v1` marker is accepted by `server/kote/scan-evidence.ts`, which classifies the rows as `origin: "seeded-history"`, `executed: false`, and with no checked rules. The synthetic findings carry the same non-executed metadata. They are display fixtures only and cannot become proof that a worker made requests or checked rules.

Verification rows remain `status: "verified"` only so the UI can render the populated verification route. Their evidence explicitly carries `syntheticFixture: true`, `executed: false`, `workerProof: false`, and `evidencePolicy: "never-executed"`. A stored fixture verification does not confer worker ownership proof.

## Cleanup boundary

`cleanupClickFixtures()` runs its deletes in one transaction and is idempotent. It tolerates the browser having already deleted one or both fixture workspaces, then removes any remaining child rows by the exact two generated workspace IDs and generated user prefix. It deletes users only when their email matches the exact generated `*.@click-audit.invalid` prefix and deletes workspaces only when their names carry the same generated prefix. An unexpected workspace carrying that prefix or an invalid/seeded workspace ID fails closed.

Calling cleanup again after a successful cleanup is safe. No seeded workspace, built-in demo user, unrelated row, or arbitrary newest row is selected by the helper.

## Focused validation

The mock-only safety tests are in `server/click-fixtures.test.ts`. They cover encryption preflight ordering, transaction-local IDs, rollback propagation, exact fictional Chai account values, synthetic evidence markers, and repeated cleanup after browser deletion. They do not connect to a database, start a server, run a scan, or verify live browser routes.
