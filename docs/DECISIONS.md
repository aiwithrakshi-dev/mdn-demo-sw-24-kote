<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Decisions

The provisioned SQL dialect is MySQL; use Drizzle MySQL rather than an external database. Custom email/password auth is explicitly requested and replaces the starter’s OAuth interface. Embedded HTTPS Preview requires SameSite=None; Secure cookies and frameable pages; application-owned CSRF checks remain necessary. The requested SameSite=Strict and framing denial cannot coexist with the required embedded Preview. Revisit deployment-specific frame allowlists for production.

The attached design and exact contact override third-party skill defaults that forbid phone numbers, require real provider icons, randomize palettes, force body text at 16px or require every section to fill a screen. Kote uses the specified 15px body, named providers without logos, actual WhatsApp contact and original limestone fort imagery.

Design resources were cloned from https://github.com/aiwithrakshi-dev/claude-design-skills and read locally. Account-level installation on the Manus Skills page has not been performed; local project use is not represented as account installation.

All security claims must identify the checked scope and limits. A public key is not a secret. Findings from fictional seeded history are demo data; a new scan must perform actual requests. Found secrets are never used to call providers.

## Stable encryption key without a user-supplied API key

The provisioned `MANUS_JWT_SECRET` is server-only. An explicit 32-byte `MASTER_KEY` wins when configured. Otherwise the resource module derives an isolated 32-byte AES key with HKDF-SHA256, the fixed salt `Kote managed AES-GCM v1` and info `owner-supplied scan inputs`. The secret is never printed or sent to the browser. Workspace and app IDs remain AES-GCM associated data. Rotation of the root signing secret requires ciphertext re-encryption; otherwise old encrypted inputs deliberately fail authentication. There is no static demo encryption key or plaintext key in the database.

## Narration ASR difference

Measured whole-film ASR returned 266 words and a 128.9395-second source. The remaining normalized lexical difference is `form` versus `forms` in chapter 03 (3.85% chapter WER), below the requested 5% threshold. It is retained as a transcription uncertainty, not changed into an invented timestamp. Final-mix, visual-cut, click, OCR and whole-film checks remain pending; preparation is not a sync pass.

## Queue and evidence repair

The initial managed worker audit exposed invalid MySQL claim syntax; all four queued audit attempts were explicitly cancelled, and their zero-request evidence is retained. The queue now uses MySQL clause ordering and a transactional database mutex with global/workspace concurrency checks. Fixture tests do not prove live worker execution. Fresh managed scans are executing on runtime generation 8; only their final results count as evidence.

Only exact seeded-history markers classify fixture scans. Real reconciliation excludes those fixtures, uses the latest actual fingerprint state for risk, and preserves accepted/false-positive states. Completed live scans persist actual checked rule IDs. Queued/failed/cancelled and seeded records do not advertise completed checks. Source-map evidence uses supported mappings and preserves generated positions; malformed/out-of-scope maps remain unresolved.

## Focused UI evidence

The settled v2 audit captured62 cases with20 failures; v3 captured62 with10 failures. These are focused development matrices, not full Section15 acceptance. Dynamic routeIDs, More-sheet inertness, table focus, named CodeMirror content, and shared Button sizes were repaired. Remaining phone geometry/control/API failures are being recaptured narrowly. No expert scores, full visual baselines, or final-film gate are asserted.

## Capability privacy

Reset and invitation outbox capabilities are AES-GCM encrypted at rest under the managed derivation, with scoped associated data. Demo links are immediate, explicitly labelled responses. Simulated delivery is metadata/status only. Password shares use a durable per-link five-failure/15-minute policy, with the denial-of-service tradeoff documented. Merely opening a password share without providing a candidate does not consume its failure budget.

## Two-account ownership and exact absence boundary — 4 December 2026

