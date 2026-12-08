<!--
  Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
  mydesignnexus
-->
# Workspace shell accessibility repair

Date: 4 December 2026

This note records the shell-only repair in `brand.tsx`, `WorkspaceShell.tsx`, `workspace.css`, and `index.css`. It does not claim a browser, Playwright, or axe run; the parent agent owns that audit.

## Implemented

- The normal `Credit` component renders the complete `CREDIT.line` wording from `shared/credits.ts` and the complete WhatsApp contact label and number from `CREDIT.contact`. The URL is a real link with `target="_blank"` and `rel="noopener noreferrer"`.
- The expanded workspace sidebar uses the full credit. The collapsed sidebar uses a visible, keyboard-focusable info icon that opens an accessible Radix Popover containing the full credit and contact text. The contact icon variant remains visible; no collapsed-sidebar rule hides the credit or contact as a whole.
- Phone layouts retain the full credit/contact block in the mobile shell footer, including the phone More/settings destination. The WhatsApp link remains sourced from `CREDIT.contact.link`.
- The workspace switcher is now a real link to `/app/settings/workspaces`, leaving the parent settings/workspace implementation free to provide the actual switching operation.
- The command menu now uses the existing Radix Dialog primitive. Dialog focus moves to the search field, remains trapped while open, closes through Escape/close/outside interactions, and restores focus to the element that opened it.
- The account menu has `role="menu"`/`role="menuitem"` semantics and supports Arrow Up/Down, Home, End, and Escape. Opening focuses the first action; Escape and close actions return focus to the account trigger.
- The notification control has an explicit accessible label and title. The role calculation prefers `me.user.role`, preserving the existing role helpers and exports.
- Severity pills now use `var(--surface)` in the global rule, so public and workspace surfaces share the contrast-safe background rather than relying on a workspace-only late override.

## Verification

- `npm run lint:design` — **passed** (`0 design violations`; report written by the repository script to `audit/design-lint.json`).
- `npm run check:credits` — **passed** (`sourceFilesChecked: 192`, `missing: []`).
- `npm run check` — **blocked by an existing unrelated server error**: `server/kote/resources.ts:476:10`, `Cannot find name 'sameRequestOrigin'`. The check did not report a client-shell TypeScript error before stopping.
- Browser, Playwright, axe, responsive viewport, and screen-reader validation — **not run in this subtask**. The parent agent owns the browser audit; this note intentionally makes no automated accessibility compliance claim.

## Remaining / parent-owned validation

1. Run the browser audit across the collapsed and expanded shell, loading/auth states, light/dark themes, keyboard flows, phone More/settings, command dialog, and account menu.
2. Confirm the parent settings module implements `/app/settings/workspaces` as the real workspace switcher and that the route remains permission-correct.
3. Resolve the unrelated `sameRequestOrigin` TypeScript error, then rerun the repository-wide type check.
4. Check any visual or focus-order findings from the parent Playwright pass before closing the shell audit.
