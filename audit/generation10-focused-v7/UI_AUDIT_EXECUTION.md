<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Settled UI audit execution

Route resolution: **resolved**. Canonical badge route is /checked/seeded-v1-app-1; populated scan/finding routes require the latest completed scan with strict non-seeded evidence and never fall back to 1. 54 captures; 54 failed captures; 0 not-examined items. This is not a complete Section 15 acceptance: manual screen-reader/expert review, all seven viewports when --quick is used, visual scores, PDF review, and any unsupported route/control remain explicit gaps.

## Route resolution evidence

actualExecutedScannerProof is always false: UI capture metadata is not scanner execution proof.

{
  "status": "resolved",
  "source": "read-only API",
  "notExamined": [],
  "ids": {
    "appId": "1",
    "scanId": "60077",
    "findingId": "60460",
    "scanFinishedAt": "2026-12-04 10:00:37",
    "scanEvidence": {
      "status": "completed",
      "executed": true,
      "seededHistory": false,
      "seedMarker": null
    }
  }
}

## Documented exceptions

### clipping
- Intentional horizontal scrolling is permitted inside tables, CodeMirror, pre/code evidence, and explicit overflow containers.
- Ellipsis is accepted only when the element exposes a title/aria-label or the full value is present in a detail surface.
- The skip link is offscreen until focused by design.

### overlap
- Nested interactive descendants and labels wrapping an input are not double-counted.
- Elements under [inert] are excluded from interactive overlap and touch checks; inert-focus violations are reported separately.
- Sticky/fixed chrome is checked against viewport bounds and content coverage, not treated as an overlap with its own descendants.

### tokens
- 0px, auto, normal, inherit, currentColor, transparent, percentages, and native control values are not spacing-token failures.
- Borders, outlines, icon geometry, and deliberate 6/7/9px radii are not spacing-token checks.
- Line-height is checked against the documented type leading values rather than raw unitless declarations.
- Generated utility CSS, native controls, Radix portals, and CodeMirror internals are reported as exceptions when their stylesheet cannot be mapped to the app token sheet.

### media
- Decorative inline SVG icons without role=img are excluded; informative SVGs still require a visible box and accessible name.
- object-fit: cover media is allowed to differ from its intrinsic aspect ratio.

### performance
- Browsers without Layout Instability or Long Tasks PerformanceObserver support are reported as not-examined, never as a pass.

