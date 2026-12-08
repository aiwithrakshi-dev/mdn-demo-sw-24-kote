<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Kote acceptance TODO and unresolved outcomes

**Status:** all outcome rows below remain open unless the text explicitly says that a bounded evidence run observed a partial behavior. A passing fixture, implementation note, seeded history row or API response is not a full acceptance pass. Kote is unpublished, has no final URL, and the final product film is not rendered.

## Evidence integrity and release blockers

- [ ] Preserve the generation-9 configured fixture snapshot of **53 tests across 13 files** as a pre-change snapshot. It predates pending scanner-accuracy, monitor and fixture changes; do not relabel it as final.
- [ ] Preserve privacy-v1 as **17/17** bounded checks: it used a fresh synthetic report marked `syntheticFixture: true`, `executed: false`, did not restart the server, start the scanner or queue worker, and did not create a new scan.
- [ ] Preserve focused UI v5 as **16/16** settled captures across `/app/apps/1`, `/app/findings/1` and `/app/design-system` at 390×844 and 1440×900 in light/dark plus finding worst-case captures. It is not the complete seven-viewport Section 15 gate.
- [ ] Preserve keyboard/lifecycle v1 as **7/7** bounded checks at 390×844. It opened the built-in owner reset/delete dialogs without submitting them, deleted only a fresh synthetic workspace, did not restart, and did not reset/delete a built-in workspace.
- [ ] Preserve fresh managed lifecycle evidence as **17/17** fixture checks. It proves selected fresh-workspace guards/deletion/cleanup, not successful built-in demo reset.
- [ ] Preserve integration-v4 JSON as **45/45** reported checks with real Standard scans 60072/60073, Full scan 60074, cancelled scan 60076, monitor-created scan 60077 and four report formats. It is current execution evidence, but the two-account B-ownership accuracy is under repair and Full scan 60074 is not final proof.
- [ ] Preserve integration-v3 as **43/45**, including both failed assertions. Do not convert the repaired scope/trailing-slash or premature token-restoration harness defects into retroactive passes.
- [ ] Keep the generation-8 cached Full-scan `KT-AC-002` observation withdrawn. It reused URL-only cached unauthenticated responses after two sign-ins, did not prove fresh B-session and A-session reads, and must not be used as cross-account evidence or a passing full report.
- [ ] Do not publish or report completion until the deployed URL exists, the final film is rendered, `film/SYNC_REPORT.md` passes, Sections 15/16/17 pass, and every Section 20 row has deployed evidence.

## Product promise, actors and non-negotiable safety

- [ ] Keep the product claim limited to observed checks and findings. Never say that an app is “secure”, “safe” or “hack-proof”; show **“What automated checks can’t tell you”** for business logic and unreachable flows.
- [ ] Keep Kote itself on Manus-managed MySQL/file storage through Drizzle. Do not add Supabase, Firebase, MongoDB Atlas, PlanetScale, Neon, Redis, another external database/queue, payments, checkout, subscriptions, analytics or required API keys.
- [ ] Keep one `APP_NAME` constant and the source credit exactly **“Design & developed by mydesignnexus — https://www.mydesignnexus.in/”**. Keep contact exactly **“WhatsApp Contact: +91 8861 241984”** and derive both from `shared/credits.ts`.
- [ ] Keep all six demo accounts working with password `Demo@12345`: `owner@pixelkatte.demo` Owner, `admin@pixelkatte.demo` Admin, `member@pixelkatte.demo` Member, `client@chaicorner.demo` Client viewer limited to Chai Corner, `owner@solo.demo` Owner in Solo Maker, and `admin@kote.demo` Platform admin. Keep Chai test accounts `asha@chai.demo` and `ravi@chai.demo` at `Test@12345` as fictional fixtures only.
- [ ] Enforce actors server-side: Platform admin has admin console/rules/platform fingerprints/vulnerability/watermark rights only; Owner/Admin manage workspace/team/clients/settings, add/verify apps, run all scans with consent, change statuses/accept risk, manage fixes/monitors/shares and delete/reset; Member can add/verify, run Standard scans, mark fixed/false positive and use fixes but cannot opt in; Client viewer can see only their client’s apps/reports and view prompts; no client viewer access to workspace actions.
- [ ] Keep exact safety exception: requests are `GET`, `HEAD` or `OPTIONS` only, except sign-in at the owner-supplied test-account endpoint. Never submit customer forms, write rows, use a found secret, inject payloads, fuzz, guess passwords, scan ports/other hosts or generate load.
- [ ] Enforce exact bounds: at most **2 request starts/second**, **2 concurrent**, **600 requests**, **50 MB response bytes**, **15 minutes**, **200 crawl pages**, **1 MB per response**, **15 seconds per request**; back off/stop on repeated `429`/`5xx`; respect `robots.txt` unless the owner opts out; use `KoteScanner/1.0 (+https://<app>/scanner)`.
- [ ] Resolve and block private, loopback, link-local and cloud-metadata addresses; allow only the exact built-in demo target exception. Do not follow redirects outside the exact verified origin and optional base path.
- [ ] Retain only secret first/last four, hash and masked bounded context; retain database counts/column names only; discard response bodies after analysis; never persist full secrets, passwords, policy exports or database rows. Encrypt test-account passwords/policy exports with AES-256-GCM using workspace/app associated data and expire/delete them on schedule.
- [ ] Log every request with purpose and show it in **“What we sent”**. Sanitize URL userinfo, token-like query values, JWT/key values and fragments; never persist request bodies or authorization headers.

