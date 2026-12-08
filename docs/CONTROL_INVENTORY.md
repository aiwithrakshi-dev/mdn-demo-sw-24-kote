# Kote control inventory

<!--
 Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 mydesignnexus
-->

## Scope and counting rule

This is the source inventory for `scripts/click-audit.ts`. It contains **47 UI route entries**: the public pages and built-in fictional demo targets, the authenticated workspace screens, and the platform-admin screens. `/app/settings` is the default workspace-settings view, so `/app/settings/workspace` and the workspace-switch subview are not counted as separate route entries. `/admin/*` entries are inventory entries even when the logged-in role is not permitted to see them; a permission-limited result is evidence, not an omitted route.

The runner does not infer “all pass” from the list below. On every run it discovers the visible DOM controls on each route, records each control with a stable route/role/kind/DOM index, and writes the exact result to `audit-results/click-audit.json` and `audit-results/click-audit.md`. A control is `passed` only when the isolated action produces at least one observed navigation, API/network request, or visible-state change. A control is `not-executed` when it is unsupported or gated; a `failed` result is never converted to pass.

## Route inventory (47 entries)

| ID | Route | Surface / expected control families | Roles exercised |
|---|---|---|---|
| P-01 | `/` | Landing navigation, hero CTAs, film/play anchor, FAQ/contact links, theme/3D fallback controls | public |
| P-02 | `/rules` | Rule catalogue links, filters/search if rendered, public footer/contact | public |
| P-03 | `/scanner` | Scanner limits/help links, concern-report form (not submitted in read-only mode), public footer/contact | public |
| P-04 | `/guides` | Chapter/video controls, chapter links, transcript/help links, public footer/contact | public |
| P-05 | `/privacy` | In-page links, public footer/contact | public |
| P-06 | `/terms` | In-page links, public footer/contact | public |
| P-07 | `/checked/app-1` | Public badge/check page links and footer; read-only seed slug | public |
| P-08 | `/r/fixture-token-not-real` | Invalid/expired share-report state and public footer; no token mutation | public |
| P-09 | `/login` | Auth fields, password visibility, forgot/signup/how-scanning links, demo-account chips, submit is form-gated | public |
| P-10 | `/signup` | Signup fields, password visibility/checklist, login/how-scanning links, submit is form-gated | public |
| P-11 | `/forgot-password` | Email field, submit is form-gated, auth navigation | public |
| P-12 | `/reset-password/fixture-token-not-real` | Invalid reset-token state, password fields if rendered; no token submission | public |
| P-13 | `/invite/fixture-token-not-real` | Invalid invite-token state, invite fields if rendered; no acceptance submission | public |
| D-01 | `/demo-apps/chai-corner/` | Built-in fictional app navigation and read-only links; never treated as an external target | public/demo |
| D-02 | `/demo-apps/tutorly/` | Built-in fictional app navigation and read-only links; never treated as an external target | public/demo |
| A-01 | `/app` | Sidebar/bottom navigation, workspace switcher, command menu, alerts, account menu, demo-banner dismissal, app cards/actions | owner/admin/member/client viewer/solo owner |
| A-02 | `/app/apps/new` | App registration fields, builder select, client select, submit; no arbitrary submission in read-only mode | owner/admin/member/solo owner |
| A-03 | `/app/apps/1` | App detail tabs/filters, scan/verify/badge/share/report actions, copy/download controls | owner/admin/member/client viewer/solo owner |
| A-04 | `/app/apps/1/verify` | Verification method choices, copy controls, check-now action; check is mutation/remote-action gated | owner/admin/member/solo owner |
| A-05 | `/app/apps/1/scan` | Profile choices, ownership/Supabase/two-account/keep-consent checkboxes, policy/test-account fields, start/cancel actions | owner/admin/member/solo owner |
| A-06 | `/app/apps/1/compare` | From/to scan selects, comparison filters, report navigation | owner/admin/member/client viewer/solo owner |
| A-07 | `/app/scans/1` | Progress/report tabs, finding rows, status/fix/download/share controls | owner/admin/member/client viewer/solo owner |
| A-08 | `/app/scans/1/requests` | Request-log filters, rows, report/back links | owner/admin/member/client viewer/solo owner |
| A-09 | `/app/findings/1` | Finding status controls, reason/expiry fields, fix tabs, copy/download/recheck/share controls | owner/admin/member/client viewer/solo owner |
| A-10 | `/app/findings` | Search, severity/category/status filters, finding row links and actions | owner/admin/member/client viewer/solo owner |
| A-11 | `/app/fixes` | Fix history filters, prompt/SQL/config/patch tabs, copy/download/simulated controls | owner/admin/member/client viewer/solo owner |
| A-12 | `/app/monitors` | App/cadence/check selectors, monitor create/toggle controls, alert links | owner/admin/solo owner |
| A-13 | `/app/alerts` | Alert filters, read/open actions, finding/report links | owner/admin/member/client viewer/solo owner |
| A-14 | `/app/clients` | Client create form, client row actions, invite/share controls, viewer-limited state | owner/admin/solo owner |
| A-15 | `/app/activity` | Activity filters, audit row/resource links, pagination if rendered | owner/admin/member/client viewer/solo owner |
| A-16 | `/app/design-system` | Theme switch, tabs, dialog open/close/acknowledge, replay, fixture toggles, copy controls, consent fixture | owner/admin/member/client viewer/solo owner |
| A-17 | `/app/about` | About/help links, credit/contact controls | owner/admin/member/client viewer/solo owner |
| A-18 | `/app/settings` | Workspace identity/retention/notification controls; save and export/delete states | owner/admin/solo owner |
| A-19 | `/app/settings/team` | Member list, invite form, role/viewer controls | owner/admin/solo owner |
| A-20 | `/app/settings/notifications` | Notification controls and save state | owner/admin/solo owner |
| A-21 | `/app/settings/integrations` | Simulated integration controls and explanatory states | owner/admin/solo owner |
| A-22 | `/app/settings/data` | Retention/export/reset/delete controls; destructive controls never auto-run | owner/admin/solo owner |
| A-23 | `/app/settings/account` | Account/password fields, theme/session controls; password submit is gated | owner/admin/member/client viewer/solo owner |
| M-01 | `/admin` | Admin overview links, queue/system cards | platform admin; permission-limited for other roles |
| M-02 | `/admin/rules` | Rule filters/editor/enable/severity controls; global writes are never run by default | platform admin |
| M-03 | `/admin/platforms` | Platform fingerprint controls; global writes are never run by default | platform admin |
| M-04 | `/admin/vuln-data` | Advisory list/refresh controls; global refresh is never run by default | platform admin |
| M-05 | `/admin/abuse` | Abuse-report filters/status controls; no global status write by default | platform admin |
| M-06 | `/admin/demo-apps` | Fictional Chai/Tutorly issue toggles/reset controls; only owned fixture in full mode | platform admin |
| M-07 | `/admin/workspaces` | Workspace list/detail controls; existing workspace reset/delete is never run | platform admin |
| M-08 | `/admin/watermark` | Watermark settings/editor; global write is never run | platform admin |
| M-09 | `/admin/system` | Queue/job/outbox read-only tables and refresh controls | platform admin |

