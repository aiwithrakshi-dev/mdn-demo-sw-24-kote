# Finding recheck UI

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

This note records the UI contract for `/app/findings/:id`. It describes what the browser does with the atomic targeted-recheck API; it is not evidence that a live queue worker has completed a recheck.

## Actions and response identity

`Mark fixed` sends `POST /api/v1/findings/:id/status` with `status: "fixed"` and the existing reason/expiry fields omitted unless the requested status needs them. The API response is expected to contain `{ finding, scan, scanId }`. The UI does not show an optimistic Fixed state. It takes the queued scan identity from `scan.id`, falling back to `scanId`, and navigates directly to `/app/scans/:id`. It never selects the newest scan from a list.

`Queue targeted recheck` sends `POST /api/v1/findings/:id/recheck`. The response is expected to contain `scan` or `scanId`; the same exact-id navigation rule applies. A response without either identifier is treated as an error and does not claim that a scan view was opened.

The targeted action remains the finding's source profile and consent policy. The UI does not retry with Standard, create a replacement scan, or infer a scan from workspace history.

## Step-up retry

If either requested action returns `STEP_UP_REQUIRED`, the UI opens the Radix password dialog in `PasswordStepUp.tsx`. The dialog has a labelled current-password field, an accessible description, validation and request errors, keyboard focus on open, Escape/Cancel close behavior, and focus return to the triggering action.

After submission, the browser first posts the password to `POST /api/v1/auth/step-up`, then retries the exact captured action and payload. A password is held only in component state for this interaction. It is cleared when the dialog closes and after a successful retry; it is not placed in URLs, query keys, local storage, audit metadata, or application logs. A failed retry remains in the dialog with an error and does not change finding status.

Role checks remain server-authoritative and the existing controls remain role-limited: members can mark fixed or false positive, only owners/admins can accept risk, and accepted-risk and false-positive changes still require a reason. Accepted risk still requires a future expiry date. Client viewers cannot use these actions.

## Missing input

If the API returns `NEEDS_INPUT`, the UI shows the returned explanation and a direct link to `/app/apps/:appId/scan`, the app's scan-input setup. It does not downgrade to Standard, queue a substitute scan, mark the finding Fixed, or imply that the required input was present. The setup route is where the owner/admin can provide the current app-specific input and consent required by the source finding.

## Verification limits

These behaviors can be checked with mocked API responses or a running UI. The on-disk API generation was not restarted for this change, so no live recheck pass is claimed here. A successful queue response only identifies the durable queued scan; the scan report and worker result remain the confirmation boundary for Fixed.
