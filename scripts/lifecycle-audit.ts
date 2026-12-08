/*!
 * Kote workspace lifecycle audit · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 *
 * Reusable managed-database QA. This script creates only fresh fixture IDs, never
 * resets or deletes baseline workspaces/users, never starts a queue worker, and
 * writes docs/LIFECYCLE_TEST_REPORT.md with redacted assertion metadata.
 */
import "dotenv/config";
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "../server/db";
import { deleteWorkspace, resetDemoWorkspace, WorkspaceLifecycleError } from "../server/kote/workspace-lifecycle";
import { ensureQueueSchema } from "../server/kote/queue";
import { execute, hashToken, query } from "../server/kote/db";

type Row = Record<string, unknown>;
type CheckStatus = "pass" | "fail" | "skip";
type Check = {
  name: string;
  status: CheckStatus;
  durationMs: number;
  details?: Record<string, unknown>;
};
type FixtureIds = {
  userId: number | null;
  workspaceA: number | null;
  workspaceB: number | null;
  appA: number | null;
  appB: number | null;
  clientA: number | null;
  clientB: number | null;
  scanA: number | null;
  scanB: number | null;
  jobA: number | null;
  jobB: number | null;
};
type Snapshot = { count: number; fingerprint: string };

type FixtureSecret = {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
};

const REPORT_PATH = path.resolve(process.cwd(), "docs/LIFECYCLE_TEST_REPORT.md");
const BASELINE_WORKSPACES = new Set([1, 2]);
const FUTURE_RUN_AT = "2037-01-01 00:00:00";
const checks: Check[] = [];
const fixture: FixtureIds = {
  userId: null,
  workspaceA: null,
  workspaceB: null,
  appA: null,
  appB: null,
  clientA: null,
  clientB: null,
  scanA: null,
  scanB: null,
  jobA: null,
  jobB: null,
};
const cleanupErrors: string[] = [];
const runId = randomUUID();
const fixtureEmail = `lifecycle-audit-${runId}@invalid.example`;
const fixturePasswordHash = "$2b$12$7dQv7s8mYvZQ8X5y2d4c0eR6mP0J9kX2vK4sE8nL6qA1wC3hB5uG2";
const CHILD_TABLES = [
  "kote_test_accounts",
  "kote_policy_exports",
  "kote_share_links",
  "kote_badges",
  "kote_outbox",
  "kote_job_runs",
  "kote_jobs",
  "kote_fixes",
  "kote_findings",
  "kote_scan_requests",
  "kote_scans",
  "kote_monitors",
  "kote_alerts",
  "kote_verifications",
  "kote_integrations",
  "kote_apps",
  "kote_clients",
  "kote_audit_log",
  "kote_password_tokens",
  "kote_sessions",
  "kote_workspace_settings",
  "kote_memberships",
] as const;
const WORKSPACE_SNAPSHOT_TABLES = [
  ...CHILD_TABLES,
  "kote_workspaces",
] as const;

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function rows<T extends Row = Row>(result: unknown): T[] {
  if (Array.isArray(result))
    return (Array.isArray(result[0]) ? result[0] : result) as T[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown[] }).rows))
    return (result as { rows: T[] }).rows;
  return [];
}

function redactedText(value: unknown): string {
  const text = value instanceof Error ? value.message : String(value ?? "unknown");
  return text
    .replace(/(password|token|secret|cookie|authorization|api[_-]?key|ciphertext|iv|auth[_-]?tag)\s*[:=]\s*[^,;\s]+/gi, "$1=[REDACTED]")
    .slice(0, 320);
}

function safeDetails(value: unknown): unknown {
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return redactedText(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return "[REDACTED_BINARY]";
  if (Array.isArray(value)) return value.slice(0, 40).map(safeDetails);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Row)) {
      if (/password|token|secret|cookie|authorization|api[_-]?key|ciphertext|iv|auth[_-]?tag|hash/i.test(key)) out[key] = "[REDACTED]";
      else out[key] = safeDetails(item);
    }
    return out;
  }
  return redactedText(value);
}

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return Buffer.from(value).toString("hex");
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Row).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

