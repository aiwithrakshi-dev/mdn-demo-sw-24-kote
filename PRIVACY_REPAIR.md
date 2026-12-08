<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Kote privacy repair

This patch is limited to public password-protected share links, simulated capability delivery, and maintenance handling of encrypted outbox rows. It does not change `server/kote/api.ts` or bootstrap wiring.

## Platform-admin boundary

The resource and workspace-operation auth guards now return `403 FORBIDDEN` for a `platformAdmin` session on every customer/workspace route, including read-only `GET` routes. The only exceptions are explicit `/admin/*` resources, the platform-admin `/outbox` metadata view, and `/auth/*` identity paths. Maintenance remains platform-admin-only because it is already an administrative control, not a customer-resource route. This keeps the platform admin in the admin console without granting ordinary workspace/customer permissions.

## Public share-link protection

`kote_share_links` keeps the existing token hash, expiry, and revoke fields and receives three additive fields through `ensureResourceSchema()`:

- `password_failed_attempts INT NOT NULL DEFAULT 0`
- `password_window_started_at TIMESTAMP NULL`
- `password_locked_until TIMESTAMP NULL`

A password-protected public report permits **5 failed password attempts in a 15-minute window**, then locks that link for 15 minutes. The state is per link, durable in MySQL, and updated while holding that link row `FOR UPDATE`, so concurrent requests cannot lose increments. A successful password resets the counters. A window that has elapsed starts at one failure on the next failed request; no cleanup job is required.

This is intentionally shared protection rather than an IP-only counter. It prevents a distributed password-guessing attack against one link, but it creates a denial-of-service tradeoff: someone who can cause five wrong attempts can temporarily lock a link for everyone. Owners can revoke and recreate a link if needed. No IP address is stored or logged.

Bcrypt work is bounded by `server/kote/privacy.ts`: at most eight comparisons run concurrently, with a bounded waiter queue and bounded input/hash sizes. Malformed or overlong candidates fail closed. The share route does not log the candidate password, token, IP, or database/driver error.

Invalid, expired, revoked, locked, and wrong-password links use the same generic `404 NOT_FOUND` response. The public response retains `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. Database failures use only a generic `503 UNAVAILABLE` response.

## Capability encryption

`server/kote/privacy.ts` exports `encryptCapabilityPayload()` and `decryptCapabilityPayload()`. It uses AES-256-GCM with a random 12-byte IV and scoped associated data containing only the capability kind, workspace ID, and user ID. With `MASTER_KEY`, the same accepted 32-byte hex/base64 formats are used. When `MASTER_KEY` is absent, the key is derived with HKDF-SHA-256 from the managed `MANUS_JWT_SECRET` using the same Kote managed-secret derivation family as encrypted scan inputs. Secrets are never printed.

The encrypted envelope is JSON-safe and contains `format`, `algorithm`, `aad`, `iv`, `ciphertext`, and `authTag`. The raw invite/reset capability remains only in the short-lived request process and in the explicitly labelled demo response. The password-token table continues to store only `SHA-256(rawToken)` in `token_hash`.

Both invite issuers owned by this patch encrypt their outbox payload before insert. The payload still contains the eventual `invitePath` for a simulated delivery, but the raw path/token is inside ciphertext. In `DEMO_MODE=true`, the response may include:

```json
{
  "demoLink": "/invite/<raw-token>",
  "demoLinkLabel": "Demo mode: this link would be emailed."
}
```

The demo link is not a delivery claim and must remain visibly labelled in clients. No real email or webhook delivery is implemented.

## Maintenance and admin views

Maintenance selects only queued outbox IDs and changes status/timestamp to `simulated_sent`. It never parses, decrypts, wraps, or rewrites `payload`, preserving encrypted-at-rest data. Existing admin outbox routes already return metadata only (`id`, scope IDs, kind, recipient, status, timestamps); they do not select `payload`.

## Parent integration contract for forgot-password

The parent owns `server/kote/api.ts`. In its existing `POST /auth/forgot-password` handler:

1. Keep the current `newToken()` and `hashToken(token)` insert into `kote_password_tokens` unchanged; only the hash belongs in the password-token table.
2. Import `encryptCapabilityPayload` from `./privacy`.
3. Before inserting `kote_outbox`, build:

   ```ts
   const payload = encryptCapabilityPayload(
     {
       resetPath: `/reset-password/${token}`,
       delivery: "simulated",
     },
     {
       kind: "auth.password-reset",
       workspaceId: null,
       userId: Number(user.id),
     }
   );
   ```

4. Store `JSON.stringify(payload)` in the existing `kote_outbox.payload` column. Do not store the raw reset path/token in that JSON.
5. Preserve the existing generic success response for known and unknown emails. When `DEMO_MODE=true`, return the raw `demoLink` plus `demoLinkLabel: "Demo mode: this link would be emailed."`; never return it as an email-sent claim.
6. If encryption is unavailable, return a generic `503 OUTBOX_UNAVAILABLE` response and do not insert a password-token row without its corresponding encrypted outbox record.

The reset consumer does not decrypt the outbox. It continues to receive the raw token only from the explicitly labelled demo link or a future real delivery adapter, and validates it by hashing it and matching the existing single-use row.

## Verification

Focused fixtures live in `server/kote/privacy.test.ts`. Run them with:

```bash
pnpm exec vitest run server/kote/privacy.test.ts
pnpm exec tsc --noEmit --pretty false
```

No scan runner/evidence files, API caller, bootstrap, seed, restart, network scanner, or existing data are changed by this repair.