## Authentication, sessions, step-up and isolation

- [ ] Password policy: bcrypt cost 12 or argon2id, at least 10 characters with a letter and number, common-password rejection; after **5 failed attempts**, lock for **15 minutes**. Prove the final wrong attempt locks the account and the correct password is denied during lock.
- [ ] Session policy: random **32-byte** token, only hash stored, `HttpOnly`, `Secure`, `SameSite=Strict` `kt_session`, **12-hour sliding** expiry. Reconcile this with embedded Preview’s documented `SameSite=None; Secure`/frameable exception in `docs/DECISIONS.md`; do not call the preview exception production self-scan acceptance.
- [ ] Step-up password confirmation is required for Supabase/two-account consent, adding test accounts, creating share links and deleting apps; step-up validity is **10 minutes**. Capture expiry and denial behavior.
- [ ] Reset and invite tokens are hashed, single-use, sent to the simulated outbox, reset expires in **30 minutes**, invite in **7 days**. In `DEMO_MODE=true`, show the link with exact label **“Demo mode: this link would be emailed.”**
- [ ] Every query is workspace-scoped; client viewers are additionally client-scoped. Cross-workspace and cross-client requests must return exactly the implied **404**, not a data leak. Every verification, scan, consent, status change, share link and export is audit-logged.
- [ ] Run all six roles through every endpoint and expected **200/403/404** matrix, including denied platform/admin/owner controls and client-only reads. Record no empty role/endpoint cells.
- [ ] Complete workspace export/deletion and retention settings without leaking credentials or unrelated workspace rows.

## Data, seed, demo apps and reset behavior

- [ ] Make `npm/pnpm run seed` idempotent for demo workspaces, deterministic with `faker.seed(22)`, relative to today, and non-destructive to existing edits on restart. Every tenant row has `workspace_id`; scans, requests and audit logs are append-only.
- [ ] Keep Pixelkatte Studio demo with Chai Corner, Tutorly, Vastra Rentals and Hubli Hardware, eight apps across Lovable/Bolt/Replit/v0, 90 days of fictional history, findings in every category/severity/status, every fix kind, simulated pull requests, monitors, alerts, badges in each state and a share link. Keep Solo Maker isolated.
- [ ] Chai Corner must expose the seeded issues: legacy `service_role`-style JWT, fake OpenAI-style key, public source maps, public-key-readable `orders` containing personal-looking names/phone columns, policy trusting `user_metadata`, unauthenticated `/api/admin/export`, sequential order IDs, missing CSP and outdated advisory library.
- [ ] Tutorly must remain mostly well-built with exactly one Medium exposed-source-map finding and two Low findings in the accepted scan case.
- [ ] Each Chai issue must have an Admin → Demo apps apply-fix switch; applying a fix and rechecking must confirm the rule; Reset demo apps must restore every issue. Run the successful built-in reset, which is currently unproven.
- [ ] Never use seeded fictional history as actual execution. A seeded-history scan must have the exact marker (`seeded-history-v1` or workspace-specific version), `executed: false` and empty `checkedRules`; it must not change live finding history, risk or alerts.

