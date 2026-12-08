/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { sql } from "drizzle-orm";
import {
  enqueueScan,
  recoverQueueLeases,
  startQueue,
  type QueueHandler,
  type QueueJob,
  type QueueJobContext,
} from "./queue";
import { execute, query } from "./db";
import { verifyOwnership, type VerificationApp } from "./verification";
import { loadScanInputs, purgeScanInputs } from "./resources";
import {
  buildScanEvidence,
  invalidatedScanRules,
  isSeededHistoryScan,
  normalizeCheckedRules,
  normalizeCheckStates,
  canConfirmFindingAbsent,
} from "./scan-evidence";
import type { ScanOptions, ScanResult } from "../../scanner/demo-engine";
import { ScanBudget } from "../../scanner/safe-scan";

const SEVERITIES = ["Critical", "High", "Medium", "Low", "Info"] as const;
const TERMINAL_SCAN_STATUSES = new Set(["completed", "cancelled", "failed"]);

type Row = Record<string, unknown>;
type ScanFinding = ScanResult["findings"][number];

type RunnerState = {
  workspaceId: number;
  scanId: number;
  jobId: number;
  scan: Row;
  app: Row;
  targetedRuleId?: string;
  findingId?: number;
};

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function json(value: unknown): string {
  return JSON.stringify(value ?? {});
}

function severityRank(value: unknown): number {
  const index = SEVERITIES.indexOf(
    String(value) as (typeof SEVERITIES)[number]
  );
  return index < 0 ? SEVERITIES.length : index;
}

function isMissingInputRule(ruleId: string): boolean {
  return ruleId === "KT-AC-002" || ruleId.startsWith("KT-SB-");
}

function futureDate(value: unknown): boolean {
  const timestamp =
    value instanceof Date ? value.getTime() : Date.parse(String(value ?? ""));
  return Number.isFinite(timestamp) && timestamp > Date.now();
}

function jobFence(state: RunnerState) {
  return sql`EXISTS (SELECT 1 FROM kote_jobs j WHERE j.id=${state.jobId} AND j.status='running' AND j.lease_until>CURRENT_TIMESTAMP)`;
}

async function loadRunnerState(job: QueueJob): Promise<RunnerState | null> {
  if (TERMINAL_SCAN_STATUSES.has(String(job.status))) return null;
  const scanId = num(job.payload.scanId);
  const workspaceId = num(job.workspaceId);
  if (!scanId || !workspaceId) return null;
  const rows = await query(
    sql`SELECT s.*,a.origin,a.scope_path,a.demo_key,a.verified,a.name AS app_name,a.platform FROM kote_scans s JOIN kote_apps a ON a.id=s.app_id WHERE s.id=${scanId} AND s.workspace_id=${workspaceId} LIMIT 1`
  );
  const scan = rows[0];
  if (!scan || TERMINAL_SCAN_STATUSES.has(String(scan.status))) return null;
  return {
    workspaceId,
    scanId,
    jobId: num(job.id),
    scan,
    app: scan,
    targetedRuleId:
      typeof job.payload.ruleId === "string" ? job.payload.ruleId : undefined,
    findingId:
      job.payload.findingId == null ? undefined : num(job.payload.findingId),
  };
}

async function assertPhaseFence(
  state: RunnerState,
  context: QueueJobContext
): Promise<void> {
  if (await context.isCancelled()) throw new Error("SCAN_CANCELLED");
  if (!(await context.isLeaseOwner())) throw new Error("LEASE_FENCED");
  const rows = await query(
    sql`SELECT status FROM kote_scans WHERE id=${state.scanId} AND workspace_id=${state.workspaceId} LIMIT 1`
  );
  const status = String(rows[0]?.status ?? "");
  if (status === "cancelled") throw new Error("SCAN_CANCELLED");
  if (!(status === "queued" || status === "running"))
    throw new Error("LEASE_FENCED");
}

/** Every runner persistence batch starts with this live lease/status fence. */
async function assertRunningFence(
  state: RunnerState,
  context: QueueJobContext
): Promise<void> {
  if (await context.isCancelled()) throw new Error("SCAN_CANCELLED");
  if (!(await context.isLeaseOwner())) throw new Error("LEASE_FENCED");
  const rows = await query(
    sql`SELECT status FROM kote_scans WHERE id=${state.scanId} AND workspace_id=${state.workspaceId} LIMIT 1`
  );
  const status = String(rows[0]?.status ?? "");
  if (status === "cancelled") throw new Error("SCAN_CANCELLED");
  if (status !== "running") throw new Error("LEASE_FENCED");
}