### Auxiliary server endpoints (covered separately, not counted in the 47 UI entries)

`/humans.txt` is a static text endpoint with no browser controls. `/badge/:slug.svg` is a static SVG endpoint and is covered by the public badge/check-page assertions; it is not a navigable UI screen. Keeping these two non-UI endpoints separate is what makes the UI route count exactly 47 without dropping their required coverage.

## Roles and context policy

The six role identities are the seeded demo roles in read-only mode and generated, isolated QA roles in full mode:

| Role | Seed read-only account | Full-mode fixture | Expected scope |
|---|---|---|---|
| Owner | `owner@pixelkatte.demo` | generated owner in generated QA workspace | workspace/team/client/settings; all owner actions only in owned fixture |
| Admin | `admin@pixelkatte.demo` | generated admin in generated QA workspace | workspace management except owner-only destructive operations |
| Member | `member@pixelkatte.demo` | generated member in generated QA workspace | add/verify/standard-scan/fix/report surface; opt-in consent is not assumed |
| Client viewer | `client@chaicorner.demo` | generated viewer tied only to generated Chai client | Chai client rows/findings/reports only; no cross-client/workspace access |
| Solo owner | `owner@solo.demo` | generated owner in generated isolation workspace | proves workspace isolation without touching workspace 2 |
| Platform admin | `admin@kote.demo` | generated platform admin with fixture membership | platform surfaces; no ordinary workspace mutation in read-only mode |