## App registration and ownership outcomes

- [ ] Registration accepts exact HTTP(S) origin plus optional scope path, rejects credentials, query/hash components, unsafe/non-HTTP origins, path traversal and cross-workspace client IDs; detects or permits Lovable, Bolt, Replit, v0, Base44 or other platform.
- [ ] Prove all three ownership methods: DNS TXT `kote-verify=<token>` on `_kote.<host>`, home-page `<meta name="kote-verify">`, and `/.well-known/kote-verify.txt`. Tailor steps to builder/host and provide copy buttons/live **“Check now”**.
- [ ] Re-check ownership immediately before every scan and monitor run. Removing the token must make the worker stop with exact message **“Ownership could not be confirmed”**; an unverified app, private address and out-of-scope redirect must be refused. Failed attempts are rate-limited; blocked origins and `/scanner` abuse reports persist safely.
- [ ] Preserve exact trailing-slash/base-path acceptance: `/demo-apps/chai-corner` and valid descendants are in scope; out-of-scope siblings and hosts are not. The generation-8 scope defect remains historical until a fresh runtime retest.

## Scan execution and progress

- [ ] Start scans only for a verified app; create scan and durable queue job atomically with stable `scan:<workspaceId>:<scanId>` identity. If either insert fails, roll back; never select “newest scan/job” to identify the request.
- [ ] Show phases in order: **Verify → Discover → Bundles → Secrets → Headers and transport → Exposed files → Access → Supabase → Two-account → Dependencies → Report**. Stream progress by SSE, include phase timings, request/page counters and findings, and offer **Cancel**.
- [ ] Use a fresh Playwright context per scan, downloads off, dialogs dismissed, navigation scope-limited, and only the one Supabase host found in the app’s own code for opt-in Supabase checks.
- [ ] Cancellation must fence further request logs, findings, status/risk/badge/alert updates and successful-result writes; a cancelled/failed/lost-lease run cannot confirm a fix. Prove cancellation while work is running, not only an already-terminal row.
- [ ] Queue must be locked/idempotent with retries, worker leases, global concurrency **2**, per-workspace concurrency **1**, job_runs and graceful shutdown. Prove multi-worker contention, stale lease fencing, retry and actual phase resume after restart; current implementation does not prove phase resume.
- [ ] Final `scans.requests` and `scans.bytes` must reconcile from persisted request rows including ownership verification and owner test-account sign-ins. Do not use engine-local counters that omit verification. Preserve the shared `ScanBudget` through verification, crawler, bundles/maps, Supabase and two-account transport.

## Discover, bundles and rule coverage