function record(name: string, started: number, ok: boolean, details?: unknown): void {
  const check: Check = {
    name,
    status: ok ? "pass" : "fail",
    durationMs: Date.now() - started,
  };
  if (details !== undefined) check.details = safeDetails(details) as Record<string, unknown>;
  checks.push(check);
  console.log(`${check.status.toUpperCase()} ${name}`);
}

function skip(name: string, details: unknown): void {
  checks.push({ name, status: "skip", durationMs: 0, details: safeDetails(details) as Record<string, unknown> });
  console.log(`SKIP ${name}`);
}

async function checked<T>(name: string, operation: () => Promise<T>, assertion: (value: T) => boolean, details?: (value: T) => unknown): Promise<T> {
  const started = Date.now();
  try {
    const value = await operation();
    const ok = assertion(value);
    record(name, started, ok, details ? details(value) : undefined);
    if (!ok) throw new Error(`ASSERTION_FAILED:${name}`);
    return value;
  } catch (error) {
    if (!checks.some(check => check.name === name && check.durationMs >= 0 && check.status === "fail")) record(name, started, false, { error: redactedText(error) });
    throw error;
  }
}

function assertFreshWorkspace(workspaceId: number | null): asserts workspaceId is number {
  if (!workspaceId || workspaceId <= 2 || BASELINE_WORKSPACES.has(workspaceId)) throw new Error("FIXTURE_WORKSPACE_NOT_FRESH");
}

function assertFreshUser(userId: number | null): asserts userId is number {
  if (!userId || userId <= 0) throw new Error("FIXTURE_USER_NOT_CREATED");
}

function encryptFixtureSecret(plaintext: string): FixtureSecret {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  key.fill(0);
  return { ciphertext, iv, authTag };
}

async function insertAndReadId(statement: ReturnType<typeof sql>, table: string, lookup: ReturnType<typeof sql>): Promise<number> {
  await execute(statement);
  const found = await query(lookup);
  const id = numberValue(found[0]?.id);
  if (!id) throw new Error(`FIXTURE_INSERT_ID_MISSING:${table}`);
  return id;
}

async function snapshotRows(statement: ReturnType<typeof sql>): Promise<Snapshot> {
  const result = await query(statement);
  return { count: result.length, fingerprint: fingerprint(result) };
}

async function snapshotWorkspace(workspaceId: number): Promise<Record<string, Snapshot>> {
  const snapshot: Record<string, Snapshot> = {};
  for (const table of WORKSPACE_SNAPSHOT_TABLES)
    snapshot[table] = table === "kote_workspaces"
      ? await snapshotRows(sql`SELECT * FROM kote_workspaces WHERE id=${workspaceId}`)
      : await snapshotRows(sql.raw(`SELECT * FROM ${table} WHERE workspace_id=${workspaceId}`));
  return snapshot;
}

async function snapshotUser(userId: number): Promise<Snapshot> {
  return snapshotRows(sql`SELECT id,email,name,password_hash,platform_role,theme,failed_logins,locked_until,created_at,updated_at FROM kote_users WHERE id=${userId}`);
}

async function snapshotRules(): Promise<Snapshot> {
  return snapshotRows(sql`SELECT * FROM kote_rules ORDER BY id`);
}

function snapshotsEqual(left: Record<string, Snapshot>, right: Record<string, Snapshot>): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

async function tableCount(table: string, workspaceId: number): Promise<number> {
  const found = await query(sql.raw(`SELECT COUNT(*) AS count FROM ${table} WHERE workspace_id=${workspaceId}`));
  return numberValue(found[0]?.count);
}