|Route ID|Screen|State|Viewport|Theme|Overflow|Clip|Overlap|Touch|CLS|Long tasks|Axe|Errors|Credit/contact|
|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---||A-01|/app|populated|390×844|light|false|0|5|6|0.000017882658658921545|2|0|5|true|
|A-01|/app|populated|390×844|dark|false|0|5|6|0.000017882658658921545|1|0|5|true|
|A-01|/app|command-dialog|390×844|light|false|2|0|0|0.000017882658658921545|4|0|5|true|
|A-01|/app|command-dialog|390×844|dark|false|2|0|0|0.000017882658658921545|3|0|5|true|
|A-01|/app|account-menu|390×844|light|false|0|5|6|0.000017882658658921545|4|0|5|true|
|A-01|/app|account-menu|390×844|dark|false|0|5|6|0.000017882658658921545|3|0|5|true|
|A-01|/app|more-sheet|390×844|light|false|1|0|2|0.000017882658658921545|6|0|7|true|
|A-01|/app|more-sheet|390×844|dark|false|1|0|2|0.000017882658658921545|5|0|7|true|
|A-03|/app/apps/1|populated|390×844|light|false|5|5|6|0.31706384130738646|0|0|6|true|
|A-03|/app/apps/1|populated|390×844|dark|false|5|5|6|0.31706384130738646|0|0|6|true|
|A-04|/app/apps/1/verify|populated|390×844|light|false|0|7|3|0.18970430697246587|0|0|7|true|
|A-04|/app/apps/1/verify|populated|390×844|dark|false|0|7|3|0.18970430697246587|0|0|7|true|
|A-05|/app/apps/1/scan|populated|390×844|light|false|1|1|8|0.7874601695319595|0|0|7|true|
|A-05|/app/apps/1/scan|populated|390×844|dark|false|1|1|8|0.7874601695319595|0|0|7|true|
|A-07|/app/scans/60077|populated|390×844|light|false|7|10|8|0.31706384130738646|0|0|6|true|
|A-07|/app/scans/60077|populated|390×844|dark|false|7|10|8|0.31706384130738646|0|0|6|true|
|A-09|/app/findings/60460|populated|390×844|light|false|0|0|2|0.31706384130738646|1|0|6|true|
|A-09|/app/findings/60460|populated|390×844|dark|false|0|0|2|0.31706384130738646|0|0|5|true|
|A-16|/app/design-system|populated|390×844|dark|false|1|0|9|0.24409371204254518|1|0|7|true|
|A-16|/app/design-system|populated|390×844|light|false|1|0|9|0.24409371204254518|1|0|7|true|
|A-01|/app|loading|390×844|dark|false|0|0|2|0.000017882658658921545|0|0|0|true|
|A-01|/app|loading|390×844|light|false|0|0|2|0.000017882658658921545|0|0|0|true|
|A-01|/app|error|390×844|light|false|0|0|2|0.20454254693226015|0|0|3|true|
|A-01|/app|error|390×844|dark|false|0|0|2|0.20454254693226015|0|0|3|true|
|A-01|/app|empty|390×844|dark|false|0|0|6|0.000017882658658921545|0|0|3|true|
|A-01|/app|empty|390×844|light|false|0|0|6|0.000017882658658921545|0|0|3|true|
|A-09|/app/findings/60460|worst-case|390×844|light|false|0|4|2|0.31706384130738646|1|0|7|true|
|A-09|/app/findings/60460|worst-case|390×844|dark|false|0|4|2|0.31706384130738646|1|0|7|true|
|A-01|/app|populated|1440×900|dark|false|0|3|4|0.0003252798826115612|1|0|5|true|
|A-01|/app|populated|1440×900|light|false|0|3|4|0.0003252798826115612|1|0|5|true|
|A-01|/app|command-dialog|1440×900|light|false|2|0|0|0.0003252798826115612|3|0|5|true|
|A-01|/app|command-dialog|1440×900|dark|false|2|0|0|0.0003252798826115612|3|0|5|true|
|A-01|/app|account-menu|1440×900|light|false|0|3|4|0.0003252798826115612|3|0|5|true|
|A-01|/app|account-menu|1440×900|dark|false|0|3|4|0.0003252798826115612|3|0|5|true|
|A-03|/app/apps/1|populated|1440×900|light|false|0|7|7|0.0003252798826115612|0|0|4|true|
|A-03|/app/apps/1|populated|1440×900|dark|false|0|7|7|0.0003252798826115612|0|0|4|true|
|A-04|/app/apps/1/verify|populated|1440×900|light|false|0|2|3|0.0003252798826115612|0|0|4|true|
|A-04|/app/apps/1/verify|populated|1440×900|dark|false|0|2|3|0.0003252798826115612|0|0|4|true|
|A-05|/app/apps/1/scan|populated|1440×900|light|false|0|2|8|0.000607729621123221|0|0|4|true|
|A-05|/app/apps/1/scan|populated|1440×900|dark|false|0|2|8|0.000607729621123221|0|0|4|true|
|A-07|/app/scans/60077|populated|1440×900|light|false|0|6|2|0.0003252798826115612|0|0|4|true|
|A-07|/app/scans/60077|populated|1440×900|dark|false|0|6|2|0.0003252798826115612|0|0|4|true|
|A-09|/app/findings/60460|populated|1440×900|light|false|0|0|3|0.0003252798826115612|1|0|5|true|
|A-09|/app/findings/60460|populated|1440×900|dark|false|0|0|3|0.0003252798826115612|0|0|4|true|
|A-16|/app/design-system|populated|1440×900|light|false|1|0|8|0.0003252798826115612|1|0|6|true|
|A-16|/app/design-system|populated|1440×900|dark|false|1|0|8|0.0003252798826115612|0|0|5|true|
|A-01|/app|loading|1440×900|light|false|0|0|2|0|0|0|0|true|
|A-01|/app|loading|1440×900|dark|false|0|0|2|0.00010228605545106738|0|0|0|true|
|A-01|/app|error|1440×900|light|false|0|0|2|0.0003252798826115612|0|0|3|true|
|A-01|/app|error|1440×900|dark|false|0|0|2|0.0003252798826115612|0|0|3|true|
|A-01|/app|empty|1440×900|light|false|0|0|4|0.0003252798826115612|0|0|3|true|
|A-01|/app|empty|1440×900|dark|false|0|0|4|0.0003252798826115612|0|0|3|true|
|A-09|/app/findings/60460|worst-case|1440×900|light|false|0|0|3|0.0003252798826115612|1|0|6|true|
|A-09|/app/findings/60460|worst-case|1440×900|dark|false|0|0|3|0.0003252798826115612|1|0|6|true|

## Not examined / manual needed

- No runtime not-examined items were recorded in this invocation.

- Manual needed: screen-reader traversal and announcement quality.
- Manual needed: expert visual score review (layout, hierarchy, copy, motion).
- Manual needed: 200% zoom, 320px reflow, and text-spacing override.
- Manual needed: low-end Android / slow-4G interaction review.
- Manual needed: tagged PDF reading order and page-break review.

## Coverage honesty

This runner preserves overflow, outside-viewport, touch-target, axe, credit/contact, API-error, placeholder, and redaction checks. It additionally measures clipping, interactive overlap, sticky/fixed offscreen constraints, inert focus, token-backed spacing/type/color declarations, alignment, media boxes, focus style coverage, reduced-motion behavior, CLS, and long tasks. It does not claim screen-reader expertise, a complete 15/15 pass, or scanner execution merely because a populated API response renders.
