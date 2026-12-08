<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Kote screen inventory

This is the Section 15 inventory for the current Kote UI. Route IDs are stable finding references (`P-*` public/auth, `D-*` demo-app auxiliary targets, `A-*` authenticated workspace, `M-*` platform admin). The route list is cross-referenced to the authoritative Section 15.1/15.2/15.3 requirements in [`docs/SPECIFICATION.md`](SPECIFICATION.md) and the existing master control list in [`docs/CONTROL_INVENTORY.md`](CONTROL_INVENTORY.md). It is an inventory, not a claim that every item has passed.

## Coverage contract and state vocabulary

Every route is expected to have these state records where the implementation can render them: **loading**, **empty**, **error**, **populated**, **long content**, and **permission-limited**. `N/A` means the state is not meaningful for that surface; `not-examined` means the route or state was not safely rendered and must not be counted as a pass. `actual-live` means a populated workspace capture is read-only and selected from the latest completed scan whose API evidence says `executed: true` and `seededHistory: false`; it is not scanner-execution proof. `seeded-history` is historical fixture data and must never be used as populated actual-scan evidence.

The UI runner writes this provenance into **every capture**: `routeId`, `state`, `source`, resolved app/scan/finding IDs, strict seeded-history decision, `actualExecuted`, and `actualExecutedScannerProof: false`. The canonical badge page is `/checked/seeded-v1-app-1`. There is no fallback to `/app/scans/1` or `/app/findings/1` when strict actual route resolution cannot find a completed live scan/finding.

## Authoritative route inventory