- [ ] Crawl only pages/routes/scripts/network calls/cookies/headers actually observed; collect API endpoints from bundle/network and call only already-seen endpoints with `GET` and no session for access checks.
- [ ] Parse JavaScript with `acorn`; resolve supported source maps to exact source file/line/column; discard `sourcesContent`; preserve an unresolved reason instead of inventing a location. Test minified one-line, deleted tracked and untracked source cases.
- [ ] Implement and fixture-test every `KT-SEC`, `KT-SB`, `KT-AC`, `KT-EX`, `KT-HD` and `KT-DEP` rule with positive and negative cases, correct confidence, OWASP Top 10:2025 mapping, location, redacted evidence, references and stable fingerprint. A rule not actually reported in `checkedRules` cannot confirm Fixed.
- [ ] Secret evidence must include file, line, column, redacted value such as `sk_l…9fQa`, SHA-256 hash and masked context. Fix text must always say **“rotate the key at the provider first”**, then move it server-side/environment, remove it from browser code and redeploy.
- [ ] Supabase discovery must use app code (`from('orders')` or `/rest/v1/orders`), one count-only read with `Prefer: count=exact`, range `0-0`, and one single-row read whose values are discarded and only column names kept. A count above zero is a finding; personal-looking columns such as email/phone/address/Aadhaar/PAN/date of birth raise severity to Critical. Public publishable/legacy `anon` keys are Info only.
- [ ] Policy export accepts the specified tables/RLS/policies/roles/`using`/`with check`/views/`security_invoker`/security-definer/grants JSON, evaluates RLS/open-`anon`/`user_metadata`/security-definer/auth.users/RLS-off lints, links Supabase advisor documentation, suggests Security Advisor and deletes encrypted export after **7 days**. Never test write access by writing.
- [ ] Access checks classify personal fields, list sizes and admin routes; sequential IDs alone are **Info**. Only the two-account check can prove cross-account record access.
- [ ] Two-account positive flow: owner adds Asha and Ravi with encrypted credentials; B signs in at the app’s own sign-in page, successful B `GET`s for B’s records are recorded, A signs in and replays only those `GET`s, and a B-record match is **Critical**. Nothing is written as either user. Negative/fixed flow must stop proving access after Chai’s fix.
- [ ] Cache keys must include URL and normalized request headers/session identity. Anonymous cannot satisfy owner-session; B cannot satisfy A; Supabase keys cannot cross-satisfy. Require successful fresh B-session GET and A-session replay before `KT-AC-002` is checked; retain only matched count and SHA-256 hashes, never raw IDs.

## Findings, risk, fixes and lifecycle

- [ ] Findings expose plain explanation, redacted evidence, location, how checked, references and stable fingerprint; statuses are **Open**, **Fixed**, **Reopened**, **Accepted risk** with reason/expiry, and **False positive** with reason.
- [ ] `Fixed` is written only after a successful targeted recheck reports that rule ID in actual `checkedRules` and the fingerprint is absent. A successful scan status alone is not proof. Failed/cancelled/missing-input/lease-fenced runs never fix.
- [ ] A targeted recheck derives profile/consents from the source scan; it must not silently downgrade Supabase, two-account or Full to Standard. Optional rechecks require Owner/Admin and recent step-up; Members retain Standard rechecks and `falsePositive` only; Members cannot set `open` or `acceptedRisk`.
- [ ] Missing encrypted two-account inputs must return **409 `NEEDS_INPUT`**, queue nothing and not mark fixed; verify only counts/expiry, never decrypt/log credentials in the gate.
- [ ] Live risk uses latest actual finding per fingerprint; Info-only open findings yield **Clear**; higher open severity controls risk. Seeded history is excluded. Reopened findings and accepted-risk expiry must be visible in compare/audit history.
- [ ] Provide builder prompts for Lovable, Bolt, Replit, v0, Base44, Cursor, Claude Code and generic; exact table/column/file/route/header values must be filled. Provide review-only SQL using `(select auth.uid()) = user_id`, `app_metadata` instead of `user_metadata`, and `security_invoker = on`; never run customer SQL.
- [ ] Provide Netlify/Cloudflare `_headers`, Vercel `vercel.json`, Express/helmet, CORS and cookie config; downloadable real `.patch`; GitHub adapter must display **“Simulated”** with branch/diff/status and never imply a real PR.
- [ ] Copy action must show **“Copied for Lovable”** or the matching builder. Mark Fixed must queue an exact targeted recheck and show confirmed Fixed or Reopened.

## Reports, compare, monitors, badges, sharing

- [ ] Report displays risk, counts, findings, **“What we checked”**, **“What automated checks can’t tell you”** and filters by severity/category/status; export page, A4 PDF with 20mm margins, CSV, JSON and SARIF 2.1.0. Keep findings’ heading with body in PDFs.
- [ ] Compare two real scans and display new, fixed, reopened and unchanged findings; never compare against invalidated seeded or withdrawn two-account proof.
- [ ] Monitors support daily/weekly rescan with last profile; Supabase/two-account only when consent remains on; certificate expiry and header drift checks; alerts for new Critical/High, reopened, failed verification and certificate expiring within 14 days in app, simulated email and HMAC-signed webhook.
- [ ] Badge routes `/badge/:slug.svg` and `/checked/:slug` show only observed dated states: green **“Checked by Kote · no high-risk issues open · scanned 4 Dec 2026”**, amber **“Issues open”**, grey **“Not scanned in 30 days”**, plus checked list and no-security-guarantee note. Never use the word “secure”.
- [ ] Shares are read-only, scoped, expiring and revocable; password-protected shares return generic **404 `NOT_FOUND`** for missing/incorrect/expired/revoked access as applicable, do not consume attempts for missing password, and lock after five concurrent wrong attempts. Do not leak share existence.
- [ ] Privacy tests must preserve no-store/no-referrer for synthetic reports, generic errors, encrypted outbox/capability formats, exact fixture cleanup and unchanged unrelated data. Synthetic evidence must remain marked unexecuted.

