<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Shared UI contract repair

This is a source-level shared-component repair, not a per-screen acceptance claim. It addresses genuine findings from `audit/generation10-focused-v7/ui-results.json` while leaving known harness artifacts and unrelated runtime behavior unchanged.

## Changes

- `client/src/components/kote/workspace.css`
  - `.workspace-inline-link, .workspace-icon-link`: desktop minimum target height uses `var(--s24)`; at `max-width: 720px`, links use a 44px minimum height, and `.workspace-icon-link` also uses a 44px minimum width. This covers the 19px inline actions (`Add app`, `View all findings`, `Manage proof`, `Run another scan`, `Open badge`, and similar) and the 32×32 `Open all activity` control.
  - `.workspace-report-filters select` and `.workspace-inline-form .workspace-field select`: phone controls use a 44px height/minimum height. The latter is the scoped share-expiry control in `SharePanel`, not a global `select` rule.
  - `.workspace-profile-option input, .workspace-consent-option input`: native checkboxes are fixed at the existing 16px geometry with `flex: 0 0 var(--s16)`, so a flex row cannot shrink them to the observed 6.89px while the associated label/card remains the hit area.
  - `.workspace-finding-row > div > span` and `.workspace-finding-row > div > small`: explanation and rule/location text now wraps with `overflow-wrap: anywhere`; no fixed row height or hidden overflow is introduced.
  - `.workspace-app-origin` and `.workspace-origin-strip .mono`: origins wrap instead of being silently ellipsized without a full-value affordance.
- `client/src/components/kote/StyleGuide.css`
  - `.styleguide-consent input` gets the same flex-stable 16px geometry. Existing actual StyleGuide buttons already have the shared 48px phone rules; the 16px `Pause fixture monitor` label is intentionally `sr-only`, not a missing visual target.
- `client/src/pages/audit-fixes.css`
  - `.workspace-shell .credit a, .styleguide-page .credit a`: scoped shared-credit links get a desktop `var(--s24)` minimum height and a phone 44px minimum height. Credit text and links remain present.

## Evidence and boundaries

The focused report records 54/54 capture failures, but that is not independent product-bug count or acceptance. It records no page overflow and no axe findings. The source-level genuine defects addressed here are the undersized shared links/controls, flex-shrunk consent checkboxes, and the finding/origin truncation rules above.

Not changed: fixed/sticky navigation coverage and overlap records, `sr-only` and command-dialog clipping, inactive Sonner/CodeMirror declarations, negative spacing values from `sr-only`, runtime/API/DB/app behavior, tokens, audit thresholds, skip logic, and credit content. No JS/TSX was edited.

## Verification still required

A browser rerun by the UI harness is required at the affected phone and desktop states, in both themes, to verify computed boxes and content flow. It should specifically recheck:

1. `/app` overview and empty/populated states: inline links, `Open all activity`, and both credit/contact links.
2. `/app/apps/1` and `/app/apps/1/scan`: action links, consent checkboxes, wrapped origin/path content, and row heights.
3. `/app/scans/60077`: all three report-filter selects and finding rows with long paths.
4. `/app/design-system`: actual icon/row buttons, labeled consent checkboxes, and the intentional hidden monitor label exception.
5. SharePanel states containing `Expires after`: the select should be 44px high on phone.

This task did not run a browser, HTTP server, runtime probe, build, or visual pass; therefore no post-change visual or acceptance result is asserted here.


### Additional mapped links

The same contract also covers `.workspace-empty-compact a` (the unclassed `Start with an app` link), `.workspace-shell .text-link` (the scan setup code-of-conduct link), and `.styleguide-text-link, .styleguide-inline-link` (StyleGuide hero/chapter links). Their desktop minimum is `var(--s24)` and their phone minimum is 44px.
