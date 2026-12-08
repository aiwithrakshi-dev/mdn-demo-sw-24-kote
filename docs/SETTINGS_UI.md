<!--
 Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 mydesignnexus
-->

# Settings operations UI

`SettingsOperations` is the standalone settings surface in `client/src/components/kote/SettingsOperations.tsx`. It is designed to be imported by the workspace route and rendered with a `section` value. Its stylesheet is self-owned in `client/src/components/kote/SettingsOperations.css`; shared workspace tokens and classes remain the visual source of truth.

## Sections and real operations

| Section                     | Reads                                                                    | Writes                                                                                                                                                                                                                                                                                                                           | Access behavior                                                                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `team`                      | `GET /api/v1/team`                                                       | `POST /api/v1/team/invites` with `{ email, role: "admin" or "member" }`                                                                                                                                                                                                                                                          | Owner/admin can invite; admin can only invite members because the server rejects admin-created admin invites. Members can view the roster. Client viewers are excluded and no team request is made for them. |
| `account`                   | `GET /api/v1/auth/me`                                                    | `POST /api/v1/account/password` with `{ currentPassword, newPassword }`                                                                                                                                                                                                                                                          | Available to every signed-in user, including client viewers. The confirm-password field is browser-side validation only and is not sent.                                                                     |
| `integrations`              | `GET /api/v1/integrations`                                               | `PATCH /api/v1/integrations/github` with `{ kind: "github", enabled, repoUrl? }`                                                                                                                                                                                                                                                 | Owner/admin only for changes. All roles can see returned status when the section is rendered. The API reports `simulated: true` and `externalCalls: false`; the UI keeps that explicit.                      |
| `data`                      | `GET /api/v1/settings` for retention and the selected workspace identity | `PATCH /api/v1/settings` with `{ retentionDays }`; `GET /api/v1/data/export` for a redacted JSON download; owner-only `POST /api/v1/auth/step-up` followed by `POST /api/v1/workspace/reset-demo` with a typed confirmation of `demo1` or `demo2`; or `DELETE /api/v1/workspace` with `{ typedConfirm: <exact workspace name> }` | Retention/export remain owner/admin operations. Reset and delete are owner-only; non-owners see disabled controls with an explanation. Reset is enabled only for the selected demo workspace 1 or 2.         |
| `workspace-switch`          | `GET /api/v1/workspaces`                                                 | `POST /api/v1/auth/workspace-switch` with `{ workspaceId }`                                                                                                                                                                                                                                                                      | Shows only workspaces returned as memberships for the signed-in user. On success it invalidates all TanStack Query caches and navigates to `/app`.                                                           |
| `workspace` (compatibility) | `GET /api/v1/settings`                                                   | `PATCH /api/v1/settings` with `{ workspaceName, notifications }`                                                                                                                                                                                                                                                                 | Owner/admin only for changes. This preserves the existing root settings route while the parent routes the new operation sections.                                                                            |

The request helper is imported from `WorkspaceData`; it strips `/api/v1` before calling the existing `api()` transport, sends credentials, and surfaces API envelope errors through `errorMessage`/`InlineError`.

## Forms and states

Editable forms use React Hook Form with Zod schemas, one-column fields on narrow screens, persistent labels, correct input types, `autocomplete` values for email/password/URL fields, validation on blur, and field-level error messages. Mutations show disabled/loading labels, API error recovery through the existing retry/error component, and an explicit success message after the server confirms the write.

Every query has a loading skeleton and a retryable error state. Empty team and membership results are explained rather than replaced with seeded client-side rows. Read-only roles receive a visible reason beside disabled controls; controls are not presented as if they succeeded.

## Destructive actions

The Data section now wires the existing lifecycle contract; it does not perform a client-side shortcut or database operation. Both actions use the same accessible Radix dialog with visible current-workspace identity, a password field, an exact typed-confirmation field, an explicit loss list, Cancel/Escape handling, focus management, field-level validation, inline API errors, and a destructive confirmation button.

- **Reset demo data** is enabled only when the signed-in membership is `owner`, the selected workspace has ID `1` or `2`, and the selected plan is `demo`. The dialog requires the current password for `POST /api/v1/auth/step-up`, then sends `POST /api/v1/workspace/reset-demo` with the exact lowercase confirmation `demo1` or `demo2`. On success, all TanStack Query caches are invalidated so workspace-scoped screens refresh. The UI describes replacement of operational records while preserving memberships, users, authentication, settings, rules, and the other workspace.
- **Delete workspace** is enabled only for `owner`. The dialog requires the current password for `POST /api/v1/auth/step-up`, then sends `DELETE /api/v1/workspace` with the exact current workspace name in `typedConfirm`. On success, the UI invalidates queries and routes to `/login`; the backend has invalidated the deleted workspace session. The UI describes deletion of workspace-scoped records, settings, and memberships while preserving the user account and other workspaces.
- Admins, members, client viewers, and other non-owners never receive an enabled reset/delete mutation. The controls remain visibly disabled with a permission explanation and a tooltip/title; a non-demo workspace also keeps reset disabled.

### Verification boundary

The implementation was checked with repository-only TypeScript static checking (`pnpm exec tsc --noEmit --pretty false`). No managed runtime was restarted, and no browser, network, seed, reset, delete, or database mutation was run from this UI task. In particular, the full reset transaction against an existing built-in demo workspace and any workspace deletion were **not runtime-tested** and are not claimed as tested here. The backend lifecycle contract and its fixture verification remain documented in `docs/WORKSPACE_LIFECYCLE.md`.

## Contract caveats for integration

- The workspace operations router returns direct JSON objects; `request()` handles these without an additional client envelope.
- Invite `demoLink` is rendered only when returned by the API (currently `DEMO_MODE=true`); the UI does not fabricate a link in production mode.
- The GitHub adapter stores the repository URL and enabled state only. It is deliberately described as simulated and never claims to create a real pull request.
- The workspace switch response updates the server session workspace. The component invalidates all cached queries before routing to `/app` so the shell and resource screens re-read workspace-scoped data.
- The current server-side `GET /data/export` guard is being corrected by the parent task. Until that guard is deployed, client-side owner/admin gating is still present but must not be treated as the authorization boundary.

## Import example

```tsx
import SettingsOperations from "./components/kote/SettingsOperations";

<SettingsOperations section="integrations" />;
```
