<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# UI harness coverage and limits

This document describes what `scripts/ui-audit.mjs` measures and what it deliberately does not claim. It is cross-referenced to [`docs/SCREEN_INVENTORY.md`](SCREEN_INVENTORY.md), [`docs/SPECIFICATION.md`](SPECIFICATION.md) Section 15, and the existing execution guidance in [`docs/UI_AUDIT_EXECUTION.md`](UI_AUDIT_EXECUTION.md).

## Invocation and safety

```bash
# Static syntax only
node --check scripts/ui-audit.mjs

# Route/provenance helpers and actual Chromium-serialized measurement fixtures
node scripts/ui-audit.mjs --unit
node scripts/ui-audit.mjs --measure-unit

# Bounded two-viewport smoke run; no scan start and no form submission
npm run audit:ui -- --quick --routes=A-01,A-07,A-09

# Add bounded loading/error/empty boundary overrides and the read-only worst-case finding response
npm run audit:ui -- --quick --states --stress --routes=A-01,A-09

# Full 658-capture matrix (parent-controlled; do not run during this freeze)
npm run audit:ui
```

The harness uses Playwright with `reducedMotion: "reduce"`, read-only GET requests for route-ID resolution, and bounded response interception only for audit fixtures. It does not start a scan, queue a job, submit a form, change a finding status, create a share link, or write the database. The `--states` and `--stress` modes are interception fixtures and are not scanner execution evidence.

## Strict populated-route resolution

Before workspace captures, the harness signs in as the owner using the existing demo credential boundary and reads `/api/v1/apps`, the Chai Corner app detail, and the latest selected scan detail. A populated scan is eligible only when all of the following are true:

1. `status === "completed"`;
2. API evidence says `executed === true`;
3. API evidence says `seededHistory === false`;
4. the scan does not satisfy the exact strict seeded-history contract: `seededHistory === true`, `demo === true`, and `seedMarker` matching `seeded-history-v1` or its workspace-scoped v1 forms.

The eligible scan is sorted by `finishedAt`, then `createdAt`, then numeric ID. The finding route uses a finding belonging to that selected scan. If no eligible scan/finding exists, the runner records `routeResolution.status: "not-examined"` and does not silently substitute ID `1`. The canonical public badge remains `/checked/seeded-v1-app-1`; this is a seeded-history badge slug and is explicitly not scanner proof.

Every capture includes a `fixtureMetadata` object with route ID, state, source, resolved IDs, `seededHistory`, `actualExecuted`, `actualExecutedScannerProof: false`, the scanner-proof disclaimer, and the no-write mutation policy. A populated response can therefore document actual API evidence without claiming that the UI capture itself proves scanner execution.

## Automated check matrix

