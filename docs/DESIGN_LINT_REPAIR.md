# Design lint repair

/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */

## Scope

This repair covers the authorized UI starter surface, film styling/tokens/scenes, and `scripts/lint-design.mjs`. Existing changes outside that scope were left untouched. Film rendering was not generated or changed beyond source styling/token contracts.

## Changes made

- Retokenized retained UI starter arbitrary literal scales to the existing Tailwind/design-system scales. Token-backed Radix values remain accepted only when they reference `var(--...)`.
- Removed only UI starter modules with no importers anywhere in `client/src`: `alert-dialog`, `button-group`, `chart`, `empty`, `input-group`, `item`, `kbd`, `navigation-menu`, `sonner`, and `spinner`. Reachable UI modules and all hooks remain present.
- Imported `client/src/styles/tokens.css` followed by the new `film/src/tokens.css` into `film/src/styles.css`, retained the exact 1920×1080 film geometry, and moved film typography into explicit `--film-font-*` parameters. The prescribed pale circle accents and deep-teal badge remain explicit film accents; shared palette variables are used everywhere else.
- Replaced the duplicate film credit object with a re-export of `shared/credits.ts`. No WhatsApp consumer adaptation was needed because `scenes.tsx` does not consume that field.
- Routed film GSAP duration, transform-offset, and scale values through `FILM.motion` while preserving the existing timing/scaling behavior.
- Strengthened `scripts/lint-design.mjs` to inspect actual source, recognize only the authoritative token files, reject raw colors/arbitrary literal scales/pixel font sizes, and check film GSAP numeric literals. It does not skip files based on reachability or suppress reachable source errors.

## Verification

- `pnpm exec tsc --noEmit`: **passed**.
- `node scripts/lint-design.mjs`: **ran against the current tree and exited 1 with 22 verified violations**. The remaining violations are all in parent-owned files and were not modified in this scoped task:
  - `client/src/components/AIChatBox.tsx`: 3 arbitrary scales.
  - `client/src/components/DashboardLayoutSkeleton.tsx`: 1 arbitrary scale.
  - `client/src/components/ManusDialog.tsx`: 8 raw colors and 9 arbitrary scales.
  - `client/src/components/Map.tsx`: 1 arbitrary scale.

The complete machine-readable result is `audit/design-lint.json`. This report intentionally records the non-zero lint result rather than claiming a clean lint run.