## Public routes, app screens and UI states

- [ ] Cover public routes `/`, `/rules`, `/scanner`, `/badge/:slug.svg`, `/checked/:slug`, `/r/:token`, `/login`, `/signup`, `/forgot-password`, `/reset-password/:token`, `/invite/:token`, `/guides`, `/privacy`, `/terms`, `/humans.txt`, 404 and both `/demo-apps/...`; app routes `/app`, app/new/detail/verify/scan, scan/report/requests, finding, compare, fixes, monitors, alerts, clients, activity, design-system, about and all settings; platform routes `/admin` and every admin child.
- [ ] Every screen has loading skeleton, empty state with one clear next action, error state with retry, populated state, long-content behavior and permission-limited state, and works at 360px.
- [ ] App shell has collapsible sidebar/phone bottom bar, workspace switcher, New scan, Ctrl/Cmd+K command menu, notifications, user menu, dismissible demo banner and credit at sidebar foot/phone More sheet.
- [ ] Landing order is exact: hero with **“Built it with AI? Check it before someone else does.”**, Try the demo, Watch the product film; film section directly next with no content between; problem; pinned story; Chai demo report; checks; safe-by-design; fixes/badge/agencies; FAQ including **“Can Kote say my app is secure?” — no**; Contact us; footer.
- [ ] Use token-only colors/type/spacing, severity shape plus word plus color, focus ring `2px --primary` with `2px` offset, no gradients/glass/neon/purple/hacker green/padlock/emoji/stock photos; motion only transforms/opacity/SVG strokes, under 0.5s in app, instant under reduced motion, no red shake/flash/pulse.
- [ ] 3D appears only landing, sign-in/sign-up side panel and onboarding finish; lazy under 200KB gzip, paused offscreen, WebP/static fallback for no WebGL/reduced motion/Save-Data/≤4GB, and never blocks LCP.
- [ ] Complete all seven viewports × both themes × all route/dialog/sheet/menu/toast/state cases, including 400 findings, 2,000-character explanation, 50,000-character evidence, 600 request rows, long URLs/paths/names, Kannada/Hindi, zero items, counts over 99 and slow 4G.
- [ ] Close UI-001 desktop mobile menu, UI-002 mobile hero nowrap/reflow, UI-003 floating WhatsApp overlap, UI-004 loading-vs-populated evidence gap and UI-005 workspace endpoint/placeholder controls from `docs/UI_AUDIT_REPORT.md`.
- [ ] Complete manual keyboard-only, screen-reader, 200% zoom, 320px reflow, text-spacing and low-end Android checks; the 7/7 keyboard run does not claim screen-reader or full Section 15.

## Feature execution, persistence and production readiness

