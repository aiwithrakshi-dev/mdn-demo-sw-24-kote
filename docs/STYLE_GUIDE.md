# Kote living style guide

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

The reusable style guide lives in `client/src/components/kote/StyleGuide.tsx` with its scoped stylesheet in `client/src/components/kote/StyleGuide.css`. The default export is intended to be imported by the existing `/app/design-system` page.

## What is covered

- Active light/dark theme values read from `client/src/styles/tokens.css`, including surface, ink, action, ok, and all five severity tokens.
- Computed foreground/background contrast pairs from `getComputedStyle(document.documentElement)`, refreshed when the root theme class changes. The table includes surface, ink, action, and every severity pair and marks ratios at or above the normal-text AA target.
- Type scale, weights, spacing scale, and radius scale using the shared CSS variables.
- Button primary, outline, ghost, disabled, loading, active-response, hover and keyboard-focus examples.
- Fields at rest, disabled, error and valid states with persistent labels, helper/error text and `aria-describedby`/`aria-invalid` cues.
- Empty, loading and error/recovery cards with local visible actions and a shared Skeleton primitive.
- Radix Tabs and Dialog primitives with visible content changes, focus management and close/acknowledge actions.
- Severity pills and bar for Critical, High, Medium, Low and Info; finding statuses Open, Fixed, Reopened, Accepted risk and False positive; verification states Unverified, Checking, Verified, Expired and Failed.
- Representative KPI, chart, read-only code/evidence, finding row, request log, consent checklist, monitor, badge/share card and simulated pull-request states.
- Static light/dark browser frames for film layout review, explicitly labelled as previews rather than completed media.
- The original fort poster and a link to the landing route as the honest working-screen fallback; no Canvas is created in this working screen.
- Shared `Credit`, `Severity` and `WhatsAppButton` exports, including the required mydesignnexus link and WhatsApp contact.

## Fixture boundary

Every preview is local UI fixture data and is labelled in the rendered surface. No component calls an API, writes workspace data, starts a scan, creates a pull request, or claims a real security result. Consent, copy, monitor and simulated-PR controls only change visible local state so their interaction remains testable without a backend.

## Motion and accessibility

The replay examples use GSAP and the shared `client/src/motion/tokens.ts` durations/eases. They animate only transform, opacity, and SVG stroke; the longest application motion is the shared `lg` duration. `gsap.matchMedia()` renders final values immediately under `prefers-reduced-motion: reduce`. The component uses semantic sections/headings, real buttons and links, table headers/caption, Radix primitives, visible focus rings inherited from the app, persistent form labels, field descriptions, status announcements, and non-colour severity/status shapes and words.

## Integration note

The parent integration should replace the old `DesignSystemPage` body with `<StyleGuide />` and import `StyleGuide` from `./StyleGuide`. The owned component imports its own stylesheet, so no global style or workspace resource file needs to change.

## Validation

Run from the repository root:

```sh
pnpm check
pnpm lint:design
```

The full application acceptance audit remains the parent task's responsibility. This component is intentionally limited to the three owned artifacts and does not implement backend or browser automation behavior.
