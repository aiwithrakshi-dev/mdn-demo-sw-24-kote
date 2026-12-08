<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Focused UI audit v2 — actual results

Run completed on 4 December 2026. `audit/settled-focused-v2/ui-results.json` records 62 captures and 20 failing cases. This is a focused development audit, not the full Section 15 acceptance matrix. The run overlapped frontend repairs; early phone detail-page captures reflect the old missing route parameter registration, while later desktop captures show the new routing. It must not be treated as one immutable passing build.

## Confirmed defects and repairs on disk

- **Critical — detail routes:** `/app/*` did not register `:id`, so `useParams()` returned no ID and app/finding queries stayed disabled. Explicit app, scan and finding route families now provide the parameter. Later v2 requests reached the actual finding endpoint, but affected phone cases require recapture.
- **High — More sheet:** axe reported `aria-hidden-focus` on the background shell. The background is now inert while the portal sheet is open; the sheet retains its Radix trap, Escape handling and explicit return focus. Keyboard behavior still needs execution evidence.
- **High — scrollable admin regions:** tables were not keyboard reachable. Regions now have names, `tabIndex=0` and visible focus rings.
- **High — CodeMirror:** its internal textbox had no accessible name. Read-only content now has a name and `aria-readonly`; fixes reuse the viewer.
- **High — style-guide semantics:** the severity bar had an unsupported aria-label on a generic div. It now uses `role=img` with its accessible name.
- **Critical/Medium — style-guide geometry and controls:** token table grid children exceeded the phone width; shared starter button size utilities resolved to incorrect heights after token-scale replacement. Containers now shrink correctly and scroll where intentional; shared Buttons use explicit token-backed states and allowed 32/40/48 heights, with 48px phone targets.

The third focused run is executing against these repairs. No issue is marked verified fixed until the affected capture and runtime checks pass. Full seven-viewports × two-themes coverage, complete dialogs/states, computed design checks, expert scores, screen-reader passes and performance acceptance remain outstanding. No visual baselines are locked and no film audit gate is set.