- [ ] Create `docs/FEATURE_MATRIX.md` with every feature/control/Section 5 flow, API, table reads/writes, roles and automated test; no empty cells.
- [ ] Run `scripts/click-audit.ts` over exactly **47 route entries** for all six roles. Every safe control must evidence request/navigation/visible change; every unsupported/gated/destructive control must be `not-executed` with a reason. Read-only coverage remains `partial` unless all strict conditions pass.
- [ ] Do not treat the stopped read-only-v1 run as a pass: its 350ms settling/end-only writes were insufficient; preserve that failure and the deleted `AIChatBox.tsx` repair history. Run targeted read-only, then authorized generated-fixture mutation mode only; never target seeded workspaces 1/2.
- [ ] After every create/update/delete, reload, read back through API, restart, and read again. Prove database persistence for apps, verification, scans, findings, reports, badges, film metadata, shares, settings, encrypted inputs and jobs; prove no client hard-coded arrays, `Math.random` business data, localStorage-only state or placeholders.
- [ ] Run every Section 5 flow: demo sign-in; add/verify; Standard/Full/opt-in scan; live progress; finding/fix/recheck; Supabase; two-account; compare/monitor/alerts/badge; client/share; invite/reset; owner reset demo data. Trigger every scheduled job and inspect database effect.
- [ ] Complete `docs/FEATURE_AUDIT_REPORT.md` with no dead buttons, unexpected 4xx/5xx, console errors/unhandled rejections, spinner over 10 seconds, invalid-form acceptance or unexplained disabled control.
- [ ] Meet performance: Standard demo scan <2 minutes, Full <4, 400-finding report <1 second, first-load app JS <240KB gzip, 3D <200KB gzip, landing LCP <2.5s, INP <200ms, CLS <0.1, Lighthouse landing ≥90 and app Accessibility ≥95.
- [ ] Prove strict TypeScript, ESLint/Prettier, `lint:design`, `check:credits`, error boundaries, request IDs, validated `SESSION_SECRET`/`MASTER_KEY`/`APP_URL`/`DEMO_MODE`, graceful shutdown, idempotent jobs, queue telemetry, restart phase-resume and Kote self-scan above Low.

## Product film and media acceptance

- [ ] After Sections 15 and 16 pass, render a **100–130 second** film at 1920×1080/30fps and 1280×720: intro, chapters `02 / 08`–`08 / 08`, contact outro; 11–15s chapters; 250–300 words; Manus voice; 48kHz audio; persistent logo/name/counter and `mydesignnexus` badge every frame.
- [ ] Match layouts and text from Section 13: intro headline/callout; seven feature headlines/bullets/highlights; browser-frame real routes; dark outro with **“WhatsApp Contact: +91 8861 241984 · Start Free Today”** and credit line.
- [ ] Include every feature matrix row in `film/coverage.md`; speak only what appears on screen. Keep required opening, credit line **“Designed and developed by MyDesignNexus.”** and closing **“Contact us on WhatsApp at plus nine one, eight eight six one, two four one nine eight four, to get started free today.”**
- [ ] Render H.264 High CRF20 yuv420p/AAC160kbps 48kHz +faststart 1080p/720p, 1080p under 40MB, WebM VP9/Opus, seven chapter clips with 3-second mini-outros, poster, English captions and chapters, transcript. Add metadata title/artist `mydesignnexus` and the exact credit comment.
- [ ] Pass WER <5%; chapter cuts ±200ms; bullets/clicks ±250ms; highlights ±300ms; badge/counter matching; one frame per second badge; outro OCR for `+91 8861 241984` and `mydesignnexus.in`; −16 to −17 LUFS, ≤−1.5 dBTP, no clipping, no silence over 1.4s before fade, music ≥10dB below speech.
- [ ] Embed section `id="film"` headed **“See Kote in 2 minutes”** directly after hero, reserved 16:9 frame, poster/play button, lazy `<video controls playsinline preload="none">`, WebM then MP4, 720p below 768px, captions on, chapter chips, transcript, AI voiceover label and WhatsApp button. No sound autoplay or CLS.
- [ ] Do not create `film/AUDIT_READY` or enable final render before Sections 15/16 pass. Current audio/timing preparation is not final media.

## Credits, exports and deliverables

- [ ] Every hand-written source file begins with the shared-credit header; bundles retain banner; package files have author; README/NOTICE/`humans.txt`/meta author/link, `X-Built-By` API header and startup credit exist; `check:credits` verifies wording/count and every route/frame.
- [ ] Kote marketing/public pages show full credit and WhatsApp text/link/tel; app shell/about show credit/contact/version; shared reports/PDFs/badge page show only small credit; badge image itself only says Checked by Kote; SARIF/JSON/fix prompts stay machine-clean; zips contain `CREDITS.txt`; generated SQL/config has one-line credit comment; public marketing pages have 56px WhatsApp button that never covers content/video controls/phone bar.
- [ ] Deliver the deployed URL and demo accounts; film and clips plus `/#film`, `/guides`, `film/coverage.md`, `SYNC_REPORT.md`, `QA.md`; screenshots of hero/film/contact/main app/live scan/finding fixes at phone size; Chai/Tutorly PDFs and SARIF; README, `docs/THIRD_PARTY.md`, `DESIGN.md` and every named docs file; report every remaining item with exact blocker/next step.