Two historical proofs are withdrawn, not silently reclassified as successful: scan 60067/finding 60410 reused an anonymous URL cache (`AUTHENTICATED_URL_CACHE_REUSE`); scan 60074/finding 60458 had fresh reads but did not establish B record ownership (`B_RECORD_OWNERSHIP_NOT_ESTABLISHED`). Sanitized replacement exports retain those withdrawals. Actual positives now require distinct authenticated sign-in `user.id` values and matching allowlisted owner metadata; public/shared/unknown records remain unresolved. A Fixed confirmation additionally requires the exact endpoint fingerprint in `confirmedAbsentFingerprints`, not merely a checked rule at a neighbouring endpoint. Safe constant check diagnostics are persisted only on fenced completion and exposed as live evidence only for completed actual, non-withdrawn checks.

## Runtime harness and monitor identity

The guarded generation-10 harness uses fresh isolated workspace/users and the real managed worker. Browser/API assertions share the actual browser session, distinguish expected step-up 403 from the successful retry, retain input/profile booleans, and check persisted COUNT/SUM for every audited scan. Pending verification preparation must never say executed:true; only the worker establishes scan-time proof. The exact global Chai IDOR flag is restored and verified before fixture sessions are removed. Its authorized audit timestamp alone is excluded from protected fingerprints; all original enabled values and other timestamps remain protected. A prepared harness is not runtime proof.

Due monitors now enqueue the scan, queue job and cadence advancement in one bound transaction, after ownership I/O and an exact locked tenant join. Manual monitor runs reuse atomic scan/job identity and the source optional profile/boolean consent/keep policy; missing inputs fail with 409 rather than confirming a fix or silently downgrading. Native monitor runtime/cadence and delivery claims remain open until actual evidence exists.

## Published maintenance authentication and response lifetime

The first published version must include the scheduled handler and additive schema, with `/api/scheduled/maintenance` mounted before fallback routes. Only a verified HS256 cron ticket plus `GetUserInfoWithJwt`'s trusted taskUid can select an enabled maintenance binding; body identifiers cannot. First-claim work is awaited before ending the HTTP response; completed:true/200 requires exactly one live lease-owned terminal write. Lost leases, missing DB and failed writes fail closed. Concurrent/replayed calls retain durable idempotency. The 90-second maintenance/20-second queue-drain bounds do not prove arbitrary Full scans finish under autoscale; in-flight maintenance cannot yet be cancelled. Registration and actual issued-ticket proof are deferred until successful publication, not inferred from 14 mocked fixtures.

## Initial app payload

Forms and resource/report code are route-lazy behind labelled Suspense in the unchanged workspace shell. The measured initial `/app` graph is 208.73 KB gzip, including root, workspace and both shared preload chunks, below 240 KB. That is a build graph result, not Lighthouse/Core Web Vitals acceptance. The separate 3D payload remains under active optimization and cannot be omitted from its own budget or hidden by splitting chunks.

## Fort lighting roles — 4 December 2026

The landing fort keeps one restrained warm `--medium` directional key and a token-backed neutral ambient fill (`--surface` in light, `--ink` in dark). The fill is for legibility across the limestone, teal tower, and repair gap; the key supplies directional form; the existing token-backed `--ink` contact shadow supplies grounding. No palette token changed. Wall materials remain token-only and use the light `--line`/`--surface-2` values or the dark `--ink-2` neutral value so dark-mode walls remain visible without turning the primary teal into neon.

## Generation11: preserve zero-valued layout reset utilities

Actual V9 phone More-sheet geometry was outside the viewport (top2871.39px) and its overlay measured0×0. A separate browser diagnosis confirmed `position:fixed`, no transform, and missing effective bottom/inset constraints. Actual emitted CSS lacked `.bottom-0`, `.inset-0` and `.inset-x-0`: replacing Tailwind's spacing map had omitted zero. Restore the neutral `0:'0px'` reset entry beside the existing exact4–80token spacing values. Zero is a layout reset, already explicitly excepted by the audit, not a new nonzero spacing increment. Do not exempt the offscreen dialog. Recheck sheet/backdrop geometry, focus containment, Escape and focus return at360/390in both themes; preserve V9 and perform a later broader affected capture because zero utilities are shared. This does not change roles, requests, consent or scanner behavior.