async function createFixture(): Promise<void> {
  const userRows = await query(sql`SELECT id FROM kote_users WHERE email=${fixtureEmail} LIMIT 1`);
  if (userRows.length) throw new Error("FIXTURE_EMAIL_COLLISION");
  fixture.userId = await insertAndReadId(
    sql`INSERT INTO kote_users (email,name,password_hash,platform_role,theme) VALUES (${fixtureEmail},'Lifecycle Audit User',${fixturePasswordHash},'user','light')`,
    "kote_users",
    sql`SELECT id FROM kote_users WHERE email=${fixtureEmail} LIMIT 1`
  );
  assertFreshUser(fixture.userId);

  const workspaceNameA = `Lifecycle Audit A ${runId}`;
  const workspaceNameB = `Lifecycle Audit B ${runId}`;
  fixture.workspaceA = await insertAndReadId(
    sql`INSERT INTO kote_workspaces (name,plan,agency,watermark_on) VALUES (${workspaceNameA},'standard',false,true)`,
    "kote_workspaces",
    sql`SELECT id FROM kote_workspaces WHERE name=${workspaceNameA} LIMIT 1`
  );
  fixture.workspaceB = await insertAndReadId(
    sql`INSERT INTO kote_workspaces (name,plan,agency,watermark_on) VALUES (${workspaceNameB},'standard',false,true)`,
    "kote_workspaces",
    sql`SELECT id FROM kote_workspaces WHERE name=${workspaceNameB} LIMIT 1`
  );
  assertFreshWorkspace(fixture.workspaceA);
  assertFreshWorkspace(fixture.workspaceB);

  await execute(sql`INSERT INTO kote_memberships (workspace_id,user_id,role) VALUES (${fixture.workspaceA},${fixture.userId},'owner'),(${fixture.workspaceB},${fixture.userId},'owner')`);
  await execute(sql`INSERT INTO kote_workspace_settings (workspace_id,retention_days,notifications) VALUES (${fixture.workspaceA},17,JSON_OBJECT('audit',true)),(${fixture.workspaceB},23,JSON_OBJECT('control',true))`);

  fixture.clientA = await insertAndReadId(
    sql`INSERT INTO kote_clients (workspace_id,name,contact) VALUES (${fixture.workspaceA},'Lifecycle Audit Client A',${fixtureEmail})`,
    "kote_clients",
    sql`SELECT id FROM kote_clients WHERE workspace_id=${fixture.workspaceA} AND name='Lifecycle Audit Client A' LIMIT 1`
  );
  fixture.clientB = await insertAndReadId(
    sql`INSERT INTO kote_clients (workspace_id,name,contact) VALUES (${fixture.workspaceB},'Lifecycle Audit Client B',${fixtureEmail})`,
    "kote_clients",
    sql`SELECT id FROM kote_clients WHERE workspace_id=${fixture.workspaceB} AND name='Lifecycle Audit Client B' LIMIT 1`
  );
  fixture.appA = await insertAndReadId(
    sql`INSERT INTO kote_apps (workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,tags,risk_level,verified) VALUES (${fixture.workspaceA},${fixture.clientA},'Lifecycle Audit App A','https://lifecycle-a.example','/','other',75,JSON_ARRAY('audit'),'High',false)`,
    "kote_apps",
    sql`SELECT id FROM kote_apps WHERE workspace_id=${fixture.workspaceA} AND name='Lifecycle Audit App A' LIMIT 1`
  );
  fixture.appB = await insertAndReadId(
    sql`INSERT INTO kote_apps (workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,tags,risk_level,verified) VALUES (${fixture.workspaceB},${fixture.clientB},'Lifecycle Audit App B','https://lifecycle-b.example','/','other',75,JSON_ARRAY('control'),'Medium',false)`,
    "kote_apps",
    sql`SELECT id FROM kote_apps WHERE workspace_id=${fixture.workspaceB} AND name='Lifecycle Audit App B' LIMIT 1`
  );

  await execute(sql`INSERT INTO kote_verifications (workspace_id,app_id,method,token_hash,token_hint,status,evidence) VALUES (${fixture.workspaceA},${fixture.appA},'file',${hashToken(`audit-verification-${runId}`)},'audit…hash','pending',JSON_OBJECT('fixture',true)),(${fixture.workspaceB},${fixture.appB},'file',${hashToken(`control-verification-${runId}`)},'control…hash','pending',JSON_OBJECT('fixture',true))`);
  fixture.scanA = await insertAndReadId(
    sql`INSERT INTO kote_scans (workspace_id,app_id,profile,consents,status) VALUES (${fixture.workspaceA},${fixture.appA},'standard',JSON_OBJECT('ownership',true),'queued')`,
    "kote_scans",
    sql`SELECT id FROM kote_scans WHERE workspace_id=${fixture.workspaceA} AND app_id=${fixture.appA} ORDER BY id DESC LIMIT 1`
  );
  fixture.scanB = await insertAndReadId(
    sql`INSERT INTO kote_scans (workspace_id,app_id,profile,consents,status) VALUES (${fixture.workspaceB},${fixture.appB},'standard',JSON_OBJECT('ownership',true),'queued')`,
    "kote_scans",
    sql`SELECT id FROM kote_scans WHERE workspace_id=${fixture.workspaceB} AND app_id=${fixture.appB} ORDER BY id DESC LIMIT 1`
  );
  await execute(sql`INSERT INTO kote_scan_requests (workspace_id,scan_id,method,url,purpose,status_code) VALUES (${fixture.workspaceA},${fixture.scanA},'GET','https://lifecycle-a.example','fixture request',200),(${fixture.workspaceB},${fixture.scanB},'GET','https://lifecycle-b.example','fixture request',200)`);
  await execute(sql`INSERT INTO kote_findings (workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,location,evidence_redacted,status,first_seen_scan_id,last_seen_scan_id) VALUES (${fixture.workspaceA},${fixture.appA},${fixture.scanA},'KT-SEC-001','High',91,${hashToken(`finding-a-${runId}`)},JSON_OBJECT('path','/fixture/a'),${JSON.stringify({ masked: "fixture evidence" })},'open',${fixture.scanA},${fixture.scanA}),(${fixture.workspaceB},${fixture.appB},${fixture.scanB},'KT-SEC-001','Medium',88,${hashToken(`finding-b-${runId}`)},JSON_OBJECT('path','/fixture/b'),${JSON.stringify({ masked: "control evidence" })},'open',${fixture.scanB},${fixture.scanB})`);

  const sessionA = `audit-session-a-${runId}`;
  const sessionB = `audit-session-b-${runId}`;
  const resetA = `audit-reset-a-${runId}`;
  const resetB = `audit-reset-b-${runId}`;
  await execute(sql`INSERT INTO kote_sessions (user_id,token_hash,expires_at,workspace_id) VALUES (${fixture.userId},${hashToken(sessionA)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR),${fixture.workspaceA}),(${fixture.userId},${hashToken(sessionB)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR),${fixture.workspaceB})`);
  await execute(sql`INSERT INTO kote_password_tokens (user_id,kind,token_hash,expires_at,workspace_id,email) VALUES (${fixture.userId},'reset',${hashToken(resetA)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 MINUTE),${fixture.workspaceA},${fixtureEmail}),(${fixture.userId},'reset',${hashToken(resetB)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 MINUTE),${fixture.workspaceB},${fixtureEmail})`);

  fixture.jobA = await insertAndReadId(
    sql`INSERT INTO kote_jobs (workspace_id,job_key,kind,payload,status,max_attempts,run_after) VALUES (${fixture.workspaceA},${`lifecycle-a-${runId}`},'maintenance',JSON_OBJECT('fixture',true),'queued',3,${FUTURE_RUN_AT})`,
    "kote_jobs",
    sql`SELECT id FROM kote_jobs WHERE job_key=${`lifecycle-a-${runId}`} LIMIT 1`
  );
  fixture.jobB = await insertAndReadId(
    sql`INSERT INTO kote_jobs (workspace_id,job_key,kind,payload,status,max_attempts,run_after) VALUES (${fixture.workspaceB},${`lifecycle-b-${runId}`},'maintenance',JSON_OBJECT('fixture',true),'queued',3,${FUTURE_RUN_AT})`,
    "kote_jobs",
    sql`SELECT id FROM kote_jobs WHERE job_key=${`lifecycle-b-${runId}`} LIMIT 1`
  );
  await execute(sql`INSERT INTO kote_job_runs (job_id,workspace_id,kind,status,attempt,worker_id,metadata) VALUES (${fixture.jobA},${fixture.workspaceA},'maintenance','completed',1,'audit-fixture',JSON_OBJECT('fixture',true)),(${fixture.jobB},${fixture.workspaceB},'maintenance','completed',1,'audit-fixture',JSON_OBJECT('fixture',true))`);

  const shareA = `audit-share-a-${runId}`;
  const shareB = `audit-share-b-${runId}`;
  await execute(sql`INSERT INTO kote_share_links (workspace_id,token_hash,scope,app_id,scan_id,expires_at) VALUES (${fixture.workspaceA},${hashToken(shareA)},'scan',${fixture.appA},${fixture.scanA},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY)),(${fixture.workspaceB},${hashToken(shareB)},'scan',${fixture.appB},${fixture.scanB},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY))`);

  const credentialA = encryptFixtureSecret(`fixture-secret-a-${runId}`);
  const credentialB = encryptFixtureSecret(`fixture-secret-b-${runId}`);
  await execute(sql`INSERT INTO kote_test_accounts (workspace_id,app_id,label,username,password_ciphertext,password_iv,password_auth_tag,delete_after) VALUES (${fixture.workspaceA},${fixture.appA},'Audit credential A',${`fixture-a-${runId}@invalid.example`},${credentialA.ciphertext},${credentialA.iv},${credentialA.authTag},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY)),(${fixture.workspaceB},${fixture.appB},'Audit credential B',${`fixture-b-${runId}@invalid.example`},${credentialB.ciphertext},${credentialB.iv},${credentialB.authTag},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY))`);
  await execute(sql`INSERT INTO kote_policy_exports (workspace_id,app_id,uploaded_by,policy_ciphertext,policy_iv,policy_auth_tag,delete_after) VALUES (${fixture.workspaceA},${fixture.appA},${fixture.userId},${credentialA.ciphertext},${credentialA.iv},${credentialA.authTag},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY)),(${fixture.workspaceB},${fixture.appB},${fixture.userId},${credentialB.ciphertext},${credentialB.iv},${credentialB.authTag},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY))`);
  await execute(sql`INSERT INTO kote_integrations (workspace_id,kind,status,simulated,config) VALUES (${fixture.workspaceA},'github','configured_simulated',true,JSON_OBJECT('fixture',true)),(${fixture.workspaceB},'github','configured_simulated',true,JSON_OBJECT('fixture',true))`);
}