## Subsequent evidence correction — 4 December2026

Generation9 scan60074's KT-AC-002 finding60458 was withdrawn with `B_RECORD_OWNERSHIP_NOT_ESTABLISHED`: fresh authenticated reads were present, but the scanner compared3 returned records without establishing B ownership. The exact transaction preserved scan/request/history rows, retained only safe count/hash evidence, set the finding falsePositive with an explicit audit-invalidity reason and removed the rule from checkedRules. `output/reports/integration-v4/withdrawn-check.json` records the scoped operation. Its45/45 harness result remains historical execution evidence, not valid two-account proof.

Read-only SQL confirmed persisted/logged request and byte totals match exactly:60072=(11,5567),60073=(8,2839),60074=(17,6734),60077=(11,5567). A guarded preflight build completed, but its first-app and3D gzip budgets fail: index193.38KB plus eagerly loaded workspace232.70KB; FortScene258.34KB. Further source changes require another build and affected checks.


## Generation 10 evidence reconciliation — 4 December 2026

The authoritative preflight is recorded in [`docs/GENERATION10_PREFLIGHT.md`](GENERATION10_PREFLIGHT.md). `/tmp/kote-generation10-final-tests.log` records `pnpm test` at 10:30:57Z with **89/89 tests across 17 files** in 51.68 seconds. This log predates the four added runtime-harness fixtures; do not relabel it as a 93-test pass until the full suite is rerun. The later `server/two-account-runtime-harness.test.ts` follow-up passed four focused tests at 10:37:38Z, and the root/standalone checks passed afterward. A fresh live two-account runner is active and its report is not available; the parent owns that report and output.

The guarded `/tmp/kote-generation10-build.log` records `pnpm build` with 0 design violations, 259 source files checked, and no missing credit entries. The current `/app` initial graph is **208.73 KB gzip** (`index-Bj_Bb2fj.js` 193.41, `Workspace-Cyx3VKcv.js` 13.08, `WorkspaceData-CMznU9hO.js` 1.29, `useMutation-CEwair2-.js` 0.95), under the 240 KB budget. Forms 7.58 KB, Resources 180.14 KB, and schemas 34.71 KB are deferred and not initial `/app` code. `FortScene-CYDNo1l_.js` is **198.17 KB gzip** with the root entry already loaded; the older 258.34 KB and 426.08 KB measurements remain historical. No runtime/performance/Lighthouse/visual pass is inferred.

Generation 10 managed restart evidence reports PID 93205 ready at 10:35:18Z. Missing-ticket and forged-body `taskUid` requests to `POST /api/scheduled/maintenance` both returned `401 SCHEDULE_AUTH_REQUIRED`; no issued ticket, schedule registration, verification, or publication exists. The design-skill provenance check reports 69 skills locally available but account installation remains unconfirmed. Film remains gated by Sections 15/16, and the complete full audit remains open.

## Generation 11 progress — outcome criteria above remain authoritative

The later [`docs/GENERATION11_PREFLIGHT.md`](docs/GENERATION11_PREFLIGHT.md) supersedes older current/pending summaries. The complete configured gate passed112/21 with clean root/strict TypeScript, guarded design/source/bundle credits, actual208960-byte initial JS including bootstrap and198260-byte incremental Fort. Four valid local two-account worker slices exist, but the full v2 run staysfailed16/1. A separate synthetic missing-input UI probe passed6/6 with confirmedcleanup; Fort functional v4 passed10/10; stronger UI v7 stays54/54failed. Shared CSS, selected-workspace identity, collection DELETE and weekly-create timing repairs are source/mock verified, with fresh affected UI/live-contract results pending. Neither partial evidence nor repaired source ticks complete deployed outcomes. All13 acceptance rows, finalfilm, fullUI/features/restart/native jobs and account69-skill import remain open. See current index for exact remaining work and scope.