async function updatePhase(
  state: RunnerState,
  phase: string,
  context: QueueJobContext
): Promise<void> {
  await assertPhaseFence(state, context);
  await execute(
    sql`UPDATE kote_scans SET phase=${phase},status=CASE WHEN status='queued' THEN 'running' ELSE status END,started_at=COALESCE(started_at,CURRENT_TIMESTAMP) WHERE id=${state.scanId} AND workspace_id=${state.workspaceId} AND status IN ('queued','running') AND ${jobFence(state)}`
  );
  await assertRunningFence(state, context);
}

async function requestLogger(
  state: RunnerState,
  context: QueueJobContext,
  request: {
    method: string;
    url: string;
    purpose: string;
    statusCode: number | null;
    bytes: number;
    durationMs: number;
  }
): Promise<void> {
  await assertRunningFence(state, context);
  await execute(
    sql`INSERT INTO kote_scan_requests (workspace_id,scan_id,method,url,purpose,status_code,bytes,duration_ms)
      SELECT ${state.workspaceId},${state.scanId},${request.method},${request.url},${request.purpose},${request.statusCode},${num(request.bytes)},${num(request.durationMs)}
      FROM kote_scans s WHERE s.id=${state.scanId} AND s.workspace_id=${state.workspaceId} AND s.status='running' AND ${jobFence(state)}`
  );
  await execute(
    sql`UPDATE kote_scans SET requests=requests+1,bytes=bytes+${num(request.bytes)},pages=pages+${request.purpose.includes("home") ? 1 : 0} WHERE id=${state.scanId} AND workspace_id=${state.workspaceId} AND status='running' AND ${jobFence(state)}`
  );
}

async function scannerFunction(): Promise<
  (...args: unknown[]) => Promise<ScanResult>
> {
  const scanner = (await import(
    "../../scanner/demo-engine"
  )) as typeof import("../../scanner/demo-engine") & {
    scanDemoApp7thScanOptions?: (...args: unknown[]) => Promise<ScanResult>;
  };
  return (
    scanner.scanDemoApp7thScanOptions ??
    (scanner.scanDemoApp as unknown as (
      ...args: unknown[]
    ) => Promise<ScanResult>)
  );
}

function scanOptions(
  state: RunnerState,
  inputs: Awaited<ReturnType<typeof loadScanInputs>>
): ScanOptions {
  const profile = String(state.scan.profile) as ScanOptions["profile"];
  const consents = (
    typeof state.scan.consents === "string"
      ? JSON.parse(state.scan.consents)
      : (state.scan.consents ?? {})
  ) as ScanOptions["consents"];
  const accounts = inputs.testAccounts.map(account => ({
    email: account.username,
    password: account.password,
    label: account.label,
  }));
  return {
    profile,
    consents,
    testAccounts: accounts.length >= 2 ? accounts : undefined,
    policyExport: inputs.policyExport ?? undefined,
    ruleId: state.targetedRuleId,
  };
}

function assertTargetedInputs(
  state: RunnerState,
  options: ScanOptions,
  inputs: Awaited<ReturnType<typeof loadScanInputs>>
): void {
  const profile = String(state.scan.profile);
  const ruleId = state.targetedRuleId;
  if (
    (profile === "two-account" ||
      profile === "full" ||
      ruleId === "KT-AC-002") &&
    inputs.testAccounts.length < 2
  )
    throw new Error(
      "MISSING_TEST_INPUT: two test accounts are required for this check"
    );
  if (
    ruleId &&
    isMissingInputRule(ruleId) &&
    ruleId.startsWith("KT-SB-") &&
    !inputs.policyExport &&
    profile === "standard"
  )
    throw new Error(
      "MISSING_TEST_INPUT: a policy export is required for this targeted Supabase check"
    );
  void options;
}

type FindingRow = Row & { scan_consents?: unknown };

