<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# UI harness measurement V9

## Scope and safety

This V9 change is limited to [`scripts/ui-audit.mjs`](../scripts/ui-audit.mjs) and this new report. No product source, database, server process, build output, Git state, or resource-identity-runtime audit was changed. No route audit was rerun, and this report does **not** claim a Section 15 acceptance pass.

The preserved baseline supplied for this work remains `audit/generation11-focused-v8/ui-results.json`: **50/50 captures failed, 0 not-examined, overflow 0, axe violations 0**. The earlier v7 result remains preserved at **54/54 failed**. Those historical artifacts were not overwritten.

The v7/v8 count difference is an intentional route-scope difference, not a state-capture regression. The exact v7-only keys are the four populated captures for **A-04 `/app/apps/1/verify`**: 390×844 light, 390×844 dark, 1440×900 light, and 1440×900 dark. The v8 run selected six routes and excluded A-04; all 50 v8 keys match keys in v7. Neither preserved run contains a `share-dialog` state, so no four-capture share-dialog overlay was silently omitted. Counts must not be presented as an equal-scope improvement; measurement semantics also changed in V9.

## Measurement changes

### 1. Painted color fidelity

The previous color check inspected literal declarations across stylesheets, including inactive Sonner and CodeMirror rules. V9 instead examines visible rendered nodes and their computed painted properties: text color, non-transparent background, active borders, active outlines, and non-none box shadows. For each property it records the active inline or selector-matched declaration and traces `var(--token)` references against the computed root token set. Computed values equal to approved token colors are accepted; source-variable declarations are accepted; declarations that are not painted are not examined. Sonner and CodeMirror selector-only noise is not treated as an app color mismatch when it is not an app-painted source declaration.

A genuine painted literal remains strict: the browser-serialized fixture with `style="color:red"` produces a computed `rgb(255, 0, 0)` mismatch. The harness therefore does not weaken the threshold by accepting arbitrary literal red.

### 2. Structural collision, coverage, and focus obstruction

Pairwise interactive overlap now requires hit-test evidence that one or both controls are actually obscured in the intersection, rather than counting ordinary geometry from fixed navigation over normal-flow content. Floating-layer coverage is limited to visible interactive targets that are hit-test obscured. The check does not blanket-exempt fixed layers, dialogs, or modals: a real covered target still fails.

The active/last-focused control is checked separately. If every sampled point of that visible control is covered by another layer, V9 reports `FOCUSED_CONTROL_OBSCURED`. This preserves a failure for a genuinely unreachable focused control even when no pairwise interactive overlap happens to be reported.

Sticky geometry is classified separately. A sticky element that partially extends beyond the viewport while intersecting it is recorded in `offscreenIntentional` with the reason `sticky-partially-extends; scroll can reveal remaining content`; it is not converted into a failure merely because its content continues below the viewport. A fixed layer that is outside the viewport remains in `offscreenFixed`, with fixed dialog classification retained where applicable. The harness still fails genuinely offscreen fixed dialogs/layers.

Before each capture, the page is explicitly returned to `(0, 0)` and allowed 120 ms to settle. The mobile More-sheet state receives a 400 ms open/settle interval before measurement. This diagnoses harness scroll/timing as far as the bounded fixture permits without suppressing a product defect.

### 3. Negative spacing provenance

A negative computed spacing value is accepted only when the active declaration source contains an approved custom-property expression, such as `calc(-1 * var(--s16))`, and the referenced variable exists in the approved token set. A literal negative value is not accepted. Non-token `3px` remains a mismatch, as does any other spacing value that is not an approved positive token or a traced negative token expression.

## Browser-serialized regression fixtures

The finite measurement fixture now covers the requested genuine failures and the prior assistive/focus behavior:

| Fixture | Expected result |
|---|---|
| Painted `color:red` declaration | Color mismatch remains present |
| `padding:3px` | Non-token spacing mismatch remains present |
| Two overlapping positioned buttons | Hit-tested interactive overlap remains present |
| Fixed layer covering a focused button | `obscuredFocus` remains present |
| Visible clipped text | Clipping mismatch remains present |
| Undersized orphan checkbox | Touch-target mismatch remains present |
| Label-associated checkbox | Effective label hit area is accepted |
| Wholly clipped noninteractive assistive text | Not reported as visible clipping |
| Loading marker, then removal | Loading state is reported honestly |
| Initial focus and restored focus | Measurement restores the original focus state |

The final serialized fixture run reported **14 assertions passed**. The legacy provenance run reported **7 assertions passed**.

## Verification results

The required finite checks were run once after the final script correction:

```text
node --check scripts/ui-audit.mjs
  PASS

node scripts/ui-audit.mjs --unit
  PASS — 7 UI audit unit fixtures

node scripts/ui-audit.mjs --measure-unit
  PASS — 14 browser-serialized UI measurement fixtures
```

No `--quick`, full matrix, route-filtered, state, stress, or whole-route audit was run for this bounded change.

## Remaining real product issue

The preserved V8 evidence shows the mobile `/app` More sheet in both light and dark 390×844 captures as a visible `position: fixed` element with a box at approximately `top=2871.39` and `bottom=3362.89`, entirely below the viewport. This appeared after the populated/full-page capture sequence. V9 now resets scroll before measurement and waits longer after opening the sheet, but no route audit was rerun under the user’s scope restriction. Therefore this issue remains **unresolved/not suppressed**: if the fixed sheet still serializes at that offscreen position under a bounded rerun, it is a product defect (or a product transition/containing-block defect), not an accepted sticky overflow. The historical V8 capture also recorded two phone-target findings in the More-sheet state; those remain historical evidence until a permitted route capture distinguishes them from the offscreen state.

Other V8 counts and findings remain historical and are not reclassified by this report. In particular, reduced overlap/color counts must not be inferred without a new route audit. The new measurement logic is validated by harness fixtures only.

## Coverage honesty

This report documents measurement fidelity improvements, not application acceptance. Screen-reader traversal, expert visual review, 200% zoom/320 px reflow and text-spacing overrides, low-end Android/slow-4G behavior, tagged PDF review, complete route/state coverage, resource-identity-runtime evidence, scanner execution proof, and Section 15 remain outside this invocation.