async function expectLifecycleError(name: string, operation: () => Promise<unknown>, expectedStatus: number, expectedCode: string): Promise<void> {
  const started = Date.now();
  try {
    await operation();
    record(name, started, false, { error: "EXPECTED_LIFECYCLE_ERROR_NOT_THROWN", expectedStatus, expectedCode });
    throw new Error(`EXPECTED_LIFECYCLE_ERROR_NOT_THROWN:${name}`);
  } catch (error) {
    const ok = error instanceof WorkspaceLifecycleError && error.status === expectedStatus && error.code === expectedCode;
    record(name, started, ok, { status: error instanceof WorkspaceLifecycleError ? error.status : "unknown", code: error instanceof WorkspaceLifecycleError ? error.code : "unknown" });
    if (!ok) throw error;
  }
}

async function cleanupWorkspace(workspaceId: number | null): Promise<void> {
  if (!workspaceId || BASELINE_WORKSPACES.has(workspaceId)) return;
  for (const table of CHILD_TABLES) {
    try {
      await execute(sql.raw(`DELETE FROM ${table} WHERE workspace_id=${workspaceId}`));
    } catch (error) {
      cleanupErrors.push(`${table}:${redactedText(error)}`);
    }
  }
  try {
    await execute(sql`DELETE FROM kote_workspaces WHERE id=${workspaceId}`);
  } catch (error) {
    cleanupErrors.push(`kote_workspaces:${redactedText(error)}`);
  }
}