async function actualFindingRows(state: RunnerState): Promise<FindingRow[]> {
  const rows = await query<FindingRow>(
    sql`SELECT f.*,s.consents AS scan_consents FROM kote_findings f JOIN kote_scans s ON s.id=f.scan_id WHERE f.workspace_id=${state.workspaceId} AND f.app_id=${num(state.scan.app_id)}`
  );
  return rows.filter(
    row =>
      !isSeededHistoryScan({ consents: row.scan_consents }) &&
      !invalidatedScanRules({ consents: row.scan_consents }).includes(
        String(row.rule_id)
      )
  );
}

function latestByFingerprint(rows: FindingRow[]): Map<string, FindingRow> {
  const latest = new Map<string, FindingRow>();
  for (const row of rows) {
    const fingerprint = String(row.fingerprint ?? "");
    const previous = latest.get(fingerprint);
    if (!previous || num(row.id) > num(previous.id))
      latest.set(fingerprint, row);
  }
  return latest;
}

function nextFindingState(previous: FindingRow | undefined): {
  status: string;
  statusReason: unknown;
  acceptedUntil: unknown;
} {
  if (!previous)
    return { status: "open", statusReason: null, acceptedUntil: null };
  const status = String(previous.status);
  if (status === "falsePositive") {
    return {
      status,
      statusReason: previous.status_reason ?? null,
      acceptedUntil: null,
    };
  }
  if (status === "acceptedRisk" && futureDate(previous.accepted_until)) {
    return {
      status,
      statusReason: previous.status_reason ?? null,
      acceptedUntil: previous.accepted_until,
    };
  }
  if (status === "fixed")
    return { status: "reopened", statusReason: null, acceptedUntil: null };
  if (status === "open" || status === "reopened") {
    return {
      status,
      statusReason: previous.status_reason ?? null,
      acceptedUntil: null,
    };
  }
  return { status: "open", statusReason: null, acceptedUntil: null };
}

