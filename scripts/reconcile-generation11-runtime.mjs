/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

const output = 'audit/generation11-runtime-reconciliation.json';
await fs.access(output).then(() => { throw new Error('Existing evidence must not be overwritten.'); }, error => {
  if (error.code !== 'ENOENT') throw error;
});
const updates = [
  { id: 'AUTH-41', file: 'auth.md', evidence: '**implemented-static + unit-fixture-pass + actual-bounded-runtime.** `output/reports/resource-identity-runtime-v2/checks.json` passed21/21 across three contracts: generated same user switched owner→admin workspace, `/auth/me` retained identity and selected role, then switched back. Mocked invalid/deleted binding tests remain separate. See `docs/GENERATION11_RESOURCE_RUNTIME.md`. No rendered-control, full-role, restart, native-scheduling or deployed acceptance claim. Failed v1 remains preserved; its first response metadata was not retained.' },
  { id: 'TA-09', file: 'two-account.md', evidence: '**implemented-static + unit-fixture-pass + actual-bounded-runtime.** Fresh generated-fixture v2 passed21/21 across three contracts, including collection DELETE: owner no-step-up403, step-up200, scoped deletion200, repeat200, non-empty member/client/platform-admin denials403, cross-workspace404 and other-app count preserved. See `docs/GENERATION11_RESOURCE_RUNTIME.md` and versioned checks. No scan/worker, full-control, restart or deployed proof. Stable selected13-table metadata and fixture cleanup passed; volatile session restoration is not claimed.' },
  { id: 'MM-05', file: 'monitoring-maintenance.md', evidence: 'Source/mock repair now has actual bounded creation timing: generated-fixture v2 daily/weekly POST201 and DB readback24/168hour initial deltas, included in21/21contract checks. See `docs/GENERATION11_RESOURCE_RUNTIME.md`. Generated monitors were disabled/cleaned. No due forcing, native cadence, maintenance, worker, restart or published scheduling proof.' },
];
const aggregateFile = 'docs/FEATURE_MATRIX.md';
const ledgerFile = 'docs/FEATURE_AUDIT_REPORT.md';
let aggregate = await fs.readFile(aggregateFile, 'utf8');
let ledger = await fs.readFile(ledgerFile, 'utf8');
const history = [];
const pending = [];
for (const update of updates) {
  const file = `docs/feature-evidence/${update.file}`;
  const original = await fs.readFile(file, 'utf8');
  const matches = original.split('\n').filter(line => line.startsWith(`| ${update.id} |`));
  if (matches.length !== 1) throw new Error(`Expected exactly one row ${update.id}`);
  const before = matches[0];
  const cells = before.slice(2, -2).split(' | ');
  cells[cells.length - 1] = update.evidence;
  const after = `| ${cells.join(' | ')} |`;
  if (aggregate.split(before).length !== 2) throw new Error(`Missing unique aggregate row ${update.id}`);
  aggregate = aggregate.replace(before, after);
  const pattern = new RegExp(`(#### ${update.id} —[^\\n]*\\n)([\\s\\S]*?)(?=\\n#### |\\n### |$)`);
  let ledgerBefore;
  if (!pattern.test(ledger)) throw new Error(`Missing ledger ${update.id}`);
  ledger = ledger.replace(pattern, (_whole, heading, block) => {
    const status = /^- \*\*Current status \/ evidence boundary:\*\*.*$/m;
    const match = block.match(status);
    if (!match) throw new Error(`Missing ledger status ${update.id}`);
    ledgerBefore = match[0];
    return heading + block.replace(status, `- **Current status / evidence boundary:** ${update.evidence}`);
  });
  history.push({ id: update.id, file, before, after, ledgerBefore, originalRowSha256: createHash('sha256').update(before).digest('hex') });
  pending.push([file, original.replace(before, after)]);
}
for (const [file, text] of pending) await fs.writeFile(file, text);
await fs.writeFile(aggregateFile, aggregate);
await fs.writeFile(ledgerFile, ledger);
await fs.writeFile(output, JSON.stringify({ scope: 'Only three bounded live HTTP/DB contracts. No broad acceptance promotion; original row/ledger statements retained.', history }, null, 2) + '\n', { flag: 'wx' });
console.log(`Reconciled${history.length}live-contract rows; originals preserved at${output}`);