The runner uses fresh browser contexts and processes roles sequentially; it never creates more than two contexts. Existing seeded accounts are used only for login/read-only inspection. It never resets, deletes, renames, or changes workspaces 1 or 2 and never changes an existing demo-account password.

## Top-level tabs, menus, dialogs, and state controls

The runtime inventory discovers these from the actual DOM instead of assuming they exist. The following are the known module-level surfaces from the current UI code:

- **Shell navigation:** collapsible sidebar (`Collapse sidebar` / `Expand sidebar`), mobile navigation (`Open navigation` / `Close navigation`), workspace switcher, sidebar links (Apps, Findings, Fixes, Monitors, Clients, Activity, Settings, About Kote), bottom-bar More, notification link, New scan link, dismissible Demo workspace banner, and account menu (Account settings, Log out).
- **Command dialog:** `Open command menu`, `Go to a workspace view`, search input, command links (Apps, Findings, Alerts, New scan, Admin console, Rules, Platforms where role permits), `Close command menu`, Escape/focus-return behavior.
- **Style guide tabs/dialog:** `Summary`, `Evidence`, `History`; `Open fixture dialog`; `Close`; `Acknowledge`; `Switch to light theme` / `Switch to dark theme`; replay chart; status/verification selection; fixture monitor switch; copy finding/share controls; consent checkboxes and visible consent response; simulated patch preparation.
- **Report/resource tabs and filters:** severity/category/status selectors, request-log filters, compare from/to selectors, fix-tab controls, finding status/reason/expiry controls, copy/download controls, and row links. Any control that writes status, queues a scan, creates/revokes a share link, or changes global rules is explicitly gated.
- **Forms/state controls:** auth forms; add-app; verify; scan profile and consent checklist; client create; monitor create; team invite; workspace settings; account/password; notifications; data export/reset/delete; public concern report; share-link form; admin rule/platform/advisory/abuse/demo-app/watermark controls.

## Result semantics for unsupported and unexecuted controls

Unsupported controls are not omitted. They are present in the JSON/Markdown result with `status: "not-executed"`, `safeReadOnly: false`, and a reason such as:

- `External target is not clicked by this runner.`
- `Mutation/control is mutation-adjacent and is gated to full fixture mode.`
- `No bounded read-only handler; not submitted or blindly activated.`
- `No bounded fixture-owned form handler for this route.`

A route or role may therefore have a mixture of `passed`, `failed`, and `not-executed` controls. The report can claim `coverageClaim: "full"` only when there are no failures, no runtime issues, no unsupported controls, and no not-executed controls. A normal read-only run is expected to produce a **partial** claim because mutation controls are deliberately not executed.

## Current execution state

This inventory was created before an audit run was authorized against the current port-3000 runtime. No fabricated all-pass result is included in the repository. Until the parent agent explicitly coordinates the read-only run, the exact runtime count of visible controls and the exact control-level unexecuted set remain pending; the runner will write those counts from the live DOM, not from this document.