| Check | What is measured | Failure condition | Explicit exceptions / limits |
|---|---|---|---|
| Page overflow | `document.documentElement.scrollWidth` against viewport width; offending boxes outside the page shell | page wider than viewport or visible boxes outside their viewport | bounded tables, code evidence, CodeMirror and explicit scroll containers are not treated as page overflow |
| Clipping | visible text boxes whose scroll dimensions exceed their client box under hidden overflow | text is clipped without an explicit truncation/label contract | ellipsis requires `title`/`aria-label`; `overflow-wrap:anywhere`/`word-break:break-word` is treated as wrapping, not a silent class exclusion |
| Interactive overlap | pairwise intersections of visible, non-inert interactive controls | non-nested controls intersect materially | nested descendants and labels wrapping an input are excluded structurally; these exclusions are reported in the harness documentation, not hidden by class names |
| Sticky/fixed coverage | fixed/sticky viewport bounds and intersections with primary content | fixed/sticky control is offscreen or covers content | own descendants and workspace chrome are not compared to themselves; floating WhatsApp is still checked against content/controls |
| Inert/offscreen focus | active element under `[inert]`/`aria-hidden`; fixed/sticky boxes outside viewport | inert content receives focus or fixed/sticky control is outside viewport | normal document-flow content may be below the viewport because it is scrollable |
| Phone target size | all visible links plus buttons, inputs, selects, textareas and ARIA interactive roles | any non-skip-link target is below 44×44 CSS px on phone | skip link is intentionally offscreen until focused; no text-link class is silently exempted |
| Desktop target size | same interactive set at desktop | any target below 24×24 CSS px | browser-native disabled/hidden controls are not counted |
| Spacing tokens | runtime margin, padding, gap and row/column gap values against resolved Section 6 token values | nonzero spacing value is not a documented token | zero/auto/normal/inherit/percentages, border/outline, radii and native control internals are documented exceptions |
| Type tokens | runtime text font sizes against the type scale | text size falls outside the documented scale | code/icon/native-control internals are excluded by element semantics; line-height is separately noted as a leading contract |
| Colour tokens | same-origin stylesheet declarations for colour/background/border/shadow/outline colour | literal colour declaration is not token-backed | root token definitions, `var()`, transparent/currentColor/inherit, generated/native/Radix/CodeMirror boundaries are documented; violations remain in JSON rather than being hidden |
| Alignment | page-shell children beyond their shell edges | primary child extends outside page shell | complex visual centering still requires manual review |
| Media | image/canvas/video boxes, intrinsic/displayed aspect ratio, `object-fit`, `alt` presence | missing box, >2% ratio mismatch without cover, or missing image alt | decorative inline SVG icons are excluded; informative media still needs an accessible name/box |
| Focus | focusable count, stylesheet `:focus-visible` rule count, programmatic focus probe | active target has no outline/box-shadow when no focus rule is available | keyboard-only traversal is manual; a nonzero stylesheet count is not an expert focus-quality claim |
| Reduced motion | `prefers-reduced-motion: reduce`, visible animation/transition durations | nonessential animation/transition remains under reduced-motion mode | browser support gaps are `not-examined`, not passes |
| CLS | buffered `layout-shift` entries without recent input | CLS > 0.05 | browsers lacking Layout Instability observer are explicitly reported as not-examined |
| Long tasks | buffered `longtask` entries | any task over 50ms | browsers lacking Long Tasks observer are explicitly reported as not-examined |
| Axe | axe WCAG 2A/2AA/2.1AA/2.2AA violations | serious/critical violations fail; all violations remain in result | axe is not a screen-reader or expert review replacement |
| Credit/contact | visible full/compact Kote credit and WhatsApp contact contract | missing credit/contact on an owned route | shared badge/report pages use their compact contract |
| Redaction | high-confidence provider-key, JWT-like, bearer-token, and unmasked payload patterns in visible text | likely full secret/token is rendered | masked first/last-four strings and fictional fixture labels are allowed only when visibly masked; this is not a database/log scan |
| Placeholders/API errors | visible placeholder/dead-copy patterns, console errors, API 4xx/5xx outside fixture boundaries | genuine error or placeholder in a populated route | intentional invalid-token routes and bounded fixture overrides are recorded as fixture source |

## State and surface coverage

The harness captures route states for populated public/workspace/admin routes and, when `--states` is supplied, bounded loading, error, and empty dashboard responses. It also opens command dialog, account menu, mobile more sheet, and style/finding surfaces when their controls exist. It does not pretend that opening one instance proves every dialog/menu/sheet/toast across every route: `SCREEN_INVENTORY.md` is the authoritative surface list, and missing/unopened surfaces remain a gap.

Long-content stress is bounded to a 2,000-character explanation, a 50,000-character evidence string, a long Kannada/Hindi path/name, and a long unbroken location. It does not generate the complete 400-finding, 600-row, or every Section 15 break-ui case. Those are parent-controlled follow-ups after this freeze.

## Current coverage gaps and manual-needed items

