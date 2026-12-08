# Click-audit execution contract

<!--
 Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 mydesignnexus
-->

## What is implemented

`scripts/click-audit.ts` is a real Playwright runner, not an alias to a missing script. It launches Chromium, uses fresh contexts, logs in through the actual UI, visits the 47 route entries in `docs/CONTROL_INVENTORY.md`, discovers the visible controls from the live DOM, and replays only bounded safe actions. It observes:

- API and same-origin requests and response status codes;
- failed requests;
- page errors, `console.error`, and `unhandledrejection`;
- URL/navigation changes;
- visible main-content changes after each action;
- route HTTP status, final path, title, control result, form result, and reason.

The runner writes `audit-results/click-audit.json` and `audit-results/click-audit.md`. These are generated evidence files and are intentionally not checked in by this task.

## Safe defaults

The default is read-only mode:

```bash
pnpm audit:click -- --roles=owner
```

The default base URL is `http://127.0.0.1:3000`. Override it without changing application code:

```bash
AUDIT_BASE_URL=http://127.0.0.1:3000 pnpm audit:click -- --roles=owner,admin
```

The runner does **not** start a second server, does not target external origins, and does not use a third-party browser target. It uses existing demo accounts only to sign in and inspect read-only screens. A run with `--roles=all` executes the six roles sequentially and never holds more than one fresh context at a time (the hard cap is two contexts).

Supported role values are:

```text
owner, admin, member, clientViewer, soloOwner, platformAdmin
```

Use `--output=some-dir` to place generated evidence elsewhere. Use `--full` only after explicit parent approval and fixture credentials are available; without the mutation flag it fails closed before writing:

```bash
CLICK_AUDIT_ALLOW_MUTATIONS=1 pnpm audit:click -- --full --roles=owner,admin --output=audit-results/full
```

The current task deliberately does **not** run mutation mode. It also does not run a performance-heavy read-only pass while the coordinated UI audit/scanner repair queue is active.

## Control result rule

Each discovered control receives one of these states:

- `passed`: the isolated action caused an observed request, navigation, or visible-state change, with no unexpected response status;
- `failed`: the action threw, caused an unexpected same-origin 4xx/5xx, produced a runtime error, or completed with no request/navigation/visible change;
- `not-executed`: the control is unsupported or gated, with an explicit reason in the result.

Unsupported controls are never silently filtered out. The result includes `safeReadOnly: false`, `status: "not-executed"`, and the reason. Examples include external links, logout, destructive/reset/delete/revoke controls, admin/global writes, scan/verify/check-now actions, arbitrary submit buttons, and forms without a bounded fixture-owned handler. A read-only run therefore normally reports `coverageClaim: "partial"`; the runner claims `full` only when all discovered controls are executed and pass, all forms are handled, and there are no runtime issues.

The runner re-navigates to the route before each safe control action. This prevents a menu click, tab switch, or local toggle from changing the DOM index of the next control and makes evidence attributable to one control. A select is changed only when it has a safe alternate option. There is no generic “click every button and hope” branch.

## Full-mode fixture contract

`click-fixtures.ts` provides direct managed-database helpers:

- `createClickFixtures()` creates a generated-prefix workspace and a separate generated-prefix isolation workspace;
- creates hashed-password users for owner, admin, member, client viewer, solo owner, and platform admin roles;
- creates generated-prefix Chai Corner and Tutorly clients;
- creates only the built-in fictional demo origins, scopes, and `demo_key` values;
- creates verified file-token rows scoped to the generated fixture apps;
- creates hashed session tokens; and
- encrypts a fictional test-account password with AES-256-GCM and workspace/app associated data when `MASTER_KEY` is configured.

The helper never addresses seeded workspaces 1 or 2. Cleanup first verifies that the requested workspace IDs are exactly the two generated-prefix workspaces, then deletes only rows carrying those workspace/user IDs (including scans, findings, requests, monitors, shares, outbox, settings, invites/tokens, and sessions) before deleting the generated workspaces/users. A prefix or ownership mismatch fails closed.

Mutation mode is intentionally bounded. The current safe form handlers are limited to fixture-owned add-app, workspace settings, clients, scan/verify surfaces, findings/share-related forms, and invalid/valid form-state preparation. Invalid cases require a visible validation/error state. Valid values are fixture-owned and remain unsubmitted unless a route-specific restore contract exists; this prevents accidental blind submissions. No global admin rule/platform/advisory/watermark write, existing demo-account password change, external email/hook, or existing workspace reset/delete is performed.

Fixture creation is available as an explicit command but is not run by this task:

```bash
CLICK_AUDIT_ALLOW_MUTATIONS=1 pnpm tsx scripts/click-fixtures.ts create
```

## Route and role coverage

The exact 47 route entries and known top-level tabs/menus/dialogs/forms are documented in `docs/CONTROL_INVENTORY.md`. The live runner inventories controls on every route for every selected role, including permission-limited admin routes. A route that redirects to login or renders a forbidden/not-found state is still recorded with final path, HTTP status, and route result; it is not counted as silently skipped.

The six-role matrix is:

| Role | Read-only seed identity | Full-mode fixture identity | Special assertion |
|---|---|---|---|
| Owner | `owner@pixelkatte.demo` | generated owner | workspace/client/settings scope |
| Admin | `admin@pixelkatte.demo` | generated admin | admin workspace actions except owner-only destructive actions |
| Member | `member@pixelkatte.demo` | generated member | standard-scan surface; opt-in checks not assumed |
| Client viewer | `client@chaicorner.demo` | generated viewer | Chai-only scope; cross-client/workspace access must not appear |
| Solo owner | `owner@solo.demo` | generated solo owner | isolation workspace proof |
| Platform admin | `admin@kote.demo` | generated platform admin | admin console surface; global writes gated |

## Expected evidence checklist

Before accepting a run, inspect the generated JSON/Markdown and verify:

1. `routeCount` is exactly 47.
2. Every selected role has a result for every route entry.
3. Every visible control has a result; no control was dropped because it was unsupported.
4. Every `passed` control has request, navigation, or visible-change evidence.
5. Every `not-executed` control has a reason and is classified as unsupported/gated rather than implied pass.
6. There are no unhandled rejections, page errors, console errors, failed requests, or unexpected same-origin 4xx/5xx responses.
7. Mutation-adjacent controls remain unexecuted in read-only mode.
8. The generated report's `coverageClaim` is `partial` unless the strict no-unexecuted/no-unsupported/no-error rule is met.
9. If full mode is approved, cleanup succeeds and its generated prefix/workspace ownership checks are visible in the run log.

## Current status and caveat

The scripts and documentation are implemented and TypeScript checks pass. No fabricated execution result is included. A coordinated parent-agent run is still required to produce the live control counts and exact unexecuted-control list for the current runtime; until that run is authorized, the honest state is “runner ready, runtime execution pending,” not “all controls passed.”