| ID | Route | Role(s) | States to render | Main roles / landmarks | Notes |
|---|---|---|---|---|---|
| P-01 | `/` | public | populated, long content, reduced motion | `main`, navigation, film section, footer | Landing page and film boundary. |
| P-02 | `/rules` | public | populated, long content | `main`, headings, rule cards | Rule catalogue. |
| P-03 | `/scanner` | public | populated, long content | `main`, form/CTA regions | Scanner explanation and CTA. |
| P-04 | `/guides` | public | populated, long content, media fallback | `main`, guide navigation, film clips | Guide and clip surfaces. |
| P-05 | `/privacy` | public | populated, long content | `main`, headings | Privacy page. |
| P-06 | `/terms` | public | populated, long content | `main`, headings | Terms page. |
| P-07 | `/checked/seeded-v1-app-1` | public | populated, stale/issues/checked badge state | `main`, status text, footer credit | Canonical seeded badge slug; not actual scan proof. |
| P-08 | `/r/fixture-token-not-real` | public | error/expired-or-invalid | `main`, `alert` | Invalid share token; no password submission. |
| P-09 | `/login` | public | empty, error, populated, permission-limited | `main`, form, `alert`, `status` | Login and demo-account selector. |
| P-10 | `/signup` | public | empty, error, populated | `main`, form, `alert`, `status` | Signup form. |
| P-11 | `/forgot-password` | public | empty, error, populated | `main`, form, `alert`, `status` | Request-reset form. |
| P-12 | `/reset-password/fixture-token-not-real` | public | error/invalid, empty | `main`, form, `alert` | Invalid token fixture; no submit. |
| P-13 | `/invite/fixture-token-not-real` | public | error/invalid, empty | `main`, form, `alert` | Invalid invite fixture; no submit. |
| D-01 | `/demo-apps/chai-corner/` | public/demo auxiliary target | populated, long content, error | `main`, demo app shell | Served by Express from `examples/demo-apps/index.ts`, independently of `App.tsx`. Actual local HTTP 200/title/main proof: `audit/demo-http-generation10.json`; full UI/control coverage remains unexecuted. |
| D-02 | `/demo-apps/tutorly/` | public/demo auxiliary target | populated, long content, error | `main`, demo app shell | Same Express boundary as D-01; actual HTTP 200 with Tutorly title/main in `audit/demo-http-generation10.json` is availability evidence only. |
| A-01 | `/app` | owner/admin/member/client viewer | loading, empty, error, actual-live, permission-limited, long content | workspace shell, `main`, status cards | Workspace overview/dashboard. |
| A-02 | `/app/apps/new` | owner/admin/member | loading, empty, error, populated, permission-limited | form, labels, `alert`, `status` | Add-app form; audit must not submit. |
| A-03 | `/app/apps/{actualAppId}` | owner/admin/member/client viewer | loading, error, actual-live, permission-limited, long content | `main`, tabs/sections, status | App detail; `{actualAppId}` is resolved from the read-only app list. |
| A-04 | `/app/apps/{actualAppId}/verify` | owner/admin/member | loading, empty, error, populated, permission-limited | wizard form, `status`, `alert` | Verify-app wizard; no verification mutation in UI audit. |
| A-05 | `/app/apps/{actualAppId}/scan` | owner/admin/member | loading, empty, error, populated, permission-limited | form, consent checklist, `alert`, `status` | Scan setup; no scan start. |
| A-06 | `/app/apps/{actualAppId}/compare` | owner/admin/member/client viewer | loading, empty, error, actual-live, long content | filters, comparison table, `status` | Compare two returned scan records; actual IDs are resolved, not assumed. |
| A-07 | `/app/scans/{actualScanId}` | owner/admin/member/client viewer | loading, empty, error, actual-live, long content, permission-limited | report, finding list, tabs, `status` | Latest completed non-seeded scan only. |
| A-08 | `/app/scans/{actualScanId}/requests` | owner/admin/member/client viewer | loading, empty, error, actual-live, long content | table, `status`, scroll region | Request log; table horizontal scroll is intentional and permitted. |
| A-09 | `/app/findings/{actualFindingId}` | owner/admin/member/client viewer | loading, error, actual-live, long content, permission-limited | finding detail, `tablist`, `tabpanel`, `dialog`, `alert`, `status` | Finding ID must belong to the resolved actual scan. Worst-case interception is bounded and read-only. |
| A-10 | `/app/findings` | owner/admin/member/client viewer | loading, empty, error, populated, long content, permission-limited | table/list, filters, `status` | Findings list. |
| A-11 | `/app/fixes` | owner/admin/member/client viewer | loading, empty, error, populated, long content, permission-limited | table/list, status | Fix history; simulated PR labels remain visible. |
| A-12 | `/app/monitors` | owner/admin/member/client viewer | loading, empty, error, populated, permission-limited | list/form, `status`, `alert` | Monitor list; no create/update mutation in UI audit. |
| A-13 | `/app/alerts` | owner/admin/member/client viewer | loading, empty, error, populated, permission-limited | list, status | Alerts list. |
| A-14 | `/app/clients` | owner/admin | loading, empty, error, populated, permission-limited | list/form, `status`, `alert` | Client list and add-client surface; no submit. |
| A-15 | `/app/activity` | owner/admin/member/client viewer | loading, empty, error, populated, long content | table/list, status | Activity feed. |
| A-16 | `/app/design-system` | owner/admin/member/client viewer | populated, long content, reduced motion | `main`, `tablist`, `dialog`, `status`, `alert` | Living style guide and local fixtures; interactions are bounded UI-only. |
| A-17 | `/app/about` | owner/admin/member/client viewer | populated, long content | `main`, links, footer | About and credits. |
| A-18 | `/app/settings` | owner/admin/member/client viewer | loading, error, populated, permission-limited | settings navigation, form, `status`, `alert` | Workspace settings default. |
| A-19 | `/app/settings/team` | owner/admin/member/client viewer | loading, empty, error, populated, permission-limited | settings navigation, form/list, `status`, `alert` | Team management. |
| A-20 | `/app/settings/notifications` | owner/admin/member/client viewer | loading, error, populated, permission-limited | settings navigation, form, `status`, `alert` | Notifications settings. |
| A-21 | `/app/settings/integrations` | owner/admin/member/client viewer | loading, empty, error, populated, permission-limited | settings navigation, form, `status`, `alert` | Integrations settings. |
| A-22 | `/app/settings/data` | owner/admin/member/client viewer | loading, error, populated, permission-limited | settings navigation, form, `dialog`, `status`, `alert` | Data retention/export/lifecycle dialog. |
| A-23 | `/app/settings/account` | owner/admin/member/client viewer | loading, error, populated, permission-limited | settings navigation, form, `status`, `alert` | Account settings. |
| M-01 | `/admin` | platform admin | loading, empty, error, populated, long content | admin navigation, `main`, status | Admin overview. |
| M-02 | `/admin/rules` | platform admin | loading, empty, error, populated, long content | table/form, `alert`, `status` | Rule catalogue administration. |
| M-03 | `/admin/platforms` | platform admin | loading, empty, error, populated | table/form, status | Platform administration. |
| M-04 | `/admin/vuln-data` | platform admin | loading, empty, error, populated | table/form, status | Vulnerability data administration. |
| M-05 | `/admin/abuse` | platform admin | loading, empty, error, populated | table/form, `alert`, `status` | Abuse reports. |
| M-06 | `/admin/demo-apps` | platform admin | loading, empty, error, populated, long content | table/form, `alert`, `status` | Demo apps administration. |
| M-07 | `/admin/workspaces` | platform admin | loading, empty, error, populated, long content | table/form, `alert`, `status` | Workspace administration. |
| M-08 | `/admin/watermark` | platform admin | loading, empty, error, populated | table/form, `alert`, `status` | Watermark administration. |
| M-09 | `/admin/system` | platform admin | loading, empty, error, populated, long content | status cards/table, `status`, `alert` | Queue/scan/system health. |

### Supported settings aliases — previous audit classification corrected