- The full 658-capture matrix has not been run here. The parent agent controls the post-freeze full run.
- The runner does not claim expert Section 2.2 scores, a complete 15/15 Section 15 pass, or a score of 9 on every review line.
- Screen-reader traversal is not automated; manually cover sign-in, apps list, verify wizard, consent checklist, live scan announcements, finding fix tabs/copy confirmation, PDF reading order, landing-film captions/chapters/transcript.
- Keyboard-only traversal, 200% zoom, 320px reflow, text-spacing override, and low-end Android/slow-4G behavior remain manual.
- PDF A4 margins/page breaks, report export semantics, and tagged headings are not proven by the browser UI harness.
- D-01/D-02 are real Express routes from `examples/demo-apps/index.ts`; absence from the React `App.tsx` switch does not mean unsupported. `audit/demo-http-generation10.json` records actual local HTTP 200, correct titles, and `main` landmarks, retaining hashes/counts rather than bodies. This proves availability only; their full UI/control/state matrix remains unexecuted.
- `/app/settings/workspaces` and `/app/settings/workspace-switch` are source-supported through the explicit `SettingsPage` alias and `SettingsOperations`. The previous unsupported classification is withdrawn. They remain absent from the current47-entry capture catalog and are an explicit unexecuted route/state/control coverage gap, not an invented pass.
- Toast behavior is inventoried but only counted when a real toast is emitted or a bounded, read-only state opens it; absence of a toast in a capture is not a pass for every toast requirement.
- The focus probe checks DOM/style evidence, not a screen-reader focus announcement or the visual quality of every focus ring.
- Performance observers are capability-dependent; unsupported observers are reported as not-examined rather than zero.

## Result interpretation

`ui-results.json` is evidence, not a completion certificate. Any genuine mismatch is a failure and appears in the capture’s `errors`, measurements, or axe/API fields. `notExamined` and `manualNeeded` are separate and visible. A clean bounded run therefore means only that the examined routes, states, viewports, and browser capabilities met the automated checks; it does not allow the project to claim full Section 15 acceptance until the missing matrix and manual passes are completed.

## Generation 10 measurement-harness correction

Focused v6 stopped with 22/22 preserved not-examined rows because the browser function was missing its serialized `loadingSelector` argument and received a token-exceptions array instead of the complete exceptions object. See `audit/generation10-focused-v6/diagnosis.md`. It is not UI pass evidence. Both errors are corrected without dropping the checks. The five existing helper fixtures and five new Chromium-serialized measurement assertions passed separately. These ten harness assertions are not ten app tests and are not included in the historical 89-test full suite. A fresh output directory is required: the runner refuses to overwrite prior `ui-results.json` evidence.

## Post-v7 semantic corrections — 4 December 2026

Focused v7 completed 54 captures at 390×844 and 1440×900 in both themes: **54 failed, zero not-examined**, with zero page overflow and zero axe violations. It exposed genuine shared target-size/truncation defects as well as measurement ambiguities. The preserved results and diagnosis are in `audit/generation10-focused-v7/`; they remain failed.

The measurement function now excludes wholly clipped noninteractive assistive text by computed clipping semantics, but still checks hidden interactive controls and visible clipped text. Native checkbox/radio targets use the largest visible associated HTML label or the control's own box; orphan small controls still fail. Measurement restores the originally focused element (or returns an initially unfocused document to body). Overlay captures now retain their underlying API-evidence metadata rather than incorrectly marking every non-populated state as seeded history. Boundary-intercepted loading/error/empty/worst-case responses are explicitly `syntheticResponse: true`, not strict fictional scan history or worker evidence.

Actual local validation after these changes: **7 helper assertions and 11 Chromium-serialized measurement assertions passed**, in separate commands. These are harness assertions, not configured Vitest tests or an application acceptance run. The tests retain deliberate non-token padding, visible clipping and undersized orphan-checkbox failures while proving the associated-label and assistive-description distinctions. `node --check scripts/ui-audit.mjs` passed.

Unsupported CLS/Long Tasks capabilities are now added to capture `notExamined` and force a nonzero final result rather than being represented as zero-value performance passes. Supported observer entries remain cumulative development diagnostics and can include audit instrumentation; they are **not an isolated production performance baseline**. Active-painted-color tracing, fixed-navigation occlusion/focus-obscuration semantics and intentionally token-derived negative spacing still need reconciliation. No blanket library/class exemptions, threshold reductions or retrospective v7 passes were added.
