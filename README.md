# Kote

**MDN-DEMO-SW-24** · demo project by [MyDesignNexus](https://github.com/aiwithrakshi-dev)

| | |
|---|---|
| Demo number | MDN-DEMO-SW-24 |
| Live demo | https://koteapp-phpbukxc.manus.space/ |
| Prompt | https://drive.google.com/file/d/1ZKSs5TKCtyP_dZSlBeoKoBp93doHKdS5/view?usp=sharing |
| Source archive | https://drive.google.com/file/d/1N4UQAESv--HZ1ITD2HZfhF5uICpFvchv/view?usp=sharing |
| Platform | manus.im |
| Developer | Rakshith |
| Licence | [MIT](LICENSE) |

---

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Kote — Check it. Fix it. Keep building.

Kote (ಕೋಟೆ, “fort”) is an ownership-first, read-only security scanner for apps built with AI builders. It explains observed findings, masks secret evidence and prepares fixes for review. It never claims that an automated scan proves an app is secure.

## Release status

This is an **unpublished development implementation**, not production-ready software. The current [`Generation 11 evidence index`](docs/GENERATION11_PREFLIGHT.md) records one complete configured run of **112 tests across 21 files**, clean TypeScript/design/guarded source and bundle credits, and passing emitted JavaScript byte budgets. The full two-account runtime-v2 remains **failed: 16 passed, 1 failed**, although its positive, exact-denial/fixed, reopened and manual-monitor worker slices are valid bounded evidence. The separate fresh synthetic missing-input UI probe passed 6/6 with confirmed cleanup; it is not worker proof. Withdrawn two-account findings from scans60067/60074 remain invalid. Focused UI v9 completed **50 captures, 47 failed, 0 not examined**; v7 (54/54 failed) and v8 (50/50 failed) remain historical failures. Fresh resource-contract v2 passed **21/21** selected identity/deletion/initial-cadence HTTP/DB checks with scoped fixture cleanup, not native execution or full feature acceptance. The later A-07-only target recheck is tracked separately in `docs/UI_TARGET_FOLLOWUP.md`. Complete UI/feature/role/control/restart/scanner/native-scheduling/production-performance acceptance is still open; none of these results is a full Section15/16 pass.

The reported hero and sidebar defects (broken managed illustration; workspace content offset under the fixed rail) are repaired and recorded in [`docs/HERO_SIDEBAR_REPAIR.md`](docs/HERO_SIDEBAR_REPAIR.md).

The later shared-zero affected UI V11 completed **30 captures, 26 failed, 0 not examined**. It repaired the offscreen More-sheet positioning, not the full UI gate; the final icon/centering regression and latest build are indexed in [`Generation 11`](docs/GENERATION11_PREFLIGHT.md). See [`Development handoff and exact remaining work`](docs/DELIVERY_STATUS.md) for requested deliverable availability and the next steps.

The narrated film has Manus-generated audio and measured timing preparation only. There is no final film or passing final sync report. Its renderer and player remain behind the specification's UI/feature audit gates. No live publication URL is available yet.

## Setup in the managed project

Use Node 20+ and the pinned pnpm 10.18.0 workspace. The repository has `client`, `server`, `film`, `shared`, `scanner` and `examples` package workspaces. The accepted project is `/home/ubuntu/koteapp` and uses Manus-managed MySQL and file storage. Do not connect an external database or queue, enable billing, or add analytics.

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm lint:design
pnpm check:credits
pnpm build
```

The managed development command is `NODE_ENV=development pnpm exec tsx server/_core/index.ts`, declared through the project runtime at port 3000. Manage that existing command through the Manus runtime rather than launching competing servers. `pnpm dev` is the repository's watch command; `pnpm start` serves the compiled production entrypoint and static output. `/api/health` and `/api/v1/health` expose readiness.

`pnpm db:migrate` applies checked-in Drizzle migrations. Boot also performs versioned/additive Kote schema preparation before readiness and starts the database-backed worker. `pnpm seed` targets the deterministic built-in demo data. **Development and publication share the database**: a restart is not a fresh database, and seed/reset/delete operations must not overwrite unrelated workspaces or user edits. The owner-only built-in demo reset has guard tests but still lacks a successful built-in reset execution test.

### Environment and credentials

`DATABASE_URL`, `MANUS_JWT_SECRET`, `MANUS_PROJECT_ID` and platform service credentials are provided server-side by Manus. Never print them, put them in frontend bundles, or commit `.env` files. `PORT` controls the listener. `APP_URL`, when configured for publication, must be a valid application origin. `DEMO_MODE` controls clearly labelled demo links/chips and presently defaults to true for this demo implementation.

AES-256-GCM input encryption uses a configured 32-byte hex/base 64 `MASTER_KEY`; in this managed environment the documented compatibility path derives a key with HKDF-SHA 256 from the managed signing secret. Workspace/app IDs are authenticated associated data. Reset/invite capability envelopes use separately structured associated data. Changing the key requires re-encryption or deliberate deletion of existing ciphertext. A separate `SESSION_SECRET` is not used for Kote's opaque, hashed session tokens. Required explicit-secret/environment acceptance is still open; do not introduce guessed credentials.

HTTPS embedded Preview requires `SameSite=None; Secure` and frameable pages. This conflicts with the specification's final Strict-cookie/framing-denied self-scan requirements and is recorded in `docs/DECISIONS.md`; it is not a passed production security check.

## Demo access

All six fictional Kote accounts use password **Demo@12345**:

| Email | Role | Workspace |
|---|---|---|
| owner@pixelkatte.demo | Owner | Pixelkatte Studio |
| admin@pixelkatte.demo | Admin | Pixelkatte Studio |
| member@pixelkatte.demo | Member | Pixelkatte Studio |
| client@chaicorner.demo | Client viewer | Chai Corner only |
| owner@solo.demo | Owner | Solo Maker |
| admin@kote.demo | Platform admin | Administrative console only |

Built-in Chai test accounts are `asha@chai.demo` and `ravi@chai.demo`, password **Test@12345**. These are fictional fixtures, not real identities. Chai Corner and Tutorly are served under `/demo-apps/`; only the exact built-in targets receive the private-address exception. Historical demo scans/findings are explicitly fictional and never counted as executed evidence.

## Architecture

React 19, TypeScript, Vite and token-driven Tailwind implement the interface. React Router registers dynamic app/scan/finding families explicitly; TanStack Query reads real REST resources; Radix supplies dialogs/sheets, React Hook Form/Zod supplies forms, CodeMirror supplies read-only evidence, and Recharts/TanStack Virtual support reports. GSAP supplies scoped motion; the lazy fort presentation uses React Three Fiber/drei with static fallbacks. The complete performance and token-conformance budgets remain to be measured.

Express serves client, REST `/api/v 1`, health and fictional demo applications from one origin. `server/kote/api.ts` owns custom password authentication and core resources; `resources.ts` owns reports, shares, badges and additional resources; `workspace-operations.ts` and `workspace-lifecycle.ts` own settings and scoped owner operations. Inputs use Zod and errors follow `{error:{code,message,fields?}}`. Async Express 4 handlers are bounded so rejected promises return safe errors rather than terminating the process.

Drizzle/MySQL persist tenant rows, hashed sessions, encrypted inputs, scan snapshots, request metadata and durable jobs. Queue claiming uses MySQL row locks and a database-global mutex, with a two-job global/one-workspace active limit. Scan/job creation and targeted recheck identity are atomic. `scan-runner.ts` fences cancelled/terminal jobs, records executed checked-rule metadata and reconciles latest actual fingerprints independently of fictional history. Resume-from-last-phase after a restart is not yet implemented.

`scanner/safe-scan.ts` owns DNS-pinned transport and shared budgets. `demo-engine.ts` owns response-derived crawling/checks, opt-in execution and masked results. `source-map.ts` resolves only supported exact in-scope mappings, discards sourcesContent and retains unresolved reasons rather than invented source positions. Request log URLs are sanitized; request bodies and authorization headers are not persisted. A shared budget now includes ownership HTTP verification, browser interception, bundles/maps and optional checks; managed-runtime validation is still in progress.

## Product definitions

An **App** is a workspace-registered origin, optional scope path, builder, client and tags. **Ownership verification** is a DNS TXT, home-page meta tag or well-known file proof, valid 30 days and checked again before work starts. A **Scan** is one queued profile run with phases, requests, discovered assets and findings. **Standard** covers crawling, bundles, secrets, headers, exposure, dependencies and unauthenticated access; **Supabase** and **Two-account** checks require explicit owner/admin consent and recent password step-up.

A **Rule** has an ID, category, severity, confidence, OWASP 2025 mapping, explanation, references and fix templates. A **Finding** has masked evidence, a location and a stable fingerprint, with Open, Fixed, Reopened, Accepted risk or False positive status. Fixed is confirmed only when a successful recheck actually reports the rule as checked and its fingerprint is absent. Risk is the highest open severity, or Clear when nothing above Info is open.

A **Fix** is a builder prompt, SQL/config snippet, real patch or explicitly simulated pull request. A **Monitor** schedules rescans and related drift/certificate checks. A **Badge** states dated observed status, not a security guarantee. A **Share** is read-only, scoped, expiring and revocable; password-protected shares have durable lockout. Certificate/header-drift/HMAC/advisory scheduling effects are not yet fully implemented or verified.

## Scanner code of conduct

Scan only verified exact origins and scope paths. Block private, loopback, link-local and metadata addresses, except the exact sanctioned demos. Do not follow out-of-scope redirects or use a secret found in code. Only GET, HEAD and OPTIONS are allowed, except the discovered owner-supplied test-account sign-in endpoint. Do not submit customer forms, write rows, inject payloads, fuzz, guess passwords, scan ports or generate load.

Enforce at most 2 request starts/second and 2 concurrent requests,200 crawl pages,600 requests,15 minutes and 50 MB per scan. Back off/stop for repeated 429/5 xx, respect robots unless the owner explicitly opts out, use a fresh browser context and expose purpose-labelled request metadata. Cancellation must fence further work. Store secret first/last-four plus hashes and bounded masked context; database observations retain counts/column names and count/hash-only cross-record evidence, not row values. Passwords/policy inputs remain encrypted and expire. Full safety replay, cancellation timing and restart-budget validation remain acceptance work.

## Rules, fingerprints and fixes

Implemented rule families use `KT-SEC`, `KT-SB`, `KT-AC`, `KT-EX`, `KT-HD` and `KT-DEP` IDs in the scanner and persisted catalogue. The exhaustive catalogue and per-rule positive/negative acceptance are not complete. Add a check by defining its exact safe inputs, classification, confidence, references, masked evidence and stable location/fingerprint, implementing its matcher and builder fix template, and adding both positive/negative fixtures plus a real demo integration case. A rule not actually checked cannot confirm Fixed.

Builder detection uses persisted fingerprints and named platforms, never provider logos. Extend the fingerprint catalogue and its read-only detection fixtures before changing matching precedence. Secret fixes must say to **rotate at the provider first**, then move server-side, remove from browser code and redeploy.

GitHub remains a **Simulated** adapter with a real `.patch` alternative. No real account or token is required. Connecting GitHub later requires an explicitly authorized integration, repository scope, credential storage and PR execution tests; toggling the current simulated adapter does not create a GitHub PR. Kote never runs suggested SQL in a customer's database.

## Audit and film commands

`pnpm audit:ui -- --quick` runs focused settled captures. The full matrix requires all seven viewports, both themes, every route/dialog/state,400 findings,600 requests,2000-character explanation,50000-character evidence, long/non-Latin content and slow 4 G. `pnpm audit:click -- --roles=all` defaults to read-only,47 routes and durable progress; it deliberately does not count unexecuted mutations as passes. Full mutation mode must use only isolated owned fixtures and has unresolved positive-flow coverage. `pnpm scan:demo` runs the managed scanner/export integration audit. `pnpm audit:lifecycle` uses disposable lifecycle fixtures. See the audit scripts/docs for their precise safety scope before executing.

The `film/` workspace contains script, storyboard, nine Manus narration files, measured ASR/timing and a guarded real-UI capture/GSAP/FFmpeg renderer. `pnpm film` is the pipeline entrypoint. Read `film/README.md`; do not create `film/AUDIT_READY` or enable the render flag until Sections 15/16 pass. Final render requires 1080 p/720 p MP 4, WebM, seven clips with 3-second contact mini-outros, poster, captions, chapters, transcript, all-frame badge checks, measured sync and whole-film audio/video QA. Existing preparation is not final media.

## Credits and provenance

**Design & developed by mydesignnexus — https://www.mydesignnexus.in/**

**WhatsApp Contact: +91 8861 241984**

The wording/contact and APP_NAME derive from `shared/credits.ts`. Source headers, bundles, visible page credits, public marketing contact, report footers and film watermarks have distinct requirements. The current credit guard proves source/bundle presence only, not full route/film-frame acceptance. See `NOTICE`, `docs/THIRD_PARTY.md`, `DESIGN.md` and `docs/SPECIFICATION.md` for provenance, tokens and the authoritative acceptance contract.

## Current implementation/evidence status — generation 11

Kote remains **unfinished and unpublished**, not production-ready. [`docs/GENERATION11_PREFLIGHT.md`](docs/GENERATION11_PREFLIGHT.md) is the current evidence index; earlier snapshots remain historical. The complete configured suite passed 112 tests/21 files, TypeScript/design/guarded credits passed, actual emitted `/app` JS is 208960 gzip bytes including bootstrap, and lazy Fort 198260 bytes. Valid local positive/fixed/reopened/manual-monitor worker slices exist, but the full two-account v2 result remains failed 16/1. A separate synthetic missing-input UI probe passed 6/6 and cleanup; Fort functional v4 passed 10/10. Stronger UI v7 remains 54/54 failed; all 13 deployed clauses, complete UI/features/restart/native jobs and final film are open.

**Source-audit correction:** `/app/settings/workspaces` is not unsupported: `Workspace.tsx` routes settings sections to `SettingsPage`, which explicitly aliases `workspaces` to `workspace-switch`, and `SettingsOperations` renders `WorkspaceSwitchSection`. `/app/settings/workspace-switch` is also supported. Previous inventory/coverage claims of unsupported navigation were erroneous. No product change is needed merely to create this route. Actual browser/control and switch-identity evidence remains separate and must be recorded, not inferred from an HTTP SPA fallback.