async function persistFindings(
  state: RunnerState,
  context: QueueJobContext,
  result: ScanResult
): Promise<void> {
  await assertRunningFence(state, context);
  const checkedRules = normalizeCheckedRules(result.checkedRules);
  const allActual = await actualFindingRows(state);
  const previousByFingerprint = latestByFingerprint(
    allActual.filter(row => num(row.scan_id) !== state.scanId)
  );
  const findingsByFingerprint = new Map<string, ScanFinding>();
  for (const finding of result.findings)
    findingsByFingerprint.set(finding.fingerprint, finding);
  for (const finding of findingsByFingerprint.values()) {
    await assertRunningFence(state, context);
    const previous = previousByFingerprint.get(finding.fingerprint);
    const next = nextFindingState(previous);
    const firstSeenScanId = previous
      ? num(previous.first_seen_scan_id, state.scanId)
      : state.scanId;
    await execute(
      sql`INSERT INTO kote_findings (workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,location,evidence_redacted,status,status_reason,accepted_until,first_seen_scan_id,last_seen_scan_id,fixed_scan_id)
        SELECT ${state.workspaceId},${num(state.scan.app_id)},${state.scanId},${finding.ruleId},${finding.severity},${finding.confidence},${finding.fingerprint},${json(finding.location)},${json(finding.evidenceRedacted)},${next.status},${next.statusReason},${next.acceptedUntil},${firstSeenScanId},${state.scanId},NULL
        FROM kote_scans s WHERE s.id=${state.scanId} AND s.workspace_id=${state.workspaceId} AND s.status='running' AND ${jobFence(state)}
        ON DUPLICATE KEY UPDATE rule_id=VALUES(rule_id),severity=VALUES(severity),confidence=VALUES(confidence),location=VALUES(location),evidence_redacted=VALUES(evidence_redacted),status=VALUES(status),status_reason=VALUES(status_reason),accepted_until=VALUES(accepted_until),last_seen_scan_id=VALUES(last_seen_scan_id),fixed_scan_id=NULL`
    );
    if (next.status === "reopened") {
      await assertRunningFence(state, context);
      await execute(
        sql`INSERT INTO kote_alerts (workspace_id,app_id,kind,payload)
          SELECT ${state.workspaceId},${num(state.scan.app_id)},'finding.reopened',${json({ ruleId: finding.ruleId, fingerprint: finding.fingerprint, scanId: state.scanId })}
          FROM kote_scans s WHERE s.id=${state.scanId} AND s.status='running' AND ${jobFence(state)}`
      );
    }
  }

  const seen = new Set(findingsByFingerprint.keys());
  for (const finding of allActual) {
    if (
      num(finding.scan_id) === state.scanId ||
      seen.has(String(finding.fingerprint)) ||
      !canConfirmFindingAbsent(
        String(finding.rule_id),
        String(finding.fingerprint),
        checkedRules,
        result.confirmedAbsentFingerprints
      )
    )
      continue;
    if (!["open", "reopened"].includes(String(finding.status))) continue;
    await assertRunningFence(state, context);
    await execute(
      sql`UPDATE kote_findings SET status='fixed',fixed_scan_id=${state.scanId},last_seen_scan_id=${state.scanId} WHERE id=${num(finding.id)} AND workspace_id=${state.workspaceId} AND status IN ('open','reopened') AND EXISTS (SELECT 1 FROM kote_scans s WHERE s.id=${state.scanId} AND s.status='running') AND ${jobFence(state)}`
    );
  }

  await assertRunningFence(state, context);
  const openRows = [
    ...latestByFingerprint(await actualFindingRows(state)).values(),
  ].filter(row => ["open", "reopened"].includes(String(row.status)));
  const bySeverity = new Map<string, number>();
  for (const row of openRows)
    bySeverity.set(
      String(row.severity),
      (bySeverity.get(String(row.severity)) ?? 0) + 1
    );
  const highest = [...bySeverity.keys()].sort(
    (a, b) => severityRank(a) - severityRank(b)
  )[0];
  const risk = !highest || highest === "Info" ? "Clear" : highest;
  await execute(
    sql`UPDATE kote_apps SET risk_level=${risk},last_scan_id=${state.scanId},verified=true WHERE id=${num(state.scan.app_id)} AND workspace_id=${state.workspaceId} AND ${jobFence(state)}`
  );
  await execute(
    sql`INSERT INTO kote_audit_log (workspace_id,action,resource,resource_id,meta) VALUES (${state.workspaceId},'scan.risk_updated','app',${num(state.scan.app_id)},JSON_OBJECT('scanId',${state.scanId},'risk',${risk},'openFindings',${openRows.length}))`
  );
  await assertRunningFence(state, context);
  try {
    await execute(
      sql`INSERT INTO kote_badges (workspace_id,app_id,slug,state,last_rendered_at)
        SELECT ${state.workspaceId},${num(state.scan.app_id)},${`app-${num(state.scan.app_id)}`},${risk === "Clear" || risk === "Info" ? "checked" : "issues"},CURRENT_TIMESTAMP
        FROM kote_scans s WHERE s.id=${state.scanId} AND s.status='running' AND ${jobFence(state)}
        ON DUPLICATE KEY UPDATE state=VALUES(state),last_rendered_at=CURRENT_TIMESTAMP`
    );
  } catch {
    // Public resource schema is mounted during bootstrap; a partially upgraded DB should not lose a scan.
  }
  for (const [severity, count] of bySeverity) {
    if (!["Critical", "High"].includes(severity)) continue;
    await assertRunningFence(state, context);
    await execute(
      sql`INSERT INTO kote_alerts (workspace_id,app_id,kind,payload)
        SELECT ${state.workspaceId},${num(state.scan.app_id)},'risk.changed',${json({ severity, count, scanId: state.scanId })}
        FROM kote_scans s WHERE s.id=${state.scanId} AND s.status='running' AND ${jobFence(state)}`
    );
  }
}

async function completeScan(
  state: RunnerState,
  context: QueueJobContext,
  result: ScanResult
): Promise<void> {
  await assertRunningFence(state, context);
  const checkedRules = normalizeCheckedRules(result.checkedRules);
  const requestTotals = await query<Row>(
    sql`SELECT COUNT(*) AS request_count,COALESCE(SUM(bytes),0) AS byte_count FROM kote_scan_requests WHERE workspace_id=${state.workspaceId} AND scan_id=${state.scanId}`
  );
  const persistedRequests = num(requestTotals[0]?.request_count);
  const persistedBytes = num(requestTotals[0]?.byte_count);
  await execute(
    sql`UPDATE kote_scans SET status='completed',phase='report',finished_at=CURRENT_TIMESTAMP,pages=${result.pages},requests=${persistedRequests},bytes=${persistedBytes},checked_rules=${JSON.stringify(checkedRules)},consents=JSON_SET(COALESCE(consents,JSON_OBJECT()),'$.executionCheckStates',JSON_EXTRACT(${JSON.stringify(normalizeCheckStates(result.checkStates))},'$')),error=NULL WHERE id=${state.scanId} AND workspace_id=${state.workspaceId} AND status='running' AND ${jobFence(state)}`
  );
}

