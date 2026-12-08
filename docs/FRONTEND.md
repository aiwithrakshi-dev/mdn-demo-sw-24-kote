# Kote frontend implementation

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

This document records the workspace and authentication surfaces implemented in the owned frontend files. The implementation uses the shared Limestone fort tokens/classes and the shared `brand.tsx` exports (`Logo`, `Credit`, `WhatsAppButton`, `Severity`, and `api`). It does not invent business records: lists, KPIs, app cards, finding details, request logs, settings values, and admin values render from the REST response or an explicit empty/error state.

## Owned files

- `client/src/pages/Workspace.tsx`: React Router path switch for `/app/*` and `/admin/*`.
- `client/src/pages/Auth.tsx`: `/login`, `/signup`, `/forgot-password`, `/reset-password/:token`, and `/invite/:token` modes.
- `client/src/components/kote/WorkspaceData.ts`: response types, envelope normalization, formatters, and REST adapter.
- `client/src/components/kote/WorkspaceShell.tsx`: desktop sidebar, top bar, role chip, alerts, user menu, demo notice, mobile bottom navigation, loading/error helpers.
- `client/src/components/kote/WorkspaceOverview.tsx`: dashboard KPIs, grouped portfolio cards, activity, and read-only proof note.
- `client/src/components/kote/WorkspaceForms.tsx`: add-app, ownership verification, scan profile/consent wizard.
- `client/src/components/kote/WorkspaceResources.tsx`: app detail, report/progress, request log, finding detail/fix tabs, resource tables, settings, and admin console.
- `client/src/components/kote/workspace.css` and `auth.css`: responsive visual system and states.

## Routes and controls

| Route | Implementation | User-visible controls |
|---|---|---|
| `/app` | API-backed overview | Add app, app links, finding links, activity, scanner rules |
| `/app/apps/new` | Registration form | URL validation, platform selection, optional repo URL, POST create |
| `/app/apps/:id` | App overview | Verify, new scan, finding links, scan history |
| `/app/apps/:id/verify` | Ownership method step | Method selection, POST verify/check, back to app |
| `/app/apps/:id/scan` | Scan configuration | Profile radios, consent checkboxes, optional password, POST scan |
| `/app/scans/:id` | Scan report | Live refetch while queued/running, progress phases, finding links, request log |
| `/app/scans/:id/requests` | Transparency log | Read-only request table from API |
| `/app/findings/:id` | Finding detail | Explanation, redacted evidence, fix tabs, copy, patch download, POST recheck |
| `/app/findings`, `/app/fixes`, `/app/monitors`, `/app/alerts`, `/app/clients`, `/app/activity` | API-backed resource tables | Search, refresh, filter affordance, row navigation, empty/error/loading states |
| `/app/settings`, `/app/settings/:section` | Settings sections | Workspace save, client-viewer invite, notification toggle, account view, server-reported retention |
| `/admin`, `/admin/demo-apps` | Platform admin surface | API-backed system values and real demo-issue PATCH switches; unsupported admin sections explain the current API gap |
| `/login` | Login form | Demo account chips, password reveal, forgot-password link |
| `/signup` | Signup | Required name/workspace name plus email/password with live requirements |
| `/forgot-password` | Recovery request | Email submit and generic confirmation copy |
| `/reset-password/:token` | Password reset | New password, live requirements, success redirect to login |
| `/invite/:token` | Invitation acceptance | Name, email, password, live requirements, POST invite |

## REST contract assumptions

The adapter calls the shared `api` helper with paths such as `/api/v1/dashboard`; the shared helper currently prefixes `/api/v1`, so `WorkspaceData.request` strips an existing prefix before invoking it. This prevents a double prefix while allowing the page code to remain explicit about the API version. The adapter accepts either a bare payload or `{ data: payload }` and relies on the shared helper for envelope errors and `credentials: include`.

The core response shapes implemented are the backend suggestions:

- `GET /dashboard` → `{ workspace, user, apps, findings, scans, monitors, alerts, clients, activity, stats }`
- `GET /apps/:id` → `{ app, findings, scans, monitors }`
- `GET /scans/:id` → `{ scan, app, findings }`; `GET /scans/:id/requests` → `{ requests, nextCursor }`
- `GET /findings/:id` → `{ finding, app, rule, fixes }`
- `POST /scans` → `{ scan }`
- `GET /auth/me` → `{ user, workspace }`
- `POST /auth/login`, `/auth/signup`, `/auth/forgot-password`, `/auth/reset-password`; invite acceptance remains unavailable because the current API exposes no token-accept endpoint

Additional mutation endpoints used for visible controls are `/apps`, `/apps/:id/verify`, `/findings/:id/recheck`, `/findings/:id/fixes`, `/auth/logout`, `/settings`, `/clients/:id/invites`, `/monitors`, `/monitors/:id`, and `/admin/demo-apps/:demoKey/:issueKey`. No business data is hardcoded into the UI.

## Permissions and limitations

The UI reads the role from `/auth/me`. It recognizes `platformAdmin` and `platform_admin`, and disables optional Supabase/two-account/full consent checks for non-owner/admin roles. The server remains authoritative for every permission and tenant boundary. The client viewer route is not used to infer access and does not expose cross-client records when the API scopes its response.

The backend contract was not present when these files were created, so the following are intentionally honest rather than mocked:

- Ownership verification renders the API-returned `instructions` and masked `tokenHint`; it never invents a token.
- Request logs use the dedicated `/scans/:id/requests` response and show an explicit empty state when it returns no records.
- Fix tabs call `POST /findings/:id/fixes` and render only returned content; the browser never invents SQL or patch content.
- Admin controls render returned system values and use the concrete demo-app PATCH route; unsupported admin resources are not presented as generic toggles.
- KPIs use the server's `totalApps`, `openFindings`, severity totals, and `scansThisMonth` fields.
- API/network failures preserve the route and provide a retry action where a query exists.

The current UI build and TypeScript check pass in the shared repository. A headless browser smoke test was attempted after the parent declared the runtime; the dev server repeatedly restarted between attempts, so no stable screenshot/result is claimed.


## Contract corrections and current backend gaps (4 Dec 2026)

The owned frontend now follows the documented API where the endpoint exists: app creation reads `{ app }`, scan creation reads `{ scan }` and always sends `consents.ownership: true`, scan request logs use `GET /scans/:id/requests`, finding fixes are generated with `POST /findings/:id/fixes`, rechecks navigate to the returned `{ scan }`, settings use `GET /settings` and `PATCH /settings`, monitors use `POST /monitors` and `PATCH /monitors/:id`, client viewer invites use `POST /clients/:id/invites` with `role: "clientViewer"`, and verification details use `GET /apps/:id/verification` plus the returned `instructions` and `tokenHint`.

The current server tree does not implement the contract's `POST /auth/forgot-password`, `POST /auth/reset-password`, invitation acceptance endpoint for `/invite/:token`, `GET/PATCH /settings`, `GET /fixes`, `GET /activity`, `PATCH /monitors/:id`, or `POST /clients/:id/invites`. The frontend does not invent success, demo links, fix content, settings values, or invite acceptance for these gaps; it displays the API error/empty state. The server also currently returns the platform-admin seeded account through its workspace membership role (`admin`) rather than a distinct `platformAdmin` user role, so login routes the exact seeded `admin@kote.demo` compatibility case to `/admin` until the user shape is corrected server-side. Current admin API support is limited to `/admin/system`, `/admin/demo-apps`, and `/admin/demo-apps/:demoKey/:issueKey`; unsupported admin sections are explicitly unavailable rather than rendered as generic fake toggles.
