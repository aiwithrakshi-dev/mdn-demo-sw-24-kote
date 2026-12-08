<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# More-sheet zero-reset repair

## Confirmed failure, not an audit exemption

Preserved focused V9 has two `fixed-dialog-offscreen` records in the phone More-sheet state. Its real screenshot does not show the opened sheet. The independent read-only browser diagnosis in `audit/generation11-more-sheet-diagnosis.json` confirmed the open fixed dialog at y2871.390625px, with a540.5pxheight, and a0×0fixed backdrop. Both had no transform. This was a product positioning defect, not intentional fixed navigation or cumulative performance noise.

The `SheetContent` bottom variant declares `inset-x-0 bottom-0`; its overlay declares `inset-0`. Actual emitted CSS lacked those utilities. `tailwind.config.ts` replaced the spacing map with the specified nonzero4–80tokens but omitted zero, disabling neutral inset/reset utilities. The repair adds `0:'0px'` while preserving every nonzero token and value. Zero is a layout reset, not a new spacing increment. Both themes, credit/contact wording, Radix semantics, inert background and role behavior remain intact.

## Actual bounded runtime evidence

`node scripts/more-sheet-runtime-audit.mjs --out=audit/generation11-more-sheet-v1` completed **29 passed, 0 failed**. It uses390×844 and360×740, light/dark, reduced motion. Each case checks login status, sheet within viewport, full-viewport backdrop, background inertness and initial focus containment, twelve forward plus twelve backward Tab presses, visible full credit/destination/contact, and Escape with focus returned to the More trigger. The final check records0pageJavaScripterrors. Four viewport screenshots and exact measured boxes are retained. Normal auth session login/logout writes occurred; no scanner, worker, fixture, role mutation or other product mutation was performed.

This is not a new configured Vitest total, expert score, complete keyboard audit, all-viewports/all-routes pass or production performance result. V9 stays50captures/47failed; V10 stays4/4failed with its target fix verified. Because zero utilities are shared, the separately versioned affected V11 capture must be read for any remaining failures. All13deployed acceptance clauses and Sections15/16 remain open; no final film is authorized by this narrow regression.

## Actual final close-icon and click follow-up

Native visual review and a second browser trace found that the template `size-4` class now meant4pxunder the deliberately replaced token scale. The close target itself was48×48within the viewport, but its icon was only4×4. The shared sheet now uses the specified16pxLucide icon at1.5stroke; a narrow More-sheet rule centers it and insets the control with `--s16`.

Fresh `audit/generation11-more-sheet-v2` passed **37/37**,0pageerrors, at360/390both themes. It retains the previous geometry/inert/focus/credit/Escape checks and adds exact16×16icon geometry, in-viewport44px-or-larger close target, a real close-button click and focus return, then a fresh reopen/Escape cycle. This is a new bounded result, not a relabeling of29/29or an addition to the configured112tests.

Shared-zero affected V11 completed **30captures,26failed,0not-examined** before this final icon/centering follow-up. It reports0offscreen-fixed/undersized-target/overflow/clipping/axe/APIerrors, but retains64overlap pairs,12floating-coverage records and color/development-performance flags. No full audit or expert score is inferred.