async function markFailedIfOwned(
  state: RunnerState,
  context: QueueJobContext,
  status: "cancelled" | "failed",
  message: string
): Promise<void> {
  if (await context.isCancelled().catch(() => true)) return;
  if (!(await context.isLeaseOwner().catch(() => false))) return;
  await execute(
    sql`UPDATE kote_scans SET status=${status},error=${message},finished_at=CURRENT_TIMESTAMP WHERE id=${state.scanId} AND workspace_id=${state.workspaceId} AND status IN ('queued','running') AND ${jobFence(state)}`
  ).catch(() => undefined);
}

export const runScanJob: QueueHandler = async (job, context) => {
  if (TERMINAL_SCAN_STATUSES.has(String(job.status))) return;
  const state = await loadRunnerState(job);
  if (!state) return;
  const app = state.app;
  let completed = false;
  try {
    await updatePhase(state, "verify", context);
    const budget = new ScanBudget();
    const verified = await verifyOwnership(
      app as VerificationApp,
      state.workspaceId,
      request => requestLogger(state, context, request),
      { budget }
    );
    if (!verified) throw new Error("OWNERSHIP_NOT_VERIFIED");
    await assertRunningFence(state, context);
    const inputs = await loadScanInputs(state.workspaceId, num(app.app_id));
    const options = {
      ...scanOptions(state, inputs),
      budget,
      ownershipAlreadyVerified: true,
    };
    assertTargetedInputs(state, options, inputs);
    const scan = await scannerFunction();
    const result = await scan(
      String(app.origin),
      String(app.scope_path ?? "/"),
      String(app.demo_key ?? "external"),
      (phase: string) => updatePhase(state, phase, context),
      (request: {
        method: string;
        url: string;
        purpose: string;
        statusCode: number | null;
        bytes: number;
        durationMs: number;
      }) => requestLogger(state, context, request),
      async () => context.isCancelled(),
      options
    );
    await assertRunningFence(state, context);
    await persistFindings(state, context, result);
    await completeScan(state, context, result);
    completed = true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "SCAN_FAILED";
    await markFailedIfOwned(
      state,
      context,
      message === "SCAN_CANCELLED" ? "cancelled" : "failed",
      message
    );
    if (message === "SCAN_CANCELLED") return;
    throw error;
  } finally {
    let consents: Record<string, unknown> = {};
    try {
      consents = (
        typeof state.scan.consents === "string"
          ? JSON.parse(state.scan.consents)
          : (state.scan.consents ?? {})
      ) as Record<string, unknown>;
    } catch {
      consents = {};
    }
    await purgeScanInputs(
      state.workspaceId,
      num(app.app_id),
      consents.keepTestAccounts === true
    ).catch(() => undefined);
    if (!completed) await context.heartbeat().catch(() => undefined);
  }
};

let queueHandle: { stop: () => void; workerId: string } | undefined;

async function cancelTerminalScanJobs(): Promise<void> {
  await execute(
    sql`UPDATE kote_jobs j JOIN kote_scans s ON s.id=JSON_UNQUOTE(JSON_EXTRACT(j.payload,'$.scanId')) AND s.workspace_id=j.workspace_id
      SET j.status='cancelled',j.finished_at=COALESCE(j.finished_at,CURRENT_TIMESTAMP),j.locked_by=NULL,j.lease_until=NULL,j.error='SCAN_TERMINAL'
      WHERE j.kind='scan' AND j.status IN ('queued','running') AND s.status IN ('completed','cancelled','failed')`
  );
}

export async function startKoteScanQueue(): Promise<{
  stop: () => void;
  workerId: string;
}> {
  if (queueHandle) return queueHandle;
  await recoverQueueLeases();
  await cancelTerminalScanJobs();
  queueHandle = startQueue(runScanJob, {
    workerId: `kote-scan-${process.pid}`,
  });
  return queueHandle;
}

export async function enqueueScanJob(
  workspaceId: number,
  scanId: number,
  extra: { ruleId?: string; findingId?: number } = {}
): Promise<QueueJob> {
  return enqueueScan(workspaceId, scanId, extra);
}

/** Evidence metadata for API/resource/report callers; seeded history is never live evidence. */
export { buildScanEvidence };
