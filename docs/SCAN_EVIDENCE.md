# Scan evidence contract

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

This document defines the boundary between evidence produced by a real scanner execution and the fictional history used by the demo workspace. The implementation lives in `server/kote/scan-evidence.ts` and `server/kote/scan-runner.ts`.

## Live versus seeded history

A scan is **seeded history** only when its JSON `consents` value contains all three of these exact values:

```json
{
  "seededHistory": true,
  "demo": true,
  "seedMarker": "seeded-history-v1"
}
```

Workspace-scoped seed runs use the corresponding exact marker `seeded-history-v1-workspace-1` or `seeded-history-v1-workspace-2`. The marker is matched as a versioned allow-list, not by a loose `demo` or `seeded` substring. A row with only `demo: true`, only `seededHistory: true`, an unknown marker, or a different version remains live data for accounting and lifecycle purposes.

Seeded rows are fixtures, not executions. They must not be treated as requests made by Kote, checked rules, actual findings, risk transitions, alerts caused by a current scan, or proof that an application was checked. The runner excludes seeded scans before finding-history lookup and risk aggregation. It also preserves seeded finding rows rather than fixing, reopening, or overwriting them.

The public/API/resource layers should use `buildScanEvidence(scan, checkedRules)` from `server/kote/scan-evidence.ts` to expose a stable distinction:

```ts
type ScanEvidence = {
  origin: "live" | "seeded-history";
  executed: boolean;
  seededHistory: boolean;
  seedMarker: string | null;
  checkedRules: string[];
};
```

For seeded history, `executed` is false and `checkedRules` is always empty. For a live scan, `executed` is true and the checked-rule list is the scanner's de-duplicated, non-empty string list.

## `checked_rules`

`ensureScanEvidenceSchema()` is additive: it adds nullable JSON column `kote_scans.checked_rules` and does not backfill fixture rows. Bootstrap should call it after the core Kote schema is available.

The runner writes `checked_rules` only in the successful completion update, using the scanner's actual `result.checkedRules` array. Verification failures, cancellations, lease-fenced attempts, failed executions, and seeded fixture inserts do not write actual checked rules. A null value therefore means that no successful live execution evidence was persisted; consumers must not infer an empty successful check from null.

## Finding lifecycle rules

Only findings belonging to earlier **live** scans participate in the current scan's history transition:

- A matching live fingerprint retains its first-seen scan ID.
- A fixed matching fingerprint becomes `reopened`.
- An unexpired `acceptedRisk` decision remains accepted for a matching fingerprint; after expiry, the matching result is `open`.
- A `falsePositive` decision is preserved when its fingerprint matches.
- A rule is eligible to fix prior `open`/`reopened` findings only when that rule appears in the current scan's actual `checkedRules` list. Targeted scans therefore cannot fix findings from rules they did not execute.
- Seeded findings are excluded from every one of these transitions.

Risk, badge, and high-risk alert aggregation is calculated from live open/reopened findings only. A current live result may create a new actual row even if a fictional fixture has a similar rule or fingerprint; the fixture is never used as its history.

## Lease and cancellation fencing

Before every persistence batch, the runner checks both the queue lease and the scan row. SQL writes additionally require a running scan and a currently leased, running scan job. A cancellation or lost lease prevents new request logs, findings, status transitions, risk updates, badge updates, alerts, and successful-result writes. Terminal scan rows (`completed`, `cancelled`, or `failed`) are ignored on replay, and startup recovery cancels queue rows that point at terminal scans instead of executing them.

This is a write fence, not a claim that scan execution resumes from a saved scanner phase. **Resuming a partially executed scan from its last phase is not implemented.** A retry is a new live execution and must produce its own requests and checked-rule evidence.

## Bootstrap integration

The bootstrap owner should integrate the additive schema helper without changing the seed-history module:

```ts
import { ensureScanEvidenceSchema } from "./kote/scan-evidence";

await ensureKoteSchema();
await ensureScanEvidenceSchema();
// resource/queue schema and seedKote/seedDemoHistory follow the existing bootstrap order
```

The helper is lazy on import and makes no database call until invoked.