async function cleanupFixture(): Promise<void> {
  await cleanupWorkspace(fixture.workspaceA);
  await cleanupWorkspace(fixture.workspaceB);
  if (fixture.userId && fixture.userId > 0) {
    for (const statement of [
      sql`DELETE FROM kote_password_tokens WHERE user_id=${fixture.userId}`,
      sql`DELETE FROM kote_sessions WHERE user_id=${fixture.userId}`,
      sql`DELETE FROM kote_memberships WHERE user_id=${fixture.userId}`,
      sql`DELETE FROM kote_users WHERE id=${fixture.userId}`,
    ]) {
      try {
        await execute(statement);
      } catch (error) {
        cleanupErrors.push(`user_cleanup:${redactedText(error)}`);
      }
    }
  }
}

function markdownReport(metadata: Record<string, unknown>): string {
  const pass = checks.filter(check => check.status === "pass").length;
  const fail = checks.filter(check => check.status === "fail").length;
  const skipped = checks.filter(check => check.status === "skip").length;
  const lines = [
    "<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->",
    "# Workspace lifecycle managed-database audit",
    "",
    `Run **${metadata.runId}** completed with **${pass} passed**, **${fail} failed**, and **${skipped} skipped** assertions. Exit status is strict: any failed assertion or cleanup error returns non-zero.`,
    "",
    "## Safety boundary",
    "",
    "This audit creates a fresh user and two fresh workspaces only. It never resets, deletes, or mutates baseline workspace IDs 1/2, existing authentication, rules, history, scans, or settings. It does not start a queue worker. Both fixture jobs use a future `run_after` timestamp (2037-01-01), so current/new workers cannot execute them during the audit.",
    "",
    "The full demo reset flow is **not run**: `resetDemoWorkspace` is asserted only for the expected `403 DEMO_ONLY` guard on a fresh non-demo workspace. A successful demo reset remains unproven because touching baseline workspaces 1/2 is intentionally disabled.",
    "",
    "## Assertions",
    "",
    "| Assertion | Status | Duration | Details |",
    "|---|---:|---:|---|",
    ...checks.map(check => `| ${check.name} | ${check.status} | ${check.durationMs} ms | ${check.details ? `\`${JSON.stringify(check.details).replaceAll("|", "\\|")}\`` : ""} |`),
    "",
    "## Redacted execution metadata (JSON)",
    "",
    "```json",
    JSON.stringify({ ...metadata, checks }, null, 2),
    "```",
    "",
  ];
  return lines.join("\n");
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL_REQUIRED");
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");

  await checked("queue_schema_ready_without_worker_start", async () => {
    await ensureQueueSchema();
    return true;
  }, value => value === true);

  await createFixture();
  assertFreshUser(fixture.userId);
  assertFreshWorkspace(fixture.workspaceA);
  assertFreshWorkspace(fixture.workspaceB);
  const workspaceA = fixture.workspaceA;
  const workspaceB = fixture.workspaceB;
  const userId = fixture.userId;
  const beforeA = await snapshotWorkspace(workspaceA);
  const beforeB = await snapshotWorkspace(workspaceB);
  const beforeUser = await snapshotUser(userId);
  const beforeRules = await snapshotRules();
  record("fresh_fixture_has_representative_rows", Date.now(), (await tableCount("kote_apps", workspaceA)) === 1 && (await tableCount("kote_clients", workspaceA)) === 1 && (await tableCount("kote_sessions", workspaceA)) === 1 && (await tableCount("kote_jobs", workspaceA)) === 1 && (await tableCount("kote_share_links", workspaceA)) === 1 && (await tableCount("kote_findings", workspaceA)) === 1 && (await tableCount("kote_test_accounts", workspaceA)) === 1, { workspaceA, encryption: "AES-256-GCM", tokens: "SHA-256 only" });

  await expectLifecycleError("reset_fresh_workspace_is_demo_only_403", () => resetDemoWorkspace({ workspaceId: workspaceA, userId }), 403, "DEMO_ONLY");
  const afterResetAttemptA = await snapshotWorkspace(workspaceA);
  record("reset_guard_did_not_mutate_fresh_fixture", Date.now(), snapshotsEqual(beforeA, afterResetAttemptA));

  await expectLifecycleError("foreign_user_delete_is_404", () => deleteWorkspace({ workspaceId: workspaceA, userId: 0 }), 404, "NOT_FOUND");
  const afterForeignDeleteA = await snapshotWorkspace(workspaceA);
  record("foreign_user_delete_did_not_mutate_fresh_fixture", Date.now(), snapshotsEqual(beforeA, afterForeignDeleteA));

  await execute(sql`UPDATE kote_jobs SET status='running',locked_by=${`audit-running-${runId}`},locked_at=CURRENT_TIMESTAMP,heartbeat_at=CURRENT_TIMESTAMP,lease_until=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 HOUR) WHERE id=${fixture.jobA} AND workspace_id=${workspaceA} AND status='queued'`);
  const beforeRunningRefusalA = await snapshotWorkspace(workspaceA);
  await expectLifecycleError("running_job_delete_is_409", () => deleteWorkspace({ workspaceId: workspaceA, userId }), 409, "WORKSPACE_JOBS_RUNNING");
  const afterRunningRefusalA = await snapshotWorkspace(workspaceA);
  const runningRow = await query(sql`SELECT status,locked_by,lease_until FROM kote_jobs WHERE id=${fixture.jobA} AND workspace_id=${workspaceA}`);
  record("running_job_refusal_did_not_mutate_fixture", Date.now(), snapshotsEqual(beforeRunningRefusalA, afterRunningRefusalA) && String(runningRow[0]?.status) === "running", { status: runningRow[0]?.status });

  await execute(sql`UPDATE kote_jobs SET status='queued',locked_by=NULL,locked_at=NULL,heartbeat_at=NULL,lease_until=NULL,run_after=${FUTURE_RUN_AT} WHERE id=${fixture.jobA} AND workspace_id=${workspaceA}`);
  const deleteResult = await checked("queued_future_job_delete_succeeds", () => deleteWorkspace({ workspaceId: workspaceA, userId }), result => result.workspaceId === workspaceA && result.invalidated.jobs === 1 && result.invalidated.shares === 1 && result.invalidated.sessions === 1, value => value);
  record("delete_result_reports_selected_workspace_invalidations", Date.now(), deleteResult.invalidated.jobs === 1 && deleteResult.invalidated.shares === 1 && deleteResult.invalidated.sessions === 1, deleteResult.invalidated);

  const remainingWorkspace = await query(sql`SELECT id FROM kote_workspaces WHERE id=${workspaceA}`);
  record("deleted_workspace_row_is_absent", Date.now(), remainingWorkspace.length === 0, { workspaceA });
  let remainingChildren = 0;
  for (const table of CHILD_TABLES) remainingChildren += await tableCount(table, workspaceA);
  record("all_deleted_workspace_children_are_absent", Date.now(), remainingChildren === 0, { remainingChildren });
  const remainingASettings = await query(sql`SELECT workspace_id FROM kote_workspace_settings WHERE workspace_id=${workspaceA}`);
  const remainingAMembership = await query(sql`SELECT workspace_id FROM kote_memberships WHERE workspace_id=${workspaceA}`);
  record("selected_workspace_settings_membership_and_sessions_are_removed", Date.now(), remainingASettings.length === 0 && remainingAMembership.length === 0 && (await tableCount("kote_sessions", workspaceA)) === 0);

  const afterB = await snapshotWorkspace(workspaceB);
  const afterUser = await snapshotUser(userId);
  const afterRules = await snapshotRules();
  record("other_fixture_workspace_is_unchanged", Date.now(), snapshotsEqual(beforeB, afterB), { workspaceB });
  record("fresh_user_auth_is_unchanged", Date.now(), JSON.stringify(beforeUser) === JSON.stringify(afterUser), { userId });
  record("global_rules_are_unchanged", Date.now(), JSON.stringify(beforeRules) === JSON.stringify(afterRules), { ruleCount: beforeRules.count, ruleFingerprint: beforeRules.fingerprint });
}

