/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const root = path.resolve("docs");
const out = path.resolve("audit/generation11-feature-reconciliation.json");
await fs.access(out).then(() => { throw new Error("Reconciliation evidence already exists; do not overwrite it."); }, error => {
  if (error.code !== "ENOENT") throw error;
});
const updates = [
  {
    id: "AUTH-41", file: "auth.md", count: 7,
    cells: {
      6: "**implemented-static + unit-fixture-pass.** Generation11 session repair reads the selected session workspace, uses an exact membership predicate and fails closed for invalid/deleted bindings; same-user identity/role and platform-admin boundary have mocked fixtures in `server/kote/session-workspace.test.ts`. See `docs/SESSION_WORKSPACE_REPAIR.md` and `docs/GENERATION11_PREFLIGHT.md` (112 tests/21 files combined). Fresh switch/auth-me HTTP/DB readback is pending; no full role, restart or deployment claim.",
    },
  },
  {
    id: "TA-09", file: "two-account.md", count: 9,
    cells: {
      2: "`DELETE /api/v1/apps/:appId/test-accounts`; unchanged item route `DELETE /api/v1/apps/:appId/test-accounts/:id` also remains",
      3: "Client `client/src/components/kote/ScanSetup.tsx`; collection handler `server/kote/resources.ts`; `docs/RESOURCE_CONTRACT_REPAIRS.md` records exact guards and source boundary",
      4: "`kote_apps`, `kote_sessions` and metadata-only scoped count from `kote_test_accounts`",
      5: "Scoped `kote_test_accounts` delete; metadata-only `kote_audit_log`",
      6: "Owner/Admin with recent step-up; platform admin, Member and Client viewer denied; scoped app visibility enforced",
      7: "`server/kote/resource-contracts.test.ts`: 8 mocked tests passed; included in combined 112/21 run; `docs/RESOURCE_CONTRACT_REPAIRS.md`",
      8: "**implemented-static + unit-fixture-pass.** Missing collection route is repaired, with idempotency, role, step-up and app/tenant predicates. Fresh generated-fixture HTTP/DB evidence is pending; no complete two-account scan UI, persistence/restart or all-controls acceptance is claimed.",
    },
  },
  {
    id: "MM-05", file: "monitoring-maintenance.md", count: 9,
    cells: {
      5: "`server/kote/api.ts` now maps validated daily/weekly to parameterized `INTERVAL ? DAY` with values 1/7; native due processing remains `server/kote/maintenance.ts`",
      6: "`server/kote/monitor-cadence.test.ts` directly tests both mounted POST handler cases; `docs/SESSION_WORKSPACE_REPAIR.md`; combined configured suite112/21 passed",
      7: "implemented-static + unit-fixture-pass",
      8: "Initial one-day weekly defect is repaired at source. Fresh generated-fixture HTTP create/DB timestamp readback is pending. Native daily/weekly execution, restart, published scheduling and delivery remain unproven.",
    },
  },
  {
    id: "PD-08", file: "public-design-credit.md", count: 6,
    cells: {
      5: "**implemented-static + actual-bounded-runtime.** `audit/fort-runtime-v4/results.json` records real development-source WebGL/instancing, drag, remount, theme, offscreen pause and reduced-motion/Save-Data/low-memory/no-WebGL fallback checks: 10/10, zero browser errors. `audit/bundle-generation11.json` records guarded lazy incremental 198260 gzip bytes. See `docs/FORT_PERFORMANCE.md`. Not a full landing/sign-in/onboarding visual, real-device or production performance pass.",
    },
  },
  {
    id: "PD-37", file: "public-design-credit.md", count: 6,
    cells: {
      5: "**implemented-static + bounded 3D fallback runtime.** Landing GSAP/Lenis guards remain source-traced in `client/src/pages/Landing.tsx`; the actual reduced-motion Fort poster/fallback path passed in `audit/fort-runtime-v4/results.json`. This does not prove every GSAP/Lenis timeline, all routes, production motion performance or expert visual acceptance; those remain open.",
    },
  },
];
const aggregatePath = path.join(root, "FEATURE_MATRIX.md");
const ledgerPath = path.join(root, "FEATURE_AUDIT_REPORT.md");
let aggregate = await fs.readFile(aggregatePath, "utf8");
let ledger = await fs.readFile(ledgerPath, "utf8");
const history = [];
for (const update of updates) {
  const file = path.join(root, "feature-evidence", update.file);
  let text = await fs.readFile(file, "utf8");
  const lines = text.split("\n");
  const index = lines.findIndex(line => line.startsWith(`| ${update.id} |`));
  if (index < 0) throw new Error(`Missing source row ${update.id}`);
  const before = lines[index];
  const cells = before.slice(2, -2).split(" | ");
  if (cells.length !== update.count) throw new Error(`Unexpected cell count ${update.id}: ${cells.length}`);
  for (const [column, value] of Object.entries(update.cells)) cells[Number(column)] = value;
  const after = `| ${cells.join(" | ")} |`;
  const aggregateLines = aggregate.split("\n");
  const matches = aggregateLines.map((line, i) => line.startsWith(`| ${update.id} |`) ? i : -1).filter(i => i >= 0);
  if (matches.length !== 1) throw new Error(`Expected one aggregate row ${update.id}, found ${matches.length}`);
  aggregateLines[matches[0]] = after;
  aggregate = aggregateLines.join("\n");
  const blockPattern = new RegExp(`(#### ${update.id} —[^\\n]*\\n)([\\s\\S]*?)(?=\\n#### |\\n### |$)`);
  if (!blockPattern.test(ledger)) throw new Error(`Missing ledger block ${update.id}`);
  let ledgerBefore;
  ledger = ledger.replace(blockPattern, (_whole, heading, block) => {
    const pattern = /^- \*\*Current status \/ evidence boundary:\*\*.*$/m;
    const match = block.match(pattern);
    if (!match) throw new Error(`Missing ledger status ${update.id}`);
    ledgerBefore = match[0];
    return heading + block.replace(pattern, `- **Current status / evidence boundary:** ${cells.at(-1)}`);
  });
  history.push({ id: update.id, source: path.relative(process.cwd(), file), before, after, ledgerBefore, originalRowSha256: createHash("sha256").update(before).digest("hex") });
  lines[index] = after;
  text = lines.join("\n");
  await fs.writeFile(file, text);
}
await fs.writeFile(aggregatePath, aggregate);
await fs.writeFile(ledgerPath, ledger);
await fs.writeFile(out, JSON.stringify({ scope: "Five factual source/mock/Fort evidence updates only; original statements retained below; no deployment or full-feature pass", history }, null, 2) + "\n", { flag: "wx" });
console.log(`${history.length} source/aggregate/ledger rows reconciled; original statements retained in ${out}`);
