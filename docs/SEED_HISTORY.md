# Kote extended demo history

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

This module provides the extended, fictional history used by the demo workspace screens. It is intentionally separate from core identity/app seeding and from API/bootstrap ownership.

## Contract

Import `seedDemoHistory` from `server/kote/seed-history.ts` and call it once from the integrated bootstrap **after** core schema, resource schema, queue schema, and `seedKote()` have completed:

```ts
import { seedDemoHistory } from "./kote/seed-history";

await seedDemoHistory();
```

`exportseedDemoHistory` is also exported as a compatibility alias for bootstrap wiring. Importing the module makes no database call; the first database access is inside the function. If the managed database is unavailable, the function returns `{ seeded: false, ... }` rather than creating partial local state.

The resolved result is a small summary:

```ts
type SeedDemoHistoryResult = {
  seeded: boolean;
  marker: string;
  workspaces: number[];
  apps: number;
  scans: number;
  findings: number;
  fixes: number;
  monitors: number;
  alerts: number;
  badges: number;
  shareLinks: number;
};
```

## What is seeded

The first successful run seeds the existing core apps only; it does not create clients, users, workspaces, apps, rules, or queue jobs. It expects the core seed to contain four Pixelkatte Studio clients and eight agency apps, plus Solo Maker's isolated app:

- Pixelkatte Studio (`workspace_id = 1`): Chai Corner Orders, Tutorly, Vastra Rentals, Hubli Hardware, Agency Portal, Invoice Desk, Workshop Booking, and Portfolio CMS.
- Solo Maker (`workspace_id = 2`): Solo App.

Each app receives six historical snapshots spread across 89, 74, 59, 44, 29, and 14 days ago. The snapshots are fixed fixtures, not executions. Scan consents always include both `seededHistory: true` and `demo: true`; failed and cancelled rows explicitly state that no live execution occurred. No seeded scan is queued and no queue row is created, so the scanner cannot mistake the fixtures for new work.

The fixture history covers:

- completed, failed, and cancelled scan statuses;
- Critical, High, Medium, Low, and Info finding severities;
- open, fixed, reopened, accepted-risk (`acceptedRisk`), and false-positive (`falsePositive`) finding statuses;
- the existing Secrets, Supabase, Access control, Exposure, Headers, and Dependencies rule categories;
- prompt, SQL, config, patch, and pull-request fix kinds, with exactly two pull-request rows marked `simulated: true`;
- daily and weekly monitors, historical alerts, checked/issues/stale badges, and both active and expired (stale) read-only share-link rows.

Dates are expressed with managed SQL relative to `CURRENT_TIMESTAMP` on the first insert, so the demo remains a rolling 90-day story rather than a permanently stale calendar. The returned counts are 9 apps, 54 scans, 378 findings, 6 fixes, 9 monitors, 9 alerts, 9 badges, and 4 share links.

## Idempotency and transaction safety

The seed runs as one managed Drizzle transaction. It takes the MySQL named lock `kote:kote-demo-history:v1`, checks the unique marker `(demo_key = 'kote-demo-history', issue_key = 'seeded-history-v1')` in `kote_demo_issues`, and returns without writes when that marker already exists. The marker is inserted last; a failed transaction rolls back all fixture rows and leaves the marker absent for a safe retry. This protects restarts and concurrent bootstrap attempts without adding a schema table.

The source uses bulk multi-row inserts for scans, findings, fixes, monitors, alerts, badges, and share links. Finding fingerprints and share-token hashes are deterministic SHA-256 values. Only the hashes are stored for share links; no raw share token is returned or persisted.

## Safety boundaries

- The module never replaces a real scan, finding, risk decision, or customer row.
- `kote_apps.last_scan_id` is filled only when it is currently `NULL`; an actual scan pointer is preserved. Existing risk values are never changed.
- Finding locations and evidence are clearly fictional and masked (`valueMasked` only). No raw customer rows, database values, secrets, API keys, passwords, or access tokens are inserted.
- Share links are read-only fixture records. Active links expire in the future; stale links use a past expiry. Only `token_hash` is stored, and no real email/outbox record is created.
- Seeded users, roles, clients, apps, and rules are owned by core seeding and are prerequisites, not recreated here.
- `mydesignnexus` credit is carried in the source header and shared `CREDIT` metadata.

The fictional UI state must remain labelled as demo/history data. It must never be presented as confirmation that a newly scanned customer application was fixed or secure.

Design & developed by mydesignnexus — https://www.mydesignnexus.in/
