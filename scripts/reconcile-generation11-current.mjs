/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import fs from "node:fs/promises";
import { createHash } from "node:crypto";

const evidencePath = "audit/generation11-current-reconciliation.json";
try {
  await fs.access(evidencePath);
  throw new Error("Reconciliation already exists; do not overwrite history.");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const replacements = [];
const originals = [];
async function replace(path, before, after) {
  const text = await fs.readFile(path, "utf8");
  if (text.split(before).length !== 2) throw new Error(`Expected exactly one statement in ${path}`);
  originals.push({ path, before, after, sha256BeforeFile: createHash("sha256").update(text).digest("hex") });
  replacements.push({ path, text: text.replace(before, after) });
  await fs.writeFile(path, text.replace(before, after));
}

for (const path of ["docs/FEATURE_MATRIX.md", "docs/FEATURE_AUDIT_REPORT.md"]) {
  await replace(path,
    "- The known preflight is 89/89 tests across 17 files, plus four later focused cleanup-guard tests. That is not a full 93-test rerun. No later parent output was promoted to pass evidence.",
    "- Current evidence index: `GENERATION11_PREFLIGHT.md`. The actual combined configured source gate passed **112 tests across 21 files**. Fresh resource-contract v2 passed **21/21 bounded HTTP/DB checks**; native cadence, restart and full role/control acceptance remain open. Original synthesis totals (89/17 plus four later fixtures) are historical, not a 93-test rerun; their original wording is retained in `audit/generation11-current-reconciliation.json`.");
  await replace(path,
    "- Withdrawn two-account observations from scans 60067/60074 (including the associated KT-AC-002 ownership result) remain invalid as positive evidence. The active/current two-account runner result is unknown or failed as described by the supplied area reports.",
    "- Withdrawn two-account observations from scans 60067/60074 remain invalid positive evidence. Full two-account runtime-v2 is **failed: 16 passed, 1 failed**. Its fresh B-owned positive, exact-denial/fixed, reopened and manual-monitor worker slices are valid only within their recorded scope. The separate 6/6 missing-input probe is synthetic, not worker proof. No full acceptance is inferred.");
}
await replace("docs/FEATURE_AUDIT_REPORT.md",
  "- Current build facts are bounded: design lint 0, source-credit guard checked 259 source files at that build snapshot, `/app` build graph 208.73 KB gzip and production gzip 198.17 KB. These are not a runtime performance grade; source-count changes require a new guard run.",
  "- Build and exact-byte evidence is versioned in `GENERATION11_PREFLIGHT.md`; the 259-source/198.17 kB figures were an earlier snapshot. Source/bundle guards and emitted gzip budgets do not establish runtime/Lighthouse performance or visible-route/film credits. Focused UI **v9 completed 50 captures, 47 failed, 0 not examined**; prior v7/v8 failures remain preserved. A fresh A-07-only V10 recheck is separately scoped in `UI_TARGET_FOLLOWUP.md`.");
await replace("docs/FEATURE_AUDIT_REPORT.md",
  "| AUTH | 49 | Mixed source/partial runtime: six bounded demo logins and one step-up slice exist; lockout, reset, invite, password mutation, step-up expiry, switching readback, full roles and restart remain open. |",
  "| AUTH | 49 | Mixed source/partial runtime: six historical demo logins plus fresh selected identity/role switching and step-up deletion checks exist (resource v2 21/21); lockout, reset, invite, password mutation, step-up expiry, full roles and restart remain open. |" );
await replace("docs/FEATURE_AUDIT_REPORT.md",
  "| TA | 30 | Local conservative fixtures and source guards exist; runtime-v1 failed its scope/privacy gate, runtime-v2 is unknown; no fresh B-owned positive/A-replay denial proof is accepted. |",
  "| TA | 30 | Conservative fixtures/source guards and four valid real-worker slices exist: fresh B-owned positive, exact denial/fixed, reopened and manual monitor. Full runtime-v2 remains failed16/1; the later6/6 missing-input UI probe is synthetic. Collection deletion has bounded resource v2 proof; full deployed acceptance remains open. |" );
await replace("docs/FEATURE_AUDIT_REPORT.md",
  "| WA | 28 | Static routes and selected isolation/lifecycle evidence exist; invite scope/outbox, A-14 actions, switch route, settings mutations, retention/restart and account theme/session controls remain open. |",
  "| WA | 28 | Static routes, selected isolation/lifecycle evidence and fresh same-user selected-role switching exist. Both workspace settings aliases are source-supported. Invite scope/outbox, A-14 actions, rendered switch/control coverage, wider settings mutations, retention/restart and account theme/session controls remain open. |" );
await replace("README.md",
  "Stronger UI v7 remains54/54failed.",
  "Focused UI v9 completed **50 captures, 47 failed, 0 not examined**; v7 (54/54 failed) and v8 (50/50 failed) remain historical failures. Fresh resource-contract v2 passed **21/21** selected identity/deletion/initial-cadence HTTP/DB checks with scoped fixture cleanup, not native execution or full feature acceptance. The later A-07-only target recheck is tracked separately in `docs/UI_TARGET_FOLLOWUP.md`.");
await replace("README.md", "`/api/health` and `/api/v 1/health`", "`/api/health` and `/api/v1/health`");
await fs.writeFile(evidencePath, JSON.stringify({ scope: "Current-summary reconciliation, not new execution or acceptance", originals }, null, 2) + "\n");
console.log(JSON.stringify({ updatedStatements: replacements.length, originalsRetained: originals.length, evidencePath }));