async function run(): Promise<void> {
  let fatal: unknown = null;
  try {
    await main();
  } catch (error) {
    fatal = error;
    record("audit_execution_completed_without_unexpected_error", Date.now(), false, { error: redactedText(error) });
  } finally {
    await cleanupFixture();
    if (cleanupErrors.length) {
      record("fresh_fixture_cleanup_completed", Date.now(), false, { cleanupErrors });
    } else {
      record("fresh_fixture_cleanup_completed", Date.now(), true);
    }
    const failed = checks.filter(check => check.status === "fail").length;
    const metadata = {
      runId,
      generatedAt: new Date().toISOString(),
      databaseBacked: true,
      queueWorkerStarted: false,
      baselineWorkspacesProtected: [1, 2],
      fixture,
      futureQueuedJobRunAfter: FUTURE_RUN_AT,
      resetDemo: { fullFlow: "disabled", guardAssertion: "403 DEMO_ONLY", baselineMutation: false },
      encryption: "AES-256-GCM",
      tokenStorage: "SHA-256 hashes only",
      fatalError: fatal ? redactedText(fatal) : null,
      strictExit: failed === 0,
    };
    await writeFile(REPORT_PATH, markdownReport(metadata), "utf8");
    console.log(`Report written: ${REPORT_PATH}`);
    process.exit(failed ? 1 : 0);
  }
}

void run();
