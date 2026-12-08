/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

const out = 'audit/generation11-followup-reconciliation.json';
await fs.access(out).then(() => { throw new Error('Existing reconciliation must not be overwritten.'); }, error => {
  if (error.code !== 'ENOENT') throw error;
});
const history = [];
const paths = ['docs/FEATURE_MATRIX.md', 'docs/FEATURE_AUDIT_REPORT.md', 'docs/feature-evidence/workspace-agency.md', 'docs/feature-evidence/public-design-credit.md'];
const files = new Map(await Promise.all(paths.map(async p => [p, await fs.readFile(p, 'utf8')])));
function replaceOnce(file, before, after) {
  const text = files.get(file);
  if (text.split(before).length !== 2) throw new Error(`Expected exactly one replacement in ${file}: ${before.slice(0, 70)}`);
  history.push({ file, before, after, beforeSha256: createHash('sha256').update(before).digest('hex') });
  files.set(file, text.replace(before, after));
}
function row(file, id) {
  const found = files.get(file).split('\n').filter(line => line.startsWith(`| ${id} |`));
  if (found.length !== 1) throw new Error(`Expected one row ${file}:${id}`);
  return found[0];
}
const publicFile = 'docs/feature-evidence/public-design-credit.md';
const agencyFile = 'docs/feature-evidence/workspace-agency.md';
const aggregate = 'docs/FEATURE_MATRIX.md';
const ledger = 'docs/FEATURE_AUDIT_REPORT.md';
const oldPublic = row(publicFile, 'PD-28');
const publicCells = oldPublic.slice(2, -2).split(' | ');
publicCells[3] = '`None` for link activation. Destination source routes through `Workspace.tsx` settings dispatcher, `SettingsPage` explicit `workspaces` to `workspace-switch` alias, and `SettingsOperations` to `WorkspaceSwitchSection`.';
publicCells[5] = '**implemented-static; previous unsupported-route claim withdrawn.** Both `/app/settings/workspaces` and `/app/settings/workspace-switch` are explicitly supported at source. See `docs/SCREEN_INVENTORY.md` correction. They remain absent from the 47-entry capture catalog; actual rendered/control, all-role, restart and deployed evidence is still required. No product route repair was necessary. Generation11 HTTP identity probe v1 failed on a harness assertion and is not a switch pass.';
const newPublic = `| ${publicCells.join(' | ')} |`;
replaceOnce(publicFile, oldPublic, newPublic);
replaceOnce(aggregate, oldPublic, newPublic);
const oldAgency = row(agencyFile, '2');
const agencyCells = oldAgency.slice(2, -2).split(' | ');
agencyCells[5] = '**implemented-static; source route supported.** `Workspace.tsx` dispatches settings paths, `WorkspaceResources.tsx` explicitly aliases `workspaces` to `workspace-switch`, and `SettingsOperations.tsx` renders `WorkspaceSwitchSection`. The previous unsupported-route classification was incorrect. Both alias paths still need stable capture catalog IDs and explicit route/state/control evidence. Selected session identity has mocked tests in `server/kote/session-workspace.test.ts`; no completed live switch acceptance is inferred.';
agencyCells[6] = '**unexecuted for runtime control acceptance.** `docs/SESSION_WORKSPACE_REPAIR.md` records source/mock repairs, included in the actual combined112 tests/21files run. Fresh HTTP probe v1 failed1/1 with fixture cleanup confirmed; its exact initial response metadata was not retained, so it is not a product-switch failure diagnosis or pass. Read the final versioned runtime report separately. No all-role, restart, deployed or full-control claim.';
const newAgency = `| ${agencyCells.join(' | ')} |`;
replaceOnce(agencyFile, oldAgency, newAgency);
replaceOnce(aggregate, oldAgency, newAgency);
for (const [id, evidence] of [['PD-28', publicCells[5]], ['WA-02', agencyCells[6]]]) {
  const text = files.get(ledger);
  const start = text.indexOf(`#### ${id} —`);
  const next = text.indexOf('\n#### ', start + 1);
  if (start < 0) throw new Error(`Missing ledger heading ${id}`);
  const block = text.slice(start, next < 0 ? undefined : next);
  const status = block.split('\n').filter(line => line.startsWith('- **Current status / evidence boundary:**'));
  if (status.length !== 1) throw new Error(`Missing exact ledger status ${id}`);
  replaceOnce(ledger, status[0], `- **Current status / evidence boundary:** ${evidence}`);
}
replaceOnce(agencyFile, '3. Resolve the workspace-switch route contract. Either add `/app/settings/workspace-switch` (or the intended `/app/settings/workspaces`) to the supported screen inventory with a stable ID and state rows, or remove the shell link and unsupported section.', '3. The route contract is source-supported through an explicit alias; the prior unsupported classification is withdrawn. Add both `/app/settings/workspaces` and `/app/settings/workspace-switch` to the capture inventory with stable IDs and state rows; do not remove a working shell link merely to satisfy the earlier erroneous audit.');
replaceOnce(agencyFile, 'unsupported/uninventoried workspace-switch route;', 'source-supported but uninventoried/uncaptured workspace-switch aliases;');
const summaryChanges = [
  ['Unresolved wiring gap: switch writes session workspace_id while auth/me selects first membership; destination route is also unsupported/uninventoried. Do not call switching accepted.', 'Selected-session source/mock repair is included in112/21; source explicitly supports both settings aliases. Live identity v1 failed on a harness assertion and is not accepted switching evidence; capture/control, all-role and restart remain open.'],
  ['Unresolved source gap: create initializes one day while due processing later uses seven days.', 'Initial weekly timestamp source/mock defect repaired using validated parameterized1/7days; included in112/21. Actual creation timing and native cadence are separate; no native execution pass.'],
  ['Concrete client/server wiring gap: client calls collection DELETE while server exposes item DELETE only.', 'Collection DELETE now implemented and covered by8mocked fixtures, included in112/21. Live fresh-fixture resource checks are separate and not inferred as passed.'],
  ['Build/source checks are not visual, runtime, WebGL, or film proof. Film is not rendered; real WebGL functional check is pending.', 'Guarded source/build checks and Fortv4 actual10/10 WebGL functional evidence exist. They are not expert/production performance evidence. UIv8 remains50/50failed and film is not rendered.'],
];
for (const [before, after] of summaryChanges) replaceOnce(aggregate, before, after);
for (const [file, text] of files) await fs.writeFile(file, text);
await fs.writeFile(out, JSON.stringify({ scope: 'Source alias correction and factual aggregate reconciliation only. Historical statements are retained here. No runtime acceptance promoted.', history }, null, 2) + '\n', { flag: 'wx' });
console.log(`Reconciled ${history.length} exact source/aggregate/ledger statements; original text retained at ${out}`);