Both `/app/settings/workspaces` and `/app/settings/workspace-switch` are source-supported: `App.tsx` mounts `/app/*`, `Workspace.tsx` passes settings sections to `SettingsPage`, `WorkspaceResources.tsx` explicitly aliases `workspaces` to `workspace-switch`, and `SettingsOperations.tsx` renders `WorkspaceSwitchSection`. The earlier unsupported-route statement was incorrect and is withdrawn; no product route change was needed. These aliases are not covered by the current47-entry capture catalog or prior focused runs. Add stable route/state IDs and explicit browser/control coverage rather than counting an HTTP SPA fallback or source trace as a rendered pass. The corrected auth/me identity contract has mocked tests; its live switch/identity check remains separate.

## Tabs, dialogs, sheets, menus, toasts, and state surfaces

These are separately inventoried because route counts alone do not establish interaction coverage. IDs are stable within this document and should be used in findings and harness output when a surface is opened.

| ID | Surface | Trigger / location | Role(s) and states | Route cross-reference |
|---|---|---|---|---|
| T-01 | Finding fix tabs: Builder prompt | finding detail remediation | `tab`, selected/unselected, keyboard arrows, `tabpanel` | A-09 |
| T-02 | Finding fix tabs: SQL | finding detail remediation | `tab`, selected/unselected, `tabpanel` | A-09 |
| T-03 | Finding fix tabs: Config | finding detail remediation | `tab`, selected/unselected, `tabpanel` | A-09 |
| T-04 | Finding fix tabs: Patch | finding detail remediation | `tab`, selected/unselected, `tabpanel`, long code | A-09 |
| T-05 | Finding fix tabs: Simulated PR | finding detail remediation | `tab`, selected/unselected, simulated state label | A-09 |
| T-06 | Style guide fixture tabs: Summary | style guide interaction section | `tablist`, `tab`, `tabpanel`, selected | A-16 |
| T-07 | Style guide fixture tabs: Evidence | style guide interaction section | `tablist`, `tab`, `tabpanel`, redacted evidence | A-16 |
| T-08 | Style guide fixture tabs: History | style guide interaction section | `tablist`, `tab`, `tabpanel`, history copy | A-16 |
| DLG-01 | Workspace command dialog | Ctrl/Cmd+K | `dialog`, labelled title/description, search, close, empty query | A-01, all workspace routes |
| DLG-02 | Style guide read-only fixture dialog | Open fixture dialog | `dialog`, labelled title/description, close/acknowledge | A-16 |
| DLG-03 | Password step-up dialog | status/recheck action when required | `dialog`, form, `alert`, pending/error/success, focus return | A-09, A-22 |
| DLG-04 | Data lifecycle dialog | settings data action | `dialog`, description, confirm/cancel, permission-limited | A-22 |
| DLG-05 | Credit popover | credit trigger | popover, close/focus return, light/dark | all Kote-owned routes |
| S-01 | Mobile “More workspace views” sheet | mobile bottom navigation | sheet, title/description, links, open/close, inert background | A-01 and workspace routes |
| MNU-01 | Account menu | workspace header account button | `menu`, menu links/buttons, open/close, focus | all authenticated workspace routes |
| MNU-02 | Mobile sidebar/navigation | mobile workspace menu | navigation sheet/menu, open/close, active link | authenticated workspace routes |
| TOAST-01 | Sonner action toast | copy/save/mutation feedback if emitted | toast/status, polite announcement, timeout/close | A-09, settings, resource routes |
| ST-01 | Loading skeleton | route/data request | loading landmark/visible skeleton, no fake populated values | every applicable route |
| ST-02 | Empty state | zero apps/findings/scans/clients/alerts | illustration/icon, explanation, one action, no dead CTA | A-01, A-10–A-15, M-01–M-09 |
| ST-03 | Error/retry state | API failure or invalid public token | `alert`, retry/action, no silent failure | all data routes, P-08/P-12/P-13 |
| ST-04 | Permission-limited state | client viewer/member restrictions | explanatory text, no unauthorized data request | A-02–A-23, M-* |
| ST-05 | Long-content state | report/evidence/URLs/paths/table rows | bounded code/table scroll, wrapping/truncation tooltip | A-06–A-10, A-16 |
| ST-06 | Reduced-motion state | `prefers-reduced-motion: reduce` | no non-essential animation, no layout shift | all routes |

## Cross-reference to the Section 15 checks

- **Overflow and clipping:** every route and ST-05; intentional table/CodeMirror horizontal scroll is allowed only inside its bounded container.
- **Overlap, sticky, inert, and offscreen:** DLG-01–DLG-05, S-01, MNU-01–MNU-02, TOAST-01, plus fixed WhatsApp/credit surfaces on every route.
- **Spacing, typography, colour tokens, alignment, sizing, media:** every route, with token exceptions recorded by `scripts/ui-audit.mjs` and not silently filtered by class name.
- **Focus, reduced motion, CLS, and long tasks:** every route plus every openable overlay state; results must say `not-examined` where browser capability or manual review is required.
- **Credits/contact/redaction:** every Kote-owned route; public shared/badge pages retain the compact credit contract, and evidence remains first/last-four masked.

This inventory does not claim expert screen-reader testing, a Section 15.5 score of 9, a complete 15-point pass, or that seeded history proves an executed scan.
