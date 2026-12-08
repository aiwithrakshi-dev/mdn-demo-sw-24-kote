# MASTER PROMPT: Build "Kote", a production-ready security scanner for apps built with AI app builders

You are the full engineering, product, design, motion, video and QA team. Read this whole prompt before writing code. Then plan, build and test; **apply the mydesignnexus credit, watermark and WhatsApp contact everywhere (Section 14)**; **audit the UI screen by screen (Section 15) and every feature against the backend and database (Section 16)**; **produce the narrated product film in the exact format of Section 13 and place it right after the landing introduction**; fix, and repeat until every item in the Final Acceptance Checklist (Section 20) passes. This is production code: no placeholder screens, dead buttons, "coming soon", lorem ipsum, TODOs, hard-coded demo arrays in the UI or leftover mocks.

**Product:** Kote (ಕೋಟೆ, "fort"). Keep the name in one constant (`APP_NAME`).

**Pitch:** founders and agencies ship apps in a weekend with Lovable, Bolt, Replit and similar builders, and some leave a database readable by anyone, a secret key in the JavaScript, or an "admin" page that only hides a button. Kote lets an owner **prove they own an app**, then scans it from the outside, safely and read-only: leaked keys, Supabase access rules, missing login checks, guessable record IDs, exposed files, weak headers and vulnerable libraries. Every finding comes with a plain-language explanation and a **one-click fix prompt** for the builder the app was made with, then Kote keeps watching with scheduled rescans and an honest status badge.

