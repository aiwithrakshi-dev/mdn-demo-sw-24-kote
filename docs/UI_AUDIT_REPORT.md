<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# UI audit repair log

The full Section 15 gate has not passed yet. Actual Playwright screenshots and axe results are being saved under `audit/`; no screen is assigned an invented 9/10 score. Screenshots are evidence of the captured state, not proof of all states or controls.

| ID | Screen | Viewport/theme | Issue | Requirement | Severity | Fix / status |
|---|---|---|---|---|---|---|
| UI-001 | Landing navigation | 1440×900 light | Mobile menu appears on desktop because the generic icon button overrides display | Responsive navigation | Medium | Override `.mobile-menu.icon-btn` by breakpoint; pending |
| UI-002 | Landing hero | 390×844 light | Final hero line is too close to the right edge; nowrap prevents safe reflow | Section 15.3 overflow/reflow | High | Remove nowrap on phones, use token-derived display size and balanced wrapping; pending |
| UI-003 | Landing floating contact | 390×844 light | Floating WhatsApp overlaps the fort note in the captured viewport | Section 14.3 / WCAG 2.4.11 | Medium | Reserve space/position contact outside actionable content; pending |
| UI-004 | Workspace overview | 390×844 light | 800ms screenshot captures loading skeleton, not populated state | Section 15 state coverage | Evidence gap | Wait for data settlement and capture loading separately; pending |
| UI-005 | Workspace resources | Multiple | Controls expose endpoints still being implemented; technical placeholder copy appears | Section 16 control execution | High | Workspace interaction engineer completing endpoints and role visibility; pending |

Verified visual positives: original limestone fort image loads through managed storage; both desktop and phone use the requested teal/limestone/ink palette; English and Kannada wordmark are rendered; the film section follows the hero directly in the DOM; the captured phone overview has no page-wide overflow in its loading state.

Manual screen-reader, exhaustive dialog/menu states, seven-viewport populated capture matrix, worst-case values, visual expert scorecard, zoom/reflow/text-spacing, performance and before/after evidence remain gates to execute. Passing automated axe alone will not be labelled full WCAG conformance.

## Stronger focused audit and shared repair — 4 December 2026

The original rows above remain historical/open unless their complete affected behavior is reverified. The stronger `generation10-focused-v7` run completed **54/54 failed captures**, zero not-examined, zero page overflow and zero axe violations. These figures do not mean 54 independent product bugs and do not close Section 15. The complete measurement history is preserved in `audit/generation10-focused-v7/ui-results.json`, `UI_AUDIT_EXECUTION.md` and `diagnosis.md`.

| ID | Affected surface | Captured scope | Confirmed issue | Requirement | Severity | Repair and current status |
|---|---|---|---|---|---|---|
| UI-006 | Shared workspace inline actions, compact empty actions, activity link and credit/contact links | 390 and 1440, light/dark | Multiple genuine action/credit links are shorter than phone 44px or desktop 24px targets | §15.3.6 / WCAG 2.5.8 | Medium | Shared token-based CSS minimums implemented; design lint/TypeScript pass. Fresh browser boxes remain required. |
| UI-007 | Report filter and SharePanel expiry selects | Phone, light/dark | 36px/40px controls miss the required 44px phone target | §6.4 / §15.3.6 | Medium | Scoped phone minimum/height corrected; fresh control capture required. |
| UI-008 | Finding rule/location and scan origin labels | Long content, both widths/themes | Ellipsis lacks a full-value tooltip contract | §15.3.2 / §15.3.13 | Medium | Bounded wrapping replaces silent truncation; fresh stress recapture required. |
| UI-009 | Profile/consent native checkboxes | Phone flex rows | Native checkbox can shrink to approximately 6.89px | §15.3.6 | Medium | Flex-stable 16px native geometry retained within associated label/card; effective label hit area is measured separately. Fresh browser confirmation required. |

`docs/UI_SHARED_CONTRACT_REPAIR.md` records exact source selectors and limitations. The harness now has 7 passing helper and 11 passing actual browser-serialization assertions for its provenance/geometry/focus behavior. They are not app passes. Possible false positives involving assistive text, associated labels, intentional fixed chrome/modal layering, negative token-derived spacing and inactive CSS fallback declarations are documented rather than silently discarded. Performance entries remain cumulative development diagnostics, not isolated production measurements. A fresh versioned affected-route run is still needed; expert scores, complete matrix and film gates stay open.

## Generation11 focused v8 — preserved failure

`audit/generation11-focused-v8/diagnosis.md` records actual50/50failed captures,0not-examined,0pageoverflow,0visibleclipping and0axe. It is not an all-viewport/state or expert pass. Matched keys show50common v7/v8captures; the other4v7captures are unselected A-04 Verify, not silently missing overlays. Common measured target boxes212→24 and clipping40→0 are not unique-bug counts or a full comparable acceptance result, since CSS and measurement semantics both changed.

Confirmed remaining UI-006/007 target work: global/portaled/loading credit links19.5px; reportfilterinputs40px; styleguide media link20.8px; desktopbackcontrols16px. Their required minima are44phone/24desktop. The first credit repair missed portals/loading outside `.workspace-shell`. These remain open pending source repair and fresh browser readback. Inactive color declarations, negative token spacing and fixed-chrome geometry require verified harness fidelity, not blanket exemptions. The original failed v7/v6 and all Section15/16/film gates remain preserved.

## Later V9/V10/V11 and confirmed sheet positioning

V9 completed **50captures,47failed,0not-examined** with0overflow/clipping/axe. The remaining target boxes were two **SharePanel password inputs** in each phone theme; the earlier “report filter inputs” source identification was incorrect. A-07-only V10 after the scoped44pxinput repair completed **4captures,4failed,0not-examined**, with0undersized targets in all four. This supports only that captured target regression; all other failures and historical raw evidence remain.

**UI-010 · High · phone More sheet:** V9's open dialog was below the page, with a0×0backdrop. Actual browser geometry and emitted CSS proved omitted zero-inset utilities, not an intentional fixed-layer exemption. Restoring the neutral0spacing reset produced a separate actual29/29geometry/keyboard regression at360/390both themes. Shared-zero affected V11 then completed **30captures,26failed,0not-examined**, with0offscreen-fixed/undersized-target/overflow/clipping/axe/APIerrors. It still retains64overlap pairs,12floating-coverage records and color/development-performance flags; these are not unique bug counts or a full pass. UI-010 is repaired only within these captured scopes; broader route/state, visual and accessibility acceptance remains open. The16pxclose-icon/centering visual follow-up is separately versioned in `MORE_SHEET_ZERO_RESET.md`.

The full Section15gate,≥9expert scores, complete seven-viewport matrix and manual accessibility/production performance remain unpassed. Transparent-border/cascade and normal-flow scroll/focus-reachability measurement edge cases require regression-backed investigation, not suppression of genuine failures. See `UI_TARGET_FOLLOWUP.md` and `GENERATION11_PREFLIGHT.md` for the current index.

## UI-011/UI-012 · Reported hero and sidebar defects (7 December 2026)

The landing hero's managed illustration never rendered because `registerStorageProxy` was defined but never mounted; every `/manus-storage/*` request returned the SPA HTML. It is now mounted before the static/SPA handlers, with a designed image fallback and a framed dark-theme treatment. `/app` content started 160px under the fixed sidebar because `margin-left` used `var(--s80)` (80px) against a 240px rail; the shell now derives rail width, collapse width and content offset from one token. See `HERO_SIDEBAR_REPAIR.md` for causes and bounded browser/typecheck/test evidence. Both repairs are scoped to the captured viewports and do not close the full Section15 gate.
