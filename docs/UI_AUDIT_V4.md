<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Focused UI audit v4

This development retest captured16 route/state/viewport/theme combinations and found6 failures. It is not the full Section15 capture or expert-review matrix.

## Observed result

The finding detail's phone breadcrumb and SQL-tab target defects cleared. The style-guide evidence-card overflow and focus-demo sizing cleared. No page overflow, out-of-viewport geometry or undersized phone touch target remained in these16 captures.

Four app-overview captures still returned404 for `/api/v1/badges/app-1`. The database's canonical slug is `seeded-v1-app-1`, with a unique app_id constraint. The old fallback's INSERT IGNORE could not create a second badge and then looked up the wrong slug. The repair adds a workspace/client-scoped `/apps/:appId/badge` lookup, reuses the actual stored slug, creates missing badges only for owner/admin with a random public slug, and removes public numeric-ID auto-creation. The frontend now requests the app-scoped endpoint. The old loaded backend requires a coordinated restart before this repair can be verified.

Two phone style-guide captures reported axe `scrollable-region-focusable` on the read-only code `<pre>`. The code region now has tabIndex0, a descriptive accessible name and the token focus ring, allowing keyboard scrolling rather than concealing overflow.

TypeScript, design lint and the source-only credit guard passed after these edits. A new settled browser retest has not yet passed. Full route/dialog/state coverage at all seven viewports, computed token checks, manual keyboard/screen-reader passes, performance measurements, independent expert scores and locked visual baselines remain outstanding. No full accessibility or design-conformance claim is made.