**Credits and contact:** Design & developed by mydesignnexus (https://www.mydesignnexus.in/); contact on WhatsApp +91 8861 241984. Section 14 says exactly where these must appear.

---

## 0. How to work

1. Read Sections 1 to 21 fully. Do Section 2 (skills), Section 6 (design system) and Section 14 (credits) before any feature code.
2. Write `docs/PLAN.md` mapping each phase in Section 18 to tasks; tick them off as you go.
3. Build in the Section 18 order. After each phase, run the app, click through it, run the design conformance check (Section 6.9), the credits check (Section 14) and the quick UI audit (Section 15), fix what is broken, then continue.
4. When feature-complete, run the full UI audit (Section 15) and the feature execution audit (Section 16) until both are clean, then produce the product film (Section 13) on the final interface, pass its sync check, embed it after the introduction, and deliver Section 21.
5. When something is ambiguous, choose what a careful, ethical application-security engineer would (scan only what the owner has proved is theirs, read only, keep no sensitive data, never overstate safety), log it in `docs/DECISIONS.md`, and keep going.

---

## 1. Non-negotiable constraints

These win over anything else in this prompt.

1. **Frontend:** React 18+ with TypeScript and Vite, Tailwind CSS driven only by the Section 6 tokens, shadcn/ui (Radix) restyled to the tokens, React Router, TanStack Query and Table (virtualised), React Hook Form with Zod, Recharts, CodeMirror 6 (read-only code and SQL views), lucide-react, **GSAP 3 with `@gsap/react`** (ScrollTrigger, Flip, SplitText, DrawSVG; all free in the standard `gsap` package) for motion and the product film, **React Three Fiber with drei** for 3D, and Lenis on the landing page only.
2. **Backend:** Node.js 20+, Express with TypeScript, REST under `/api/v1`, Zod on every input, pino, node-cron, a database-backed job queue (row locking, retries, concurrency) for scans and rescans, **headless Chromium (Playwright)** for crawling, report PDFs and the film, `acorn` and `source-map` for JavaScript bundle analysis, Node's `dns` and `tls` for verification and certificate checks, Node's `crypto` (AES-256-GCM, hashing), and `ffmpeg-static` for the film.
3. **Database: use the database that Manus provisions and manages for this web app (Manus's built-in database).** Kote itself must not use Supabase (Supabase appears only as something Kote **checks** in customers' apps), Firebase, MongoDB Atlas, PlanetScale, Neon, Redis or any other external database or queue. Never ask the user to create a database account, paste a connection string or connect anything. Use Drizzle ORM with the dialect matching the SQL engine Manus provides, with real migrations and a real seed script. Store files in Manus's built-in file storage.
4. **Works with dummy data from the first minute:** a seeded agency workspace (Section 8) plus **two deliberately insecure demo apps built into the repository** that real scans run against, so every screen is meaningful and every button does something real.
5. **Working login:** email-and-password authentication built into this app (Section 10) with seeded demo accounts.
6. **No payments:** no Stripe, Razorpay, payment gateway or checkout. Plans are quotas set by the platform admin (apps, scans a month, monitors), labelled "Demo plan, no billing".
7. **No API keys required:** ownership checks (DNS, meta tag, file), crawling, bundle analysis, secret detection, header, file-exposure and Supabase checks, and dependency checks all work without keys. The GitHub pull-request integration is a **simulated adapter** (badged "Simulated") beside a real alternative: downloading the fix as a `.patch` file. If Manus's built-in LLM is available it may smooth the wording of explanations and fix prompts, never change a command, a finding or a severity.
8. **Safe and ethical by design (Section 9.2):** no scan without verified ownership; read-only requests only; no attack payloads, brute force, fuzzing or load; polite rate limits; secrets and data found are never stored in full; Kote never claims an app is "secure", only what it checked and found.
9. **Production quality:** strict TypeScript, no console errors, responsive from 360 px to 1920 px, keyboard accessible, WCAG 2.2 AA, light and dark themes, loading, empty and error states everywhere, 60 fps motion, good Core Web Vitals, and a clean Section 15 audit.
10. **Multi-tenant, one repository:** every customer is a workspace, every row carries `workspace_id`, every query is scoped on the server. npm workspaces `client/`, `server/`, `film/` (Section 13), `shared/` (schemas, rules, severity model, platform fingerprints), `scanner/` (the scan engine and its checks) and `examples/` (the demo apps); Express serves client, API and demo apps from one origin.
11. **Product film:** a narrated 100 to 130 second product video in the exact layout, pacing and audio standard of Section 13, voiced by Manus, with picture and sound checked against each other, stored in the app and embedded on the landing page directly after the introduction.
12. **mydesignnexus credit, watermark and contact:** "Design & developed by mydesignnexus — https://www.mydesignnexus.in/" in all code and on every page, the "mydesignnexus" watermark badge on every frame of every video, and "WhatsApp Contact: +91 8861 241984" on the landing page, public pages and videos (Section 14).

---
## 2. Install and use the design skills (first)

Use the open-source skill library **https://github.com/aiwithrakshi-dev/claude-design-skills**. Each skill is a folder with a `SKILL.md`, at `plugins/<plugin>/skills/<skill>/SKILL.md`.

### 2.1 Install into the Manus Skills library

1. On the Skills page, click **+ Add → Import from GitHub** and paste each skill folder URL: `https://github.com/aiwithrakshi-dev/claude-design-skills/tree/main/plugins/<plugin>/skills/<skill>`
2. If a folder URL is not accepted, clone the repository, zip each skill folder on its own (with `SKILL.md` at the top of the zip), and add it with **+ Add → Upload a Skill**.
3. Review each `SKILL.md` and any scripts before use; never run a script you have not read.
4. Also clone the repo into your sandbox and read each listed `SKILL.md` in full before the phase that uses it.

### 2.2 Skills to install, by phase (paths relative to `plugins/`)

**Design foundations:** `website-dev-ux-product/skills/ux-design-from-scratch`, `ux-color`, `ux-typography`, `ux-layout-spacing-grids`, `ux-iconography` (all in `website-dev-ux-product/skills/`), `website-dev-design-taste/skills/design-taste-frontend`, `website-dev-mengto-collection/skills/no-ai-design-slop` (a quality gate on every screen), `website-dev-mengto-collection/skills/beautiful-shadows`.

**Motion and 3D:** from `website-dev-gsap/skills/`: `gsap-core`, `gsap-react`, `gsap-timeline`, `gsap-scrolltrigger`, `gsap-plugins`, `gsap-utils`, `gsap-performance`; from `website-dev-mengto-collection/skills/`: `animation-systems`, `cinematic-gsap-lenis-motion-system`, `gsap-scrolltrigger-storytelling`, `masked-reveal`, `3d-feature-objects`, `build-threejs-scroll-worlds`, `optimize-web-animations`; from `website-dev-emil-motion/skills/`: `emil-design-eng`, `animation-performance`, `choreograph`, `remove-animations`.

**Screens and components** (in `website-dev-ux-product/skills/`): `ux-login-signup`, `ux-onboarding`, `ux-dashboard`, `ux-tables`, `ux-cards`, `ux-inputs-and-forms`, `ux-selection-controls`, `ux-buttons`, `ux-navigation`, `ux-menus`, `ux-search`, `ux-modals-and-dialogs`, `ux-tooltips`, `ux-empty-states`, `ux-loaders-and-progress`, `ux-error-recovery`, `ux-notifications-and-toasts`, `ux-activity-feed`, `ux-settings`, `ux-microcopy`, `ux-contact-support`, `ux-landing-page`; plus `website-dev-mengto-collection/skills/product-proof-saas`.

**Audit and verification (used in Sections 15 and 16):** `ux-heuristics-audit`, `ux-accessibility-audit`, `ux-aesthetics-audit`, `ux-mobile-responsiveness-audit`, `ux-microcopy-audit`, `ux-information-architecture-audit`, `ux-dark-patterns-audit`, `ux-design-review` (in `website-dev-ux-product/skills/`); `website-dev-interface-guidelines/skills/web-interface-guidelines`; `improve-ui`, `baseline-ui`, `fixing-accessibility`, `fixing-metadata`, `fixing-motion-performance` (in `website-dev-ui-polish/skills/`); `website-dev-emil-motion/skills/break-ui`; and from `website-dev-mengto-collection/skills/`: `audit-ai-design-slop`, `stitched-full-page-capture` (reliable full-page screenshots), `workflow-score-to-target` (score every screen out of 10 and raise it), `audit-verify-explain-grade-5` (prove every claim with evidence) and `iterate-until-verified` (the final loop).

Skip `ux-checkout-payment`. Record in `docs/SKILLS_USED.md` each skill, how it was installed, and which screens or systems it shaped.

---

## 3. The product

**Problem:** a Mysuru agency ships a client's booking app in four days with an AI builder; nobody notices that anyone with the public key in the page can read the bookings table, or that the "admin" screen only hides its button.

### 3.1 Key definitions (use these exact meanings everywhere)

- **App:** a web app registered in a workspace: name, origin (for example `https://chai-corner.lovable.app`), builder platform (detected or chosen: Lovable, Bolt, Replit, v0, Base44, other), optional repository link, client and tags.
- **Ownership verification:** proof that the workspace controls the app's origin, by a DNS TXT record, a `<meta>` tag on the home page, or a file at `/.well-known/kote-verify.txt`, each carrying the app's token. Checked again before every scan; valid 30 days.
- **Scan:** one run of the scan engine with a profile, phases, every request it sent, the assets it found and its findings.
- **Scan profile:** **Standard** (always: crawl, bundles, secrets, headers, exposed files, dependencies, unauthenticated access); **Supabase check** (opt-in: read-only checks with the public key the app already ships, plus an optional policy export the owner pastes); **Two-account check** (opt-in: owner-supplied test accounts to look for one user reading another's records).
- **Rule:** one check with an ID (for example `KT-SB-001`), category, default severity, confidence, the OWASP Top 10:2025 category it maps to, an explanation, references and fix templates.
- **Finding:** one rule match at a location (page, file and line, endpoint, table or header) with redacted evidence, a fingerprint that tracks it across scans, and a status: **Open**, **Fixed** (confirmed by a recheck), **Reopened**, **Accepted risk** (reason and expiry), **False positive** (reason).
- **Severity:** **Critical** (anyone can read or change private data, or a full-access key is public), **High**, **Medium**, **Low**, **Info**. An app's **risk level** is its highest open severity, or **Clear** when nothing above Info is open.
- **Fix:** a builder-specific fix prompt, a SQL snippet, a configuration snippet or a patch for one finding, with its history.
- **Monitor:** scheduled rescans (daily or weekly) plus certificate and header-drift checks, with alerts.
- **Badge:** an embeddable status image and public page that state the last scan date and whether high-risk issues are open; never the word "secure".

### 3.2 Roles and permissions (enforce on the server for every endpoint)

| Permission | Platform admin | Owner | Admin | Member | Client viewer |
|---|---|---|---|---|---|
| Admin console, rules, platform fingerprints, vulnerability data, watermark | Yes | No | No | No | No |
| Workspace, team, clients, settings | No | Yes | Yes | No | No |
| Add apps and verify ownership | No | Yes | Yes | Yes | No |
| Run scans (Supabase and two-account checks need Owner or Admin consent) | No | Yes | Yes | Standard only | No |
| Change finding status, accept risk | No | Yes | Yes | Mark fixed, false positive | No |
| Fix prompts, patches, simulated pull requests | No | Yes | Yes | Yes | View prompts |
| Monitors, alerts, badges, share links | No | Yes | Yes | View | No |
| Reports | No | All | All | All | Their client's apps only |
| Reset demo data, delete workspace | No | Yes | No | No | No |

Hide controls a role cannot use, or disable them with a tooltip saying why.

---

## 4. Routes

**Public:** `/` landing (Section 12.1) with the product film right after the introduction (Section 13), `/rules` (public rule catalogue), `/scanner` (who the scanner is, its user agent, limits and how to report a concern), `/badge/:slug.svg` and `/checked/:slug` (badge and its public page), `/r/:token` (read-only shared report), `/login`, `/signup`, `/forgot-password`, `/reset-password/:token`, `/invite/:token`, `/guides` (feature clips), `/privacy`, `/terms`, `/humans.txt`, 404; demo apps at `/demo-apps/chai-corner/` and `/demo-apps/tutorly/`.

**App:** `/app` (all apps by risk level), `/app/apps/new`, `/app/apps/:id` (overview, trend, badge), `/app/apps/:id/verify`, `/app/apps/:id/scan` (profile and consent), `/app/scans/:id` (live progress, then the report), `/app/scans/:id/requests` ("What we sent"), `/app/findings/:id` (detail and fixes), `/app/apps/:id/compare` (two scans), `/app/fixes`, `/app/monitors`, `/app/alerts`, `/app/clients` (clients, viewers, share links), `/app/activity`, `/app/design-system`, `/app/about`, and settings (workspace, team, notifications, integrations, data, account).

**Platform admin:** `/admin`, `/admin/rules` (enable, severity, wording), `/admin/platforms` (fingerprints), `/admin/vuln-data` (library advisories, refresh), `/admin/abuse` (verification failures, blocked origins, reports), `/admin/demo-apps` (apply or reset each demo issue), `/admin/workspaces`, `/admin/watermark`, `/admin/system` (queue, scan durations, job runs, simulated outbox).

**App shell:** collapsible sidebar (bottom bar on phones): Apps, Findings, Fixes, Monitors, Clients, Settings; top bar with workspace switcher, "New scan", command menu (Ctrl or Cmd + K), notifications, user menu and a dismissible demo banner; the Section 14 credit at the foot of the sidebar.

---

## 5. Core flows that must work end to end

1. **Demo sign-in** with "Try a demo account" chips, landing on the apps list.
2. **Add and verify an app:** paste its URL, see the detected builder, follow the DNS, meta-tag or file steps, "Check now".
3. **Scan:** choose the profile, tick the consent statements for opt-in checks, watch phases and findings arrive live, open the report.
4. **Read and fix:** each finding in plain words with redacted evidence and location; copy the builder prompt, SQL, configuration or `.patch`; mark it fixed and see the recheck confirm or reopen it.
5. **Supabase check:** tables readable with the app's public key (counts only) and unsafe rules from the pasted policy export.
6. **Two-account check:** proof that one test account can or cannot read another's records.
7. **Compare and monitor:** new, fixed and reopened findings; weekly rescans; alerts; the badge changes state.
8. **Agency sharing:** a client viewer and a read-only share link that show only that client's apps.
9. **Invite, password reset and reset demo data** work end to end in demo mode (Section 10, item 3).
---

## 6. Design system (follow it exactly)

The source of truth for every pixel and motion. Write it into `DESIGN.md` before feature code, implement it as tokens (Section 6.9), and build every screen only from these tokens and components. If a skill suggests a change, log it in `docs/DECISIONS.md` and update `DESIGN.md` first.

### 6.1 Theme: "Limestone fort"

Calm and solid, like an old fort's walls in late light: limestone surfaces, deep ink, one sea-teal for action, and a severity scale that is clear but never alarmist: a trusted mechanic, not a siren. Light is the default; dark is a full theme. No surface gradients, glass, neon, purple, hacker green-on-black, padlock clip art, emoji icons or stock photos.

### 6.2 Colour tokens

| Token | Light (default) | Dark | Use |
|---|---|---|---|
| `--bg` | `#F6F5F1` | `#101214` | App background |
| `--surface` | `#FFFFFF` | `#181B1E` | Cards, report sheet |
| `--surface-2` | `#EEECE6` | `#202428` | Hover, inputs at rest, stripes |
| `--line` | `#DDDAD2` | `#2D3237` | Hairlines |
| `--ink` | `#15171A` | `#ECECE8` | Text |
| `--ink-2` | `#5E6166` | `#A4A6A2` | Secondary text |
| `--primary` | `#0B6E79` | `#4FC3CF` | Primary buttons, links, focus ring |
| `--on-primary` | `#FFFFFF` | `#032226` | Text on primary |
| `--critical` | `#9F1239` | `#FB7185` | Critical |
| `--high` | `#C2410C` | `#FB923C` | High |
| `--medium` | `#A16207` | `#FACC15` | Medium |
| `--low` | `#2F5E9E` | `#86AEEA` | Low |
| `--info` | `#5E6166` | `#A4A6A2` | Info |
| `--ok` | `#1E7A4C` | `#4FD18F` | Fixed, Clear, verified |

Rules: text meets WCAG 2.2 AA and graphics 3:1 in both themes; every severity and status shows its word and a shape (filled diamond for Critical, triangle for High, circle for Medium, square for Low, ring for Info) as well as colour; red is used only for Critical and destructive actions.

### 6.3 Typography

**Geist** (400 to 800) for the interface and display; **Geist Mono** (400, 500) for code, evidence, URLs, file paths, rule IDs and tokens; **Noto Sans Kannada** and **Noto Sans Devanagari** (400, 600) for content in those scripts. Only these weights, `font-display: swap`.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `display` | 64 / 68 (clamp 40 to 64) | 800 | Landing hero only |
| `h1` | 28 / 34 | 700 | Page titles |
| `h2` | 20 / 28 | 600 | Section titles |
| `h3` | 16 / 24 | 600 | Card titles |
| `body` | 15 / 24 | 400 | Default text |
| `body-sm` | 13 / 20 | 400 | Tables, meta |
| `code` | 13 / 20 | 400 | Code, evidence |
| `label` | 12 / 16 | 600 | Labels, pills (sentence case) |
| `figure-xl` | 40 / 44 | 700, tabular | Counts and KPIs |

Formats: "3 critical · 5 high", "scanned 4 Dec 2026, 14:02 IST", secrets as first and last four (`sk_l…9fQa`), rule IDs in mono; sentence case; plain words first, technical detail second.

### 6.4 Space, layout, shape and depth

- Spacing tokens 4, 8, 12, 16, 20, 24, 32, 40, 56, 80. Page padding 24 (16 on phones); 24 between page header and content; 32 between sections; 16 inside cards; 8 between an icon and its label.
- 12-column grid, 24 px gutters (16 on phones), max width 1440 px; the report uses a findings list plus detail split on desktop and full-screen detail on phones; explanations keep a 68-character measure; PDFs use A4 with 20 mm margins.
- Control heights 32, 40 and 48; touch targets at least 44 × 44 on phones. Radius 6 (inputs, pills, code), 10 (buttons, cards), 16 (dialogs, browser frames). Shadows from `beautiful-shadows`: `shadow-1` (popovers), `shadow-2` (dialogs, browser frames).
- **Rampart motif:** the logo is a fort tower with three crenellations and a keyhole doorway; section dividers on the landing page and report PDFs are a thin crenellated line; no other decorative shapes.

### 6.5 Components and states

Build once in `client/src/components/ui/`: the standard set (Button, form controls, Tabs, Dialog, Sheet, Popover, Tooltip, Toast, CommandMenu, Skeleton, EmptyState, ErrorState, StatusPill, KPI, ChartCard, DataTable, PageHeader, CodeBlock) plus **RiskLevel**, **SeverityPill** (shape, word, colour), **SeverityBar** (counts), **AppCard**, **PlatformBadge**, **VerifyWizard** (three methods with copy buttons and a live check), **ConsentChecklist**, **ScanProgress** (phases, counters, live findings), **RequestLog**, **FindingRow**, **FindingDetail** (plain explanation, evidence, location, how checked, references), **RedactedSecret**, **EvidenceSnippet** (file, line and highlighted span from the source map when available), **FixTabs** (builder prompt, SQL, config, patch), **CopyPrompt**, **ScanDiff**, **MonitorCard**, **BadgePreview** (embed code), **ShareLinkCard**, **SimulatedBanner**, **BrowserFrame** (film), **Credit** and **WhatsAppButton** (Section 14). Every interactive component has hover, active, focus-visible (2 px `--primary` ring, 2 px offset), disabled and loading states.

### 6.6 Motion system (GSAP)

Motion is steady and reassuring. Tokens in `client/src/motion/tokens.ts` (the film uses `film/tokens.ts`): durations `xs` 0.1 s, `sm` 0.18 s, `md` 0.3 s, `lg` 0.5 s, `hero` 0.9 to 1.2 s (landing only); eases `power3.out` (enter) and `power2.in` (exit); stagger 0.03 s (max 20 items); entrance offsets 8 to 12 px.

**Primitives** in `client/src/motion/` (scoped `useGSAP`): `<Reveal>`, `<Stagger>`, `usePageTransition`, `useFlipList`, `<DrawLine>`, `useCountTo`.

**Signature moments:** (1) **The sweep:** during a scan a soft teal line sweeps the phase list and each finding drops into its severity lane as it is found. (2) **Brick in place:** when a recheck confirms a fix, the finding row settles into the "Fixed" group and a small brick fills a gap in the rampart line above the counts. (3) **Copy the fix:** the fix prompt highlights briefly and the button confirms "Copied for Lovable". (4) **Risk level change:** the RiskLevel pill morphs to its new state with its count.

**Rules:** animate only `transform`, `opacity` and SVG strokes; nothing in the app over 0.5 s; never shake, flash or pulse red; final values always in the DOM immediately for screen readers; `gsap.matchMedia()` makes everything instant under reduced motion; kill ScrollTriggers on route change.

### 6.7 3D system (React Three Fiber)

Only on the landing page, the sign-in and sign-up side panel, and the onboarding finish screen; never in working screens.

- **"The fort wall":** a low-poly ring of limestone wall segments around a softly glowing app block; a few gaps glow warm amber (findings); scrolling closes the gaps brick by brick until the wall is whole. A slow pointer-tilted drift (up to 6°) on sign-in; one closing settle at onboarding finish.
- **Build and fallbacks:** bevelled geometry, instanced bricks, one warm key light, a contact shadow, token colours; lazy (under 200 KB gzip); `<Canvas dpr={[1, 1.5]} frameloop="demand">`, paused off screen; a WebP poster without WebGL, under reduced motion or Save-Data, or with 4 GB of memory or less. LCP never waits for 3D.

### 6.8 Icons and imagery

lucide-react at 1.5 px stroke, 16 or 20 px. Builders, hosts and providers are named in plain text, never with their logos. Demo businesses, people and data are fictional.

### 6.9 Enforcement and the living style guide

1. **Single source:** `client/src/styles/tokens.css` holds every variable for both themes; `tailwind.config.ts` **replaces** (not extends) the colour, font size, radius, shadow and spacing scales; CodeMirror, Recharts, report PDFs and badges read the same tokens; the film reads them through `film/tokens.ts`.
2. **Lint:** `npm run lint:design` fails on colour literals and pixel font sizes outside the token files, on Tailwind arbitrary values, and on `gsap` calls that skip the motion tokens.
3. **Living style guide** at `/app/design-system`: tokens with contrast ratios, every component in every state (each severity, finding status and verification state), motion with replay, the 3D scene, the film layouts and the Credit component.
4. **Visual regression:** Playwright screenshots of the style guide, twelve key screens, a report PDF and one frame of each film layout in both themes, locked after the Section 15 audit.
5. **Design conformance check** after every phase, logged in `docs/DESIGN_CONFORMANCE.md`.

---

## 7. Data model (Manus database through Drizzle ORM)

Tables in `server/src/db/schema/`, migrations with drizzle-kit applied on boot. Every tenant table has `id`, indexed `workspace_id`, `created_at`, `updated_at`; scans, their requests and the audit log are append-only.

**Identity:** `users` (email unique, password_hash, platform_role, theme, failed_logins, locked_until), `sessions` (token_hash, expires_at), `workspaces` (plan, agency flag, watermark_on), `memberships` (role, client_id for client viewers), `invites` and `password_resets` (token_hash, expires_at, used_at), `clients` (name, contact).

**Apps:** `apps` (client_id, name, origin, scope_path, platform, platform_confidence, repo_url, tags, risk_level, last_scan_id), `ownership_verifications` (app_id, method (dns, meta, file), token, status, last_checked_at, expires_at, evidence), `test_accounts` (app_id, label, username, password ciphertext, iv, auth_tag, delete_after), `policy_exports` (app_id, parsed JSON, uploaded_by, delete_after).

**Scans:** `scans` (app_id, profile, consents JSON, status, phase, started_at, finished_at, pages, requests, bytes, error), `scan_requests` (scan_id, method, url, purpose, status_code, bytes, ms), `assets` (scan_id, kind (page, script, source_map, api_endpoint, supabase_project, library), url, hash, meta JSON), `rules` (id, category, severity, confidence, owasp, title, explanation_md, references, fix templates per builder, enabled), `findings` (app_id, scan_id, rule_id, severity, confidence, fingerprint, location JSON, evidence_redacted JSON, status, status_reason, accepted_until, first_seen_scan_id, last_seen_scan_id, fixed_scan_id), `fixes` (finding_id, kind (prompt, sql, config, patch, pull_request), builder, content, created_by, simulated, result).

**Watching and sharing:** `monitors` (app_id, cadence, next_run_at, checks JSON, alert_channels), `alerts` (app_id, kind, payload, read_at), `badges` (app_id, slug, state, last_rendered_at), `share_links` (token_hash, scope, expires_at, revoked_at), `vuln_data` (library, ranges, advisory_id, severity, source, fetched_at), `platform_fingerprints` (platform, host_suffixes, bundle_markers).

**System:** `integrations` (kind (github), status, simulated), `outbox`, `notifications`, `audit_log`, `jobs`, `job_runs`, `abuse_reports`, `videos` (kind, chapter, file paths, captions, chapters, poster, duration_s, app_version, sync_passed).

**Invariants (unit-tested):** no scan starts unless the app's ownership verification passes at that moment; every request a scan sends is logged and uses only `GET`, `HEAD` or `OPTIONS`, except the sign-in of owner-supplied test accounts; no secret, token, password or database row is stored in full (secrets keep first and last four plus a hash; tables keep counts and column names only); test-account passwords and policy exports are encrypted or deleted on schedule; a finding's fingerprint is stable across scans; client viewers reach only their client's apps; cross-workspace access is impossible.

---

## 8. Seed data

`npm run seed` is idempotent (demo workspaces only), deterministic (`faker.seed(22)`) and dates everything relative to today; Settings → Data → "Reset demo data" re-runs it for one workspace. All apps, businesses, people, keys and data are fictional; seeded "secrets" are obviously fake values that match key formats.

**The two built-in demo apps** (in `examples/demo-apps/`, served at `/demo-apps/...`, each with its own small fake Supabase-compatible REST and auth API under its path):
- **Chai Corner Orders:** a React ordering app with a legacy `service_role`-style JWT and a fake OpenAI-style key in its bundle, public source maps, an `orders` table readable with the public key (names and phone numbers), a policy that trusts `user_metadata`, an `/api/admin/export` endpoint with no login check, sequential order IDs readable across accounts, a missing Content-Security-Policy and an outdated library with a known advisory.
- Each Chai Corner issue has a switch in Admin → Demo apps that applies its fix, so a recheck can confirm it (and "Reset demo apps" restores every issue).
- **Tutorly:** a tutoring booking app that is mostly well built: correct row rules, headers set, one Medium (exposed source maps) and two Low findings, to show what "nearly clear" looks like.

**Workspace: Pixelkatte Studio (demo), Mysuru,** an agency with clients Chai Corner, Tutorly, Vastra Rentals and Hubli Hardware: eight apps across Lovable, Bolt, Replit and v0 (two on the demo apps), 90 days of scans with findings in every category, severity and status, every kind of fix, two simulated pull requests, monitors, alerts, badges in each state and a share link. **Solo Maker (demo)** has one app, to prove isolation.

**Demo accounts (password `Demo@12345` for all):**

| Email | Role | Workspace |
|---|---|---|
| `owner@pixelkatte.demo` | Owner | Pixelkatte Studio |
| `admin@pixelkatte.demo` | Admin | Pixelkatte Studio |
| `member@pixelkatte.demo` | Member | Pixelkatte Studio |
| `client@chaicorner.demo` | Client viewer | Pixelkatte Studio (Chai Corner only) |
| `owner@solo.demo` | Owner | Solo Maker |
| `admin@kote.demo` | Platform admin | All (admin console) |

Chai Corner seeds two test accounts for the two-account check (`asha@chai.demo` and `ravi@chai.demo`, password `Test@12345`). With `DEMO_MODE=true` the sign-in page shows "Try a demo account" chips.

---

## 9. Ownership, the scanner's code of conduct, the scan engine, rules and fixes

### 9.1 Ownership verification

- Each app gets a random token, placed as a DNS TXT record `kote-verify=<token>` on `_kote.<host>`, a `<meta name="kote-verify">` tag on the home page, or `/.well-known/kote-verify.txt`; steps are tailored to the detected builder or host (the meta tag where a hosted subdomain allows no DNS records).
- It is checked again before every scan and monitor run (failure stops the scan: "Ownership could not be confirmed"). Scope is the exact origin and optional base path; redirects elsewhere are not followed. Failed attempts are rate-limited, the admin can block origins, and `/scanner` lets any site owner report a concern into `abuse_reports`.

### 9.2 The scanner's code of conduct (enforced in code, tested, and shown on `/scanner`)

1. **Only verified apps.** A scope check runs before every request: the verified origin and path, plus, only for an opt-in Supabase check, the one Supabase project host found in that app's own code.
2. **Read-only.** Only `GET`, `HEAD` and `OPTIONS`, except signing in with owner-supplied test accounts. No forms are submitted, nothing is created, changed or deleted.
3. **No attacks.** No injection strings, fuzzing, password guessing, scanning of ports or other hosts, or load. A found secret is **never used** to call anything.
4. **Polite.** At most 2 requests a second and 2 at a time; caps of 200 pages, 600 requests, 15 minutes and 50 MB per scan; back off and stop on repeated `429` or `5xx`; respect `robots.txt` unless the owner turns that off for their own app; identify as `KoteScanner/1.0 (+https://<app>/scanner)`.
5. **Keep nothing sensitive.** Secrets keep their first and last four characters and a hash; database checks keep counts and column names, never row values; response bodies are discarded after analysis.
6. **Transparent.** Every request is logged with its purpose and shown in "What we sent"; the owner can cancel at any time.
7. **Server-side request safety:** URLs are resolved and blocked if they point to private, loopback, link-local or cloud-metadata addresses; the crawler uses a fresh browser context per scan with downloads off, dialogs dismissed and navigation limited to scope. The built-in demo apps are the only allowlisted same-origin targets.

### 9.3 Scan phases (a database job; progress streamed to the client over Server-Sent Events)

**Verify → Discover** (Playwright crawl: pages, routes, scripts, network calls, cookies, headers) **→ Bundles** (download scripts and source maps; parse with `acorn`; map positions back to source files) **→ Secrets → Headers and transport → Exposed files → Access → Supabase** (opt-in) **→ Two-account** (opt-in) **→ Dependencies → Report** (deduplicate by fingerprint, compare with the last scan, mark reopened findings, update the risk level, badge and alerts). Typical duration on a small app: under 3 minutes.

### 9.4 Rule catalogue (in `shared/rules/`, editable in Admin → Rules)

| Category | Examples of rules (default severity) | OWASP Top 10:2025 |
|---|---|---|
| Secrets (`KT-SEC`) | Supabase secret key (`sb_secret_…`) or a legacy JWT whose `role` claim is `service_role` in browser code (Critical); private keys or a reachable `.env` file (Critical); live payment-provider secret keys (Critical); AI, email, cloud and source-control secret keys by known prefix (High); high-entropy strings next to names like `secret` or `token` (Medium, lower confidence) | A07 Authentication Failures |
| Supabase (`KT-SB`) | A table readable with the public key that holds personal-looking columns (Critical) or other data (High, unless marked "public by design"); from the policy export: RLS disabled on an exposed table, write policies open to `anon`, policies that trust `user_metadata`, security-definer views, `auth.users` exposed, policies present while RLS is off (High to Critical) | A01 Broken Access Control |
| Access control (`KT-AC`) | An endpoint returning personal data without signing in (High, Critical for bulk data); an admin feature guarded only in the browser (High); one test account reading another's record (Critical); sequential IDs in URLs (Info) | A01 |
| Exposure (`KT-EX`) | Reachable `.git`, backups or database files (High); public source maps (Medium); directory listings (Medium); stack traces and debug output (Low) | A02 Security Misconfiguration, A10 Mishandling of Exceptional Conditions |
| Headers and transport (`KT-HD`) | CORS reflecting any origin with credentials (High); plain HTTP, no HSTS, a missing Content-Security-Policy, or session cookies without `Secure`, `HttpOnly` or `SameSite` (Medium); framing allowed, missing `nosniff`, `Referrer-Policy` or `Permissions-Policy` (Low); certificate expiring within 14 days (Medium) | A02, A04 Cryptographic Failures |
| Dependencies (`KT-DEP`) | A bundled library version with a published advisory (severity from the advisory) | A03 Software Supply Chain Failures |

Each rule stores a plain explanation ("Anyone who opens your site can read every order, including phone numbers"), how it was checked, references, confidence and fix templates. Publishable (`sb_publishable_…`) and legacy `anon` keys are expected in browser code: Info only.

### 9.5 Secret detection

Scan scripts, inline scripts, source maps, pages and exposed config files against `shared/rules/secret-patterns.ts` (maintained in Admin); decode JWTs (never verify them) to read their role claim; generic matches need high entropy plus a nearby keyword. Evidence keeps file, line, column, the redacted value (`sk_l…9fQa`), a SHA-256 hash and the masked surrounding code. The fix always says: **rotate the key at the provider first**, then move it to a server-side function or environment variable, then remove it from the code and redeploy.

### 9.6 Supabase checks (opt-in, Owner or Admin consent)

- Find the project URL (`https://<ref>.supabase.co` or a custom domain used by the client library) and the public key in the app's own code; classify each key found.
- **Table discovery from the app's code** (`from('orders')`, `/rest/v1/orders`), because the Data API's OpenAPI root no longer answers to the public key on newer projects. For each table, send one read-only request with the public key asking only for a row count (`Prefer: count=exact`, range `0-0`), and one request for a single row from which only the **column names** are kept and the values discarded in memory. A count above zero is a finding; personal-looking column names (email, phone, address, Aadhaar, PAN, date of birth, and similar) raise it to Critical.
- **Policy export:** the owner runs a provided read-only SQL query in their Supabase SQL editor (tables and RLS flags, policies with command, roles, `using` and `with check`, views and `security_invoker`, security-definer functions in exposed schemas, grants to `anon` and `authenticated`) and pastes the JSON. Kote evaluates it with lints modelled on Supabase's open-source splinter linter, links Supabase's advisor documentation, suggests running Supabase's own Security Advisor, and deletes the encrypted export after 7 days.
- Write access is **never tested by writing**; it is judged only from the policy export.

### 9.7 Access checks

Collect API endpoints from the bundle and from network calls made during the crawl; call only those already seen used with `GET`, without a session; classify responses (personal-looking fields, list sizes, admin-sounding routes). Flag routes that the bundle protects only in the browser when their data endpoint answers without a session. Sequential IDs alone are Info; proof of one user reading another's data comes only from the two-account check.

### 9.8 Two-account check (opt-in)

The owner adds two test accounts (stored encrypted; deleted after the scan unless the owner keeps them for monitors). Kote signs in as account B in the app's own sign-in page, records the `GET` requests B makes for B's own records, then signs in as A and replays only those `GET` requests with A's session. If A receives B's record (matched on B's IDs), it is Critical. Nothing is written as either user.

### 9.9 Fixes

- **Builder prompts:** per rule, for Lovable, Bolt, Replit, v0, Base44, Cursor or Claude Code and a generic version, filled with the exact table, column, file, route or header ("Enable row level security on the `orders` table and add a policy so signed-in users can only read orders where `user_id` is their own ID…"), plus how to check it worked.
- **SQL:** enable RLS and add owner-only policies using `(select auth.uid()) = user_id`, rewrite `user_metadata` checks to `app_metadata`, set views to `security_invoker = on`. Shown for review, never run by Kote.
- **Configuration:** security headers for Netlify and Cloudflare Pages (`_headers`), Vercel (`vercel.json`) and Express (`helmet`), CORS settings and cookie flags.
- **Patch and pull request:** a `.patch` file that adds or changes those configuration files (real, no key); a GitHub pull request through a **simulated** adapter that shows the branch, diff and status, badged "Simulated".
- **Mark fixed** queues a targeted recheck of that rule only; the result confirms Fixed or reopens it.

### 9.10 Reports, comparison, monitors, badge and alerts

- **Report:** risk level, counts, every finding, "What we checked" and "What automated checks can't tell you" (business logic, flows we could not reach), as a page, A4 PDF, CSV, JSON and SARIF 2.1.0; share links are read-only, expiring and revocable. **Compare** shows new, fixed, reopened and unchanged findings between two scans.
- **Monitors:** daily or weekly rescans with the app's last profile (opt-in checks only if consent is still on), plus certificate expiry and header drift; alerts for a new Critical or High, a reopened finding, failed verification and an expiring certificate, in the app, by simulated email and by HMAC-signed webhook.
- **Badge:** `/badge/:slug.svg` and `/checked/:slug` show "Checked by Kote · no high-risk issues open · scanned 4 Dec 2026" (green), "Issues open" (amber) or "Not scanned in 30 days" (grey), with the list of what is checked and a note that automated checks cannot prove an app is safe.

### 9.11 Jobs (database queue and node-cron, logged in `job_runs`; idempotent and locked)

Scans, rechecks, monitors, certificate checks, advisory refresh (open npm advisory data, no key; source and licence in `docs/THIRD_PARTY.md`), badges, alerts and webhooks, report PDFs, and deleting expired test accounts, policy exports and share links.

---

## 10. Authentication and security

1. **Passwords and sessions:** bcrypt (cost 12) or argon2id, at least 10 characters with a letter and a number, common passwords rejected; a random 32-byte token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie `kt_session`, 12 hours sliding, only its hash stored; lockout for 15 minutes after 5 failed attempts; sign-ins audit-logged.
2. **Step-up:** consenting to Supabase or two-account checks, adding test accounts, creating share links and deleting apps ask for the password again (valid 10 minutes).
3. **Reset and invites:** hashed, single-use tokens (reset 30 minutes, invites 7 days) sent to the simulated outbox; with `DEMO_MODE=true` the link also shows on screen, labelled "Demo mode: this link would be emailed."
4. **Isolation:** `requireWorkspace` scopes every query and client viewers are further limited to their client; tests try cross-workspace and cross-client access and expect 404; every verification, scan, consent, status change, share link and export is audit-logged.
5. **Encryption:** test-account passwords and policy exports use AES-256-GCM under `MASTER_KEY`, with their workspace and app IDs as associated data.
6. **Headers:** Kote's own pages pass its own scan: strict CSP, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, framing denied (except the badge image), secure cookies; this is a Section 20 check.
7. **Privacy:** collect only what a scan needs, keep scan data for the workspace's retention setting, and offer workspace export and deletion in Settings → Data.

---

## 11. API (`/api/v1`)

REST JSON with shared Zod schemas; errors as `{ error: { code, message, fields? } }`; cursor pagination (max 100); scan progress over Server-Sent Events (`GET /scans/:id/stream`).

Resource groups: `auth`, `workspaces`, `clients`, `apps`, `verifications` (start, check), `test-accounts`, `policy-exports`, `scans` (start, cancel, stream, requests), `findings` (status, recheck), `fixes` (prompt, SQL, config, patch, pull request), `compare`, `monitors`, `alerts`, `badges`, `share-links`, `reports` (PDF, CSV, JSON, SARIF), `rules` (public), `team`, `notifications`, `activity`, `integrations`, `videos` and `admin/*`.

---

## 12. Screens

Every screen has loading skeletons, an empty state with one clear next action, an error state with retry, and works at 360 px.

- **Apps:** AppCards grouped by risk level; **app overview:** RiskLevel, SeverityBar, trend, latest scan, monitors, badge and "Scan now".
- **Verify:** the VerifyWizard with the three methods, builder-specific steps, copy buttons and a live "Check now".
- **New scan:** profile, the ConsentChecklist (for example "I own this app and its Supabase project"), test accounts, the policy-export query and paste box, and the limits that will apply.
- **Live scan:** ScanProgress with the sweep, phase timings, request and page counters, findings arriving, and "Cancel".
- **Report:** filters by severity, category and status; FindingRows; FindingDetail with the explanation, evidence, location, how it was checked and FixTabs; status actions; downloads and share.
- **What we sent:** the RequestLog with method, URL, purpose, status and timing.
- **Compare, fixes, monitors and alerts, clients and share links, rules catalogue, activity, settings, admin, about and design system:** as in Sections 4, 6.9 and 14.

### 12.1 Landing page (for founders and agencies shipping apps with AI builders)

Sections in order:

1. **Introduction (hero):** "Built it with AI? Check it before someone else does." with the fort-wall 3D scene, a one-line explanation, "Try the demo" and "Watch the product film" (smooth-scrolls to the film and focuses its play button).
2. **Product film, immediately after the introduction** (Section 13.8). Nothing may be placed between the hero and this section.
3. The problem in three short statements (open tables, keys in the code, hidden buttons instead of login checks).
4. The pinned scroll story: prove you own it, scan from the outside, read it in plain words, copy the fix, watch it stay fixed.
5. A sample report of the Chai Corner demo app, interactive and labelled as a demo.
6. What we check, by category, linking to `/rules`.
7. Safe by design: ownership first, read-only, no attacks, nothing sensitive kept, every request shown.
8. Fix prompts for your builder; the honest badge; agencies and clients.
9. FAQ (including "Can Kote say my app is secure?": no, only what it checked and found); final call to action.
10. Contact us: WhatsApp +91 8861 241984 (Section 14.3).
11. Footer with the mydesignnexus credit and contact (Section 14).

Use SplitText for the hero line once and Lenis for smooth scroll. No invented customer logos, testimonials, statistics, breach stories or brand logos.

---

## 13. Product film (professional narrated SaaS video)

Make one polished product film that explains every main feature: narrated, chapter by chapter, with the message on the left and the real app in a browser frame on the right, in the format of mydesignnexus's product videos. **If a reference video (for example `swagata-desk-demo.mp4`) is attached to this task, study it frame by frame and match its layout, pacing and sound; this section describes it.** Produce the film after the Section 15 and 16 audits pass. Everything lives in the `film/` workspace; `npm run film` runs the whole pipeline, sync check included.

### 13.1 Format

| Property | Requirement |
|---|---|
| Size and rate | 1920 × 1080, 30 fps (plus a 1280 × 720 version) |
| Length | 100 to 130 seconds |
| Structure | Introduction, seven feature chapters numbered "02 / 08" to "08 / 08", then a contact outro |
| Chapter length | 11 to 15 seconds, cut on the first word of the chapter's narration |
| Narration | Generated by Manus, about 140 words a minute, about 250 to 300 words in total |
| Sound | Voice over a soft royalty-free music bed, mixed continuously from first frame to the fade-out |
| Persistent elements | Logo and product name top left, chapter counter top right, the "mydesignnexus" badge bottom right on every frame |

### 13.2 Layouts (pixel positions at 1920 × 1080; build them as React scenes in `film/`)

**Introduction (01, about 12 seconds):** like the reference, the introduction and chapters use the light theme and the outro uses the dark theme. The `--bg` background with two large soft circles (pale teal cut off at the top right, pale limestone at the bottom left). Left column from x 110: logo tile (60 px, the tower) and "Kote" in Geist 44 px extra-bold; an uppercase eyebrow pill ("SECURITY CHECKS FOR AI-BUILT APPS"); a 68 px Geist extra-bold headline, at most four lines ("Built it with AI? Check it before someone else does."); a 30 px subline in `--ink-2`; outlined chips ("Ownership first · read-only", "Fix prompts for your builder", "Keys · Supabase · Logins · Headers"). Right: a BrowserFrame (about 860 × 620, radius 16, `shadow-2`, window dots, URL pill "kote.app/app") showing the Chai Corner demo report. At about 4 seconds a `--primary` callout card pops in over the frame's lower left corner ("3 critical issues found" / "Each with a one-click fix").

**Feature chapter (02 to 08):** same background without circles. Logo tile (40 px) and name at x 80, y 44; counter pill "03 / 08" top right. Left column x 80 to 620: eyebrow pill; a 50 px Geist extra-bold headline, at most three lines; three 26 px bullets with 28 px filled `--primary` check circles, each at most two lines; at y 840 a highlight card (525 × 110, white, 2 px `--primary` border, 8 px accent bar inside the left edge, 26 px bold `--primary` title, 20 px subline). Right: a BrowserFrame from x 660, y 132 to x 1840, y 940, URL pill showing the real route, playing the chapter's screen clip.

**Contact outro (about 10 seconds):** full-bleed dark `--bg` (`#101214`) with two large, slightly lighter circles. Centred: white logo tile (76 px) and "Kote" in white Geist 60 px extra-bold; the two-line tagline "Prove it's yours. / Find it. Fix it." (52 px, white, bold); a 26 px line "Lovable · Bolt · Replit · v0 · Base44 | Read-only checks, plain-language fixes"; a white pill (about 980 × 78): "WhatsApp Contact: +91 8861 241984 · Start Free Today" in `#0B6E79` Geist 30 px bold; below it "Design & developed by mydesignnexus — https://www.mydesignnexus.in/" in 24 px bold light teal.

**Badge:** 192 × 52, radius 8, 24 px from the bottom and right edges, deep teal `#06454C`, "mydesignnexus" in white 20 px bold over "mydesignnexus.in" in 14 px, on every frame (semi-transparent white outline on the outro).

### 13.3 Chapters

| # | Eyebrow | Headline | Highlight card | Screen clip (real route) |
|---|---|---|---|---|
| 02 | PROVE IT'S YOURS | Verify ownership in a minute | DNS, meta tag or file | VerifyWizard with a live check |
| 03 | SCAN FROM OUTSIDE | See your app the way visitors can | Read-only, every request shown | Live scan with the sweep, then "What we sent" |
| 04 | LEAKED KEYS | Find secrets in your JavaScript | Rotate first, then move it server-side | A secret finding on its source-mapped line |
| 05 | DATABASE RULES | Check your Supabase access rules | Counts only, never your data | Supabase findings and policy-export lints |
| 06 | LOGIN CHECKS | Catch pages that only hide a button | Proved with two test accounts | An open endpoint, then the two-account result |
| 07 | ONE-CLICK FIXES | A fix prompt for your builder | Copy, paste, recheck | FixTabs, "Copied for Lovable", recheck turning Fixed |
| 08 | STAY CHECKED | Monitors, alerts and an honest badge | Read-only reports for clients | Compare, monitors, the badge and a share link |

Write three bullets per chapter from the real features in Sections 3 to 12 (each under 60 characters). Every feature in the feature matrix (Section 16) must appear in a headline, bullet, highlight or narration line; record this in `film/coverage.md`, and fail the build if any row is missing.

### 13.4 Narration (generated by Manus)

- Write `film/script.json`: per chapter, its on-screen text and narration beats, each beat one sentence tied to one on-screen event (the cut, a bullet, a click in the clip, the highlight card).
- The first line: "Welcome to Kote. You built your app with AI; Kote checks it, safely, before someone else does." Then the value line, two or three sentences per chapter, a credit line ("Designed and developed by MyDesignNexus.") and the close: "Contact us on WhatsApp at plus nine one, eight eight six one, two four one nine eight four, to get started free today."
- Speak only what is on screen, in the order it appears; plain, warm, confident Indian-English; no claims the product cannot back up.
- Generate the speech with **Manus's own voice output (text to speech)**, one WAV per beat at 48 kHz, with correct pronunciation of Kote ("ko-tay"), Supabase, Lovable, Replit and OWASP ("oh-wasp"). Only if Manus voice output is unavailable, use a bundled offline Piper voice; never an API key, never a real person's voice. Note the voice and settings in `film/README.md`.

### 13.5 Timing: audio first, then picture

1. Measure each beat's duration and word timestamps (Manus speech to text, or bundled offline whisper.cpp) into `film/timeline.json`; leave 0.5 to 1.2 seconds between chapters.
2. Build one paused GSAP master timeline from `timeline.json`: the chapter cut lands on its first word; the headline rises in over 0.4 seconds; each bullet fades and slides in (12 px) as its phrase begins; the highlight card appears with the chapter's final clause; the browser frame eases from 0.98 to 1.0 scale over the chapter; cuts between chapters are hard cuts (or a 6-frame crossfade); the intro callout card pops in with its sentence; the outro holds until the audio has faded.
3. Record each chapter's screen clip from the real app and seeded workspace (headed Chromium under Xvfb at 1440 × 934, the frame's aspect ratio, captured with ffmpeg `x11grab` at 30 fps; Playwright `recordVideo` only as a noted fallback), driven by the same timeline so each click lands on the word that names it; frozen clock, cursor dot with click ripples, no demo banner; log each action's time, route and anchor text.

### 13.6 Render and mix

- Render frame by frame: open the film page in headless Chromium at 1920 × 1080, seek the master timeline and each embedded clip (`currentTime`, wait for `seeked`) for every frame at 30 fps, capture, and pipe the frames to ffmpeg.
- Music: a calm royalty-free bed the project owns (generated by Manus if it can make music, otherwise a soft pad synthesised in code), continuous, 10 to 12 dB under the voice while speaking and never louder than the voice.
- Master to −16 to −17 LUFS integrated with true peak at or below −1.5 dBTP; fade the voice and music out over the last 1.5 seconds.

| File | Format |
|---|---|
| `kote-product-film-1080p.mp4`, `-720p.mp4` | H.264 High, CRF 20, yuv420p, AAC 160 kbps at 48 kHz, `+faststart`; 1080p under 40 MB |
| `kote-product-film-1080p.webm` | VP9 with Opus |
| `clips/<chapter>.mp4` | Each chapter on its own with a 3-second mini outro (contact pill and credit), for `/guides` |
| `poster.webp`, `captions.en.vtt`, `chapters.vtt`, `transcript.md` | Poster from the intro once the callout card is visible; text from the script and measured timings |

MP4 metadata on every file: `title`, `artist` ("mydesignnexus") and `comment` ("Design & developed by mydesignnexus — https://www.mydesignnexus.in/").

### 13.7 Sync and quality check (must pass before publishing)

1. Transcribe the final mix with word timestamps and compare with `script.json`, the timeline and the recorder log: word error rate under 5 %; chapter cuts within ±200 ms of their first word; bullets and clicks within ±250 ms of their words; highlight cards within ±300 ms; the counter matching the chapter.
2. Sample one frame per second: the badge is present on every sample; OCR finds "+91 8861 241984" and "mydesignnexus.in" on the outro and the right headline on each chapter.
3. Sound: loudness and true peak within target; no clipping; no silence over 1.4 seconds before the final fade; music at least 10 dB under speech.
4. Watch and listen to the whole film with Manus's video understanding and confirm, chapter by chapter, that what is said is what is shown, in the same order, and that text is readable at 720p.
5. Write `film/SYNC_REPORT.md` (one row per beat: expected, actual, offset, status) and `film/QA.md`; fix and re-render until every row passes. Re-run `npm run film` whenever the interface changes.

### 13.8 On the landing page, directly after the introduction

- A section `id="film"` headed "See Kote in 2 minutes" (duration from the metadata) with a reserved 16:9 frame (max width 1120 px, radius 16, `shadow-2`), the poster and a large play button inside the tower's keyhole doorway.
- `<video controls playsinline preload="none">` with WebM then MP4 sources (720p below 768 px), English captions on by default and chapters; loads only when played; never autoplays with sound.
- Chapter chips that seek, "Read the transcript", "Voiceover generated with AI", and a "Questions? Chat on WhatsApp" button (Section 14.3).
- `/guides` shows the chapter clips; each landing feature section links to its clip. Store everything in Manus file storage with metadata in `videos`, served with range requests and immutable caching; `VideoObject` JSON-LD for each video; the hero, never the film, is the LCP element.

---

## 14. mydesignnexus credit, watermark and contact (in all code, every page and every video)

Kote is designed and developed by mydesignnexus. Add the credit, the "mydesignnexus" watermark and the WhatsApp contact in Phase 2, before feature code, so every file, screen and video starts with them.

### 14.1 One source of truth

`shared/credits.ts` holds the only copy of the wording and the contact; every other place imports it or is generated from it:

```ts
export const CREDIT = {
  name: 'mydesignnexus',
  url: 'https://www.mydesignnexus.in/',
  line: 'Design & developed by mydesignnexus — https://www.mydesignnexus.in/',
  watermark: 'mydesignnexus',
  watermarkSub: 'mydesignnexus.in',
  contact: {
    label: 'WhatsApp Contact',
    whatsapp: '+91 8861 241984',
    link: 'https://wa.me/918861241984?text=Hi%2C%20I%20would%20like%20to%20know%20more%20about%20Kote',
  },
} as const;
```

### 14.2 Watermark in all code

**Header in every hand-written source file** (`.ts`, `.tsx`, `.js`, `.css`, `.html`, migrations, scripts, Markdown), as its first lines, in that language's comment syntax:

```ts
/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
```

Use `/*!` so minifiers keep it, `<!-- … -->` in HTML and emails, `--` in SQL and `#` in shell and YAML; add it to file generators too. Then:

1. **Built bundles:** a Vite and Rollup `banner` on every JS and CSS chunk, with esbuild `legalComments` set to keep it.
2. **Package and project files:** `"author": "mydesignnexus (https://www.mydesignnexus.in/)"` in every `package.json`; a Credits section in `README.md`; a `NOTICE` file; `/humans.txt`; `<meta name="author" content="mydesignnexus">` and `<link rel="author" href="/humans.txt">` on every page; an `X-Built-By: mydesignnexus` header on API responses; one `console.info` line at start-up with the credit.
3. **Guard:** `npm run check:credits` fails the build if any source file lacks the header, any bundle lacks the banner, any route lacks the visible credit or contact (checked by Playwright), any film frame sample lacks the badge, or the wording or number anywhere differs from `shared/credits.ts`. It runs in every build and in the Section 15 audit.

### 14.3 Visible credit, watermark and contact

| Where | What |
|---|---|
| Landing, `/rules`, `/scanner`, sign-in, sign-up, password pages, `/guides`, privacy, terms, 404 | Footer line "Design & developed by mydesignnexus — https://www.mydesignnexus.in/" (the URL is a link that opens in a new tab with `rel="noopener"`) and "WhatsApp Contact: +91 8861 241984" |
| App shell | The credit at the foot of the sidebar (a tooltip icon when collapsed) and in the phone "More" sheet; credits, contact and version on `/app/about` |
| Every video (product film and chapter clips) | The "mydesignnexus" badge from first frame to last (Section 13.2) and the contact outro or mini outro with the WhatsApp pill and the credit line |
| Shared reports (`/r/:token`), report PDFs and the public badge page (`/checked/:slug`) | A small footer line "Checked with Kote · Design & developed by mydesignnexus"; no floating button, since these belong to the customer's relationship with their own clients and users. The badge image itself carries only "Checked by Kote" |
| Emails, exports, fixes and the scanner | The credit line in email footers; a `CREDITS.txt` in every zip; a one-line comment at the end of generated SQL and configuration snippets; the `X-Built-By` header on API responses; never inside SARIF, JSON exports or fix prompts the user pastes into their builder |
| Social share image | Small "mydesignnexus" text on the Open Graph image |
| Contact us | A "Contact us" section on the landing page just before the footer, with the number shown as text, a WhatsApp button (`CREDIT.contact.link`, click-to-chat with the message pre-filled, no API or tracking) and a `tel:+918861241984` link; a 56 px floating WhatsApp button on Kote's public marketing pages (never on shared reports or badge pages) that never covers video controls, page content or the phone bottom bar; the same contact in the help menu |

### 14.4 Rules

- The credit and contact use `body-sm` in `--ink-2` with at least 4.5:1 contrast in both themes, are keyboard-focusable, have accessible names ("Chat with mydesignnexus on WhatsApp"), and follow the spacing tokens; the Section 15 audit checks them on every route and viewport.
- Never hide them: no `display: none`, zero opacity, text smaller than 12 px, background-coloured text or covering elements.
- The `Credit` and `WhatsAppButton` components appear in the living style guide in both themes.

---

## 15. Post-build UI audit (after development, before delivery)

When every feature is built, stop and audit the whole interface; nothing ships until this passes. During development, run `npm run audit:ui -- --quick` on changed routes after each phase.

### 15.1 Screen inventory

`docs/SCREEN_INVENTORY.md`: every route, tab, dialog, sheet, menu and toast (`/rules`, `/scanner`, `/r/:token`, `/checked/:slug`, report PDFs and `/guides` included) with its states (loading, empty, error, populated, long content, permission-limited), its roles and an ID (S-01 …) used in every finding.

### 15.2 Capture matrix

Capture every inventory item at 360 × 740, 390 × 844, 768 × 1024, 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080, light and dark, with seeded data (full pages via `stitched-full-page-capture`), plus `break-ui` worst cases: a report with 400 findings, a 2,000-character finding explanation, minified one-line evidence 50,000 characters long, 600 rows in "What we sent", very long URLs, file paths, app and client names, Kannada and Hindi app names, zero items, counts over 99, slow 4G.

### 15.3 Automated layout checks (`scripts/ui-audit.ts`, Playwright)

It visits every item at every viewport and theme, writes JSON and Markdown results, boxes offending elements in red on the screenshots, and fails on:

1. **Overflow:** page `scrollWidth` wider than the viewport; elements past the viewport or their scroll container; flex or grid children wider than their parent (usually a missing `min-width: 0`); fixed widths that do not fit at 360 px.
2. **Clipping:** text overflowing its box unless deliberately truncated with an ellipsis and a tooltip; line clamps only where designed.
3. **Overlap:** interactive elements, labels or icons whose boxes intersect; sticky headers, the phone bottom bar, toasts or floating buttons covering content or the focused element (WCAG 2.4.11).
4. **Spacing:** every computed margin, padding and gap is a spacing token (Section 6.4); equal siblings have identical gaps; page, header and section gaps match Section 6.4; no content touches a container edge.
5. **Alignment:** header, content and cards share grid edges; row items share a centre line or baseline; icons are optically centred; table numbers are right-aligned; form labels and inputs line up.
6. **Sizing:** buttons 32, 40 or 48 px high; icon-only buttons square; touch targets at least 44 × 44 px on phones and 24 × 24 px on desktop (WCAG 2.5.8); inputs 40 px; loading buttons keep their width.
7. **Typography:** family, size, weight and line height come from the type scale; at most three sizes in one card; body lines 45 to 80 characters; headings use `text-wrap: balance`.
8. **Colour and focus:** every computed colour is a token value; axe-core contrast passes; every focusable element shows the focus ring.
9. **Images and media:** every image, logo, poster and canvas has dimensions or `aspect-ratio` set; aspect ratio matches the file within 2 % unless `object-fit: cover` is intended; no upscaling beyond 1.25 ×; `srcset` and `sizes` on raster images; lazy below the fold, eager with `fetchpriority="high"` for the LCP image; meaningful `alt` or `alt=""`; token spacing between images and their text.
10. **Flex and grid health:** `gap`, not margins, between children; wrapped rows keep their gaps; equal-height cards in a row; grids collapse at the documented breakpoints without orphan cards; no nested scroll areas on phones except tables.
11. **Stability:** CLS under 0.05 per screen, both on load and when data arrives; skeletons match the final layout's dimensions; no interaction causes a long task over 50 ms.
12. **States:** the loading, empty, error and long-content versions of each inventory item exist and render correctly.
13. **Findings, evidence and code:** severities read clearly without colour alone (shape and word); evidence and code scroll inside their box and never push the page wider; long URLs and paths wrap or truncate with a tooltip; redacted secrets never show more than the first and last four characters; Simulated badges appear on the pull-request adapter everywhere; report PDFs keep A4 margins and never split a finding's heading from its body.
14. **Credits and contact:** the mydesignnexus credit and the WhatsApp contact are present, linked, readable (4.5:1) and evenly spaced on every route, viewport and theme; the floating WhatsApp button never overlaps content or controls (Section 14).

### 15.4 Component audit (by eye, against Sections 6.4 and 6.5)

- **Buttons:** one primary per view; sentence-case verb labels; 16 px icons with an 8 px gap; destructive actions styled and confirmed; consistent placement (page actions top right, dialog primary bottom right with Cancel to its left, the main phone action sticky above the safe area); disabled buttons explain why.
- **Forms:** labels above fields, helper text below, errors replace helper text with an icon and a fix; 16 px between fields and 32 px between groups; field widths match the expected input.
- **Cards, tables, dialogs:** consistent card padding; 44 px table rows with sticky headers and truncation tooltips; dialogs 480, 640 or 800 px wide with 24 px padding and a scrolling body, never a scrolling footer.
- **Navigation, toasts and empty states:** clear active states, one toast position, and every empty state with an illustration, one sentence and one action.

### 15.5 Expert review and scores

Run the Section 2.2 audit skills on every screen, then score each out of 10 with `workflow-score-to-target` on layout and spacing, alignment, hierarchy, typography, colour, components and states, responsiveness, accessibility, motion and copy. Target: at least 9 on every line.

### 15.6 Manual passes

Keyboard only through every Section 5 flow; a screen reader on sign-in, the apps list, the verify wizard, the consent checklist, a live scan (progress and new findings announced politely), a finding with its fix tabs and copy confirmation, a report PDF (tagged headings and reading order) and the landing film (captions, chapters and transcript); 200 % zoom and 320 px reflow (WCAG 1.4.10); the text-spacing override (WCAG 1.4.12); and a report and the verify wizard on a low-end Android profile (4 × CPU slowdown, slow 4G).

### 15.7 Report and fix loop

Log every finding in `docs/UI_AUDIT_REPORT.md`: ID, screen, viewport, theme, issue, the rule it breaks (a section here or a WCAG criterion), severity (Critical: blocks a task or breaks layout; High: obvious defect or accessibility failure; Medium: off the design system; Low: polish), annotated screenshot, fix and status. Fix every Critical, High and Medium finding; fix or justify each Low. Re-run and re-capture with `iterate-until-verified` until a full run shows zero failures, then lock the visual baselines. Include before-and-after pairs for the 15 biggest fixes and a plain-language summary written with `audit-verify-explain-grade-5`.

---

## 16. Feature execution audit (frontend, backend and database)

After the UI audit, prove that every feature really works end to end.

1. **Feature matrix:** `docs/FEATURE_MATRIX.md` lists every feature, screen control and Section 5 flow with its API endpoints, the tables it reads and writes, the roles allowed, and the automated test that proves it. No row may have an empty cell.
2. **Click-every-control crawler (`scripts/click-audit.ts`):** as each role in a freshly seeded sandbox workspace, it visits every route, opens every tab, menu and dialog, and uses every enabled button, link, toggle, option and row action. It fails on a dead control (no request, navigation or visible change), an unexpected 4xx or 5xx, a console error or unhandled rejection, a spinner over 10 seconds, a form that accepts invalid or rejects valid data, and a disabled control with no reason.
3. **Persistence:** after every create, update and delete, reload the page and see the change, read it back through the API, then restart the server and see it again. This proves the data lives in the Manus database, not in memory or `localStorage`. Apps, verifications, scans, findings, reports, badges and the product film must still work after a restart, and stored test accounts must still decrypt.
4. **No fake data:** remove hard-coded business data, `Math.random` in components and placeholder text from the client; change seed values and confirm every number changes with them.
5. **Roles and isolation:** generated tests call every endpoint as every role and from another workspace, and expect exactly the 200, 403 or 404 that Section 3.2 implies.
6. **Flow runs:** Playwright runs every Section 5 flow on desktop and phone viewports, including verifying each demo app by file and failing verification for an app that removed its token, a Standard scan and a full scan of Chai Corner producing every seeded issue, a Tutorly scan with only its expected findings, cancelling a scan, copying a fix, applying the fix to the demo app and seeing the recheck confirm it, accepting a risk, comparing scans, a monitor run raising an alert, the badge changing state, a client viewer seeing only their apps, and a share link expiring; it triggers every scheduled job by hand and checks its effect in the database.
7. **Scanner safety and accuracy:** replay every scan's request log and confirm every request was in scope and used only allowed methods (test-account sign-in excepted), stayed within rate and size caps, and never targeted a private address; confirm a scan of an unverified app is refused; run the full rule suite against the two demo apps and fixture files and confirm every expected finding appears with the right severity and no unexpected ones; search the database, logs, exports and page source for any full secret, password or database row value (there must be none);
8. **Report:** `docs/FEATURE_AUDIT_REPORT.md` shows every matrix row passing; fix failures and re-run until clean.

---

## 17. Production readiness

- **Tests:** Vitest for every rule against positive and negative fixtures (minified bundles, source maps, header sets, policy exports), secret patterns and redaction, JWT role decoding, the scope and SSRF guard (private, loopback, link-local and metadata addresses, DNS rebinding), method and rate limits, fingerprint stability, severity and risk-level rules, fix templates (every placeholder filled, SQL that parses) and the credits check; Supertest for auth, step-up, isolation, client-viewer limits and verification; scanner integration tests against both demo apps; Playwright for Sections 15 and 16, a short film run with the sync check, and visual regression. Results in `docs/TEST_REPORT.md`.
- **Performance budgets:** a Standard scan of a demo app finishes in under 2 minutes and a full scan in under 4; the report of 400 findings renders in under 1 second; app JS under 240 KB gzip on first load; 3D under 200 KB and lazy; landing LCP under 2.5 s, INP under 200 ms, CLS under 0.1 with the film section in place; Lighthouse 90+ on the landing page and 95+ Accessibility on app screens.
- **Reliability and code:** error boundaries; request IDs; scans resumable after a restart from their last phase; idempotent jobs; graceful shutdown; validated environment variables (`SESSION_SECRET`, `MASTER_KEY`, `APP_URL`, `DEMO_MODE`); ESLint, Prettier, `lint:design` and `check:credits` clean; zero TypeScript errors; scripts `audit:ui`, `audit:click`, `film` and `scan:demo`.
- **Deploy** on Manus hosting with migrations, advisory data and seed on first deploy; run Kote against its own public pages and fix everything above Low; show queue depth, scan durations and advisory data age on `/admin/system`.

---

## 18. Build phases

1. Skills and plan. 2. Design system (tokens, fonts, components, motion, 3D, style guide, `lint:design`) and the credits module with headers, banner, footers, contact and `check:credits` (Section 14). 3. Data and seed. 4. Auth, roles, step-up and isolation. 5. The two demo apps with their fake Supabase-compatible APIs. 6. Apps and ownership verification. 7. The scan engine skeleton: job, phases, scope and SSRF guard, rate limits, request log, live progress. 8. Discover and bundle analysis with source maps. 9. Secrets, headers, exposure and dependency rules. 10. Access, Supabase and two-account checks. 11. Findings, fingerprints, risk levels and the report. 12. Fixes, patches, the simulated pull request and rechecks. 13. Compare, monitors, alerts, badges, clients and share links, report exports. 14. Rules catalogue, `/scanner`, admin and jobs. 15. Landing page with the film section, `/guides` and Contact us. 16. Tests, performance and hardening. 17. Post-build UI audit (Section 15) until clean. 18. Feature execution audit (Section 16) until clean. 19. Product film (Section 13): script, Manus voiceover, timing, screen clips, render, sync check, embed after the introduction. 20. Checklist and deliverables.

---

## 19. Do not

Use Supabase or any external database or queue for Kote itself, or ask the user to connect one. Add payments, checkout, subscriptions or third-party analytics. Require any API key. Scan anything that is not verified, follow links out of scope, or reach private network addresses. Send anything other than `GET`, `HEAD` or `OPTIONS` (test-account sign-in excepted), attack payloads, fuzzing, password guessing or load; write to any app or database; or use a secret Kote finds. Store full secrets, passwords, database rows or response bodies. Say an app is "secure", "safe" or "hack-proof", or present simulated pull requests as real. Run SQL in anyone's database. Use anyone's logos. Remove, hide or shorten the mydesignnexus credit, badge or WhatsApp contact on Kote's own pages and videos. Publish a film that skips a feature, lacks the badge, or is out of sync; autoplay it with sound, or put anything between the hero and the film. Skip or shorten the Section 13, 15 or 16 work. Ship placeholders, dead buttons, hard-coded demo data, "coming soon" or lorem ipsum. Use emoji icons, purple gradients, glassmorphism or decorative 01/02/03 markers outside the film's chapter counter.

---

## 20. Final acceptance checklist

Verify on the deployed app, tick in `docs/ACCEPTANCE.md`, and fix any failure before reporting completion.

- [ ] All six demo accounts sign in; a sixth wrong password locks the account; Members cannot consent to opt-in checks; the client viewer sees only Chai Corner.
- [ ] Both demo apps verify by file; removing the token makes the next scan stop at verification; an unverified origin and a private address are refused.
- [ ] A full scan of Chai Corner finds every seeded issue with the right severity, location and redacted evidence, and Tutorly only its expected ones; "What we sent" shows every request in scope, read-only (test sign-in excepted) and within caps; cancel stops a scan at once.
- [ ] The Supabase check reports tables readable with the public key using counts and column names only; the pasted policy export produces the expected lints; nothing is written.
- [ ] The two-account check proves Asha can read Ravi's order, and stops proving it after the demo app's fix is applied.
- [ ] Each fix kind works: builder prompts for every builder, SQL, configuration, a downloadable `.patch`, a simulated pull request; marking fixed rechecks the rule and confirms or reopens it.
- [ ] Compare, monitors, alerts, the badge's three states, share links and every report format work; nothing says "secure"; no full secret, password or row value exists anywhere; Kote's own pages pass its own scan above Low.
- [ ] **Product film:** 100 to 130 seconds in the Section 13 layouts; Manus voiceover in sync (`film/SYNC_REPORT.md` all passing, every feature in `film/coverage.md`); sound within limits; the badge on every frame; directly after the landing introduction with poster, captions, chapters and transcript; clips on `/guides`; no sound autoplay or layout shift.
- [ ] **Credits and contact:** `check:credits` passes; the full credit and the WhatsApp contact show on Kote's own pages and in the app; shared reports and badge pages carry only the small credit; fix prompts and machine exports stay clean.
- [ ] `docs/UI_AUDIT_REPORT.md`: the layout checks pass at all seven viewports in both themes, every screen scores at least 9 on every line, and no Critical, High or Medium finding is open.
- [ ] `docs/FEATURE_AUDIT_REPORT.md`: every feature matrix row passes, the crawler finds no dead controls or errors, and data survives a server restart.
- [ ] `lint:design`, the style guide and visual regression pass; reduced motion is respected; 3D only on the three allowed screens with fallbacks; performance targets met; all tests pass; zero serious or critical axe violations.
- [ ] The repository contains no Supabase client or database used by Kote itself, no payment, analytics or third-party database code or dependency, and no real secret in any file.

---

## 21. Deliverables

Report back with: (1) the live URL and demo accounts; (2) the product film and clip files, links to `/#film` and `/guides`, and `film/coverage.md`, `SYNC_REPORT.md` and `QA.md`; (3) screenshots of the landing hero, film and Contact us sections, and every main app screen (a live scan and a finding with its fixes at phone size included); (4) the Chai Corner and Tutorly report PDFs and a SARIF export; (5) `README.md` (setup, environment, scripts, architecture, Section 3.1 definitions, the Section 9.2 code of conduct, the rule catalogue, adding rules and builder fingerprints, connecting GitHub later, re-rendering the film) and `docs/THIRD_PARTY.md`; (6) `DESIGN.md` and every `docs/` file named above; (7) anything not completed, why, and the exact next step, or a statement that nothing is outstanding.
