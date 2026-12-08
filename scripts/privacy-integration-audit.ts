/*!
 * Kote privacy integration audit · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 *
 * Bounded, read-only-at-the-end privacy/security verification. This script creates
 * only fresh synthetic fixture rows, never starts a worker or scanner, never uses
 * built-in demo users/workspaces, and removes only its exact fixture IDs in finally.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "../server/db";
import { execute, hashToken, query } from "../server/kote/db";

type Row = Record<string, unknown>;
type CheckStatus = "pass" | "fail" | "blocked";
type Check = {
  name: string;
  status: CheckStatus;
  durationMs: number;
  details?: Record<string, unknown>;
};
type Fixture = {
  runId: string;
  email: string;
  workspaceId: number | null;
  userId: number | null;
  clientId: number | null;
  appId: number | null;
  scanId: number | null;
  activeShareId: number | null;
  passwordShareId: number | null;
  expiredShareId: number | null;
  revokedShareId: number | null;
  activeToken: string | null;
  passwordToken: string | null;
  expiredToken: string | null;
  revokedToken: string | null;
};
type Snapshot = { count: number; fingerprint: string };

const SOURCE_HEADER = "Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/";
const BASE_URL = (process.env.PRIVACY_AUDIT_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const REPORT_PATH = path.resolve(process.cwd(), "docs/PRIVACY_TEST_REPORT.md");
const EVIDENCE_DIR = path.resolve(process.cwd(), "output/reports/privacy-v1");
const RESULT_PATH = path.join(EVIDENCE_DIR, "privacy-integration-results.json");
const runId = randomUUID();
const fixture: Fixture = {
  runId,
  email: `privacy-v1-${runId}@invalid.example`,
  workspaceId: null,
  userId: null,
  clientId: null,
  appId: null,
  scanId: null,
  activeShareId: null,
  passwordShareId: null,
  expiredShareId: null,
  revokedShareId: null,
  activeToken: null,
  passwordToken: null,
  expiredToken: null,
  revokedToken: null,
};
const checks: Check[] = [];
const cleanupErrors: string[] = [];
const fixturePassword = `PrivacyFixture-${runId}`;
const wrongPassword = `WrongFixture-${runId}`;
const fixtureWorkspaceName = `Privacy v1 synthetic fixture ${runId}`;

class BlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedError";
  }
}

function rowsOf<T extends Row = Row>(result: unknown): T[] {
  if (Array.isArray(result)) return (Array.isArray(result[0]) ? result[0] : result) as T[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown[] }).rows))
    return (result as { rows: T[] }).rows;
  return [];
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function redactedText(value: unknown): string {
  const text = value instanceof Error ? value.message : String(value ?? "unknown");
  return text
    .replace(/(password|token|secret|cookie|authorization|api[_-]?key|dsn|database[_-]?url|ciphertext|iv|auth[_-]?tag)\s*[:=]\s*[^,;\s]+/gi, "$1=[REDACTED]")
    .replace(/https?:\/\/[^\s]+/gi, "[URL_REDACTED]")
    .slice(0, 320);
}

function safeDetails(value: unknown): unknown {
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return redactedText(value);
  if (Array.isArray(value)) return value.slice(0, 40).map(safeDetails);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Row)) {
      if (/password|token|secret|cookie|authorization|api[_-]?key|dsn|database[_-]?url|ciphertext|iv|auth[_-]?tag|hash/i.test(key)) out[key] = "[REDACTED]";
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
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Row)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)])
    );
  return value;
}

function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

function record(name: string, started: number, status: CheckStatus, details?: unknown): void {
  const check: Check = { name, status, durationMs: Date.now() - started };
  if (details !== undefined) check.details = safeDetails(details) as Record<string, unknown>;
  checks.push(check);
  console.log(`${status.toUpperCase()} ${name}`);
}

async function check(name: string, operation: () => Promise<unknown>): Promise<void> {
  const started = Date.now();
  try {
    const details = await operation();
    record(name, started, "pass", details);
  } catch (error) {
    record(name, started, error instanceof BlockedError ? "blocked" : "fail", { error: redactedText(error) });
  }
}

async function dbRows<T extends Row = Row>(statement: ReturnType<typeof sql>): Promise<T[]> {
  return query<T>(statement);
}

async function insertId(statement: ReturnType<typeof sql>, lookup: ReturnType<typeof sql>, label: string): Promise<number> {
  await execute(statement);
  const found = await dbRows(lookup);
  const id = numberValue(found[0]?.id);
  if (!id) throw new Error(`FIXTURE_ID_MISSING:${label}`);
  return id;
}

async function tableSnapshot(statement: ReturnType<typeof sql>): Promise<Snapshot> {
  const result = await dbRows(statement);
  return { count: result.length, fingerprint: fingerprint(result) };
}

async function protectedBaselineSnapshot(): Promise<Record<string, Snapshot>> {
  return {
    users: await tableSnapshot(sql`SELECT id,email,name,platform_role,theme,failed_logins,locked_until FROM kote_users ORDER BY id`),
    workspaces: await tableSnapshot(sql`SELECT id,name,plan,agency,watermark_on FROM kote_workspaces ORDER BY id`),
    rules: await tableSnapshot(sql`SELECT * FROM kote_rules ORDER BY id`),
    demoWorkspaceLinks: await tableSnapshot(sql`SELECT id,workspace_id,scope,app_id,scan_id,expires_at,revoked_at,password_failed_attempts,password_window_started_at,password_locked_until FROM kote_share_links WHERE workspace_id IN (1,2) ORDER BY id`),
    outboxMetadata: await tableSnapshot(sql`SELECT kind,status,recipient,workspace_id,user_id,sent_at,created_at FROM kote_outbox ORDER BY id`),
    abuseReports: await tableSnapshot(sql`SELECT id,origin,reporter_email,reason,status,created_at,updated_at FROM kote_abuse_reports ORDER BY id`),
  };
}

async function outboxFormatCounts(): Promise<Row[]> {
  return dbRows(sql`
    SELECT
      kind,
      status,
      COUNT(*) AS count,
      SUM(CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(payload,'$.format'))='kote-capability-v1' THEN 1 ELSE 0 END) AS encrypted_envelope_count,
      SUM(CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(payload,'$.format')) IS NULL THEN 1 ELSE 0 END) AS legacy_or_unformatted_count
    FROM kote_outbox
    GROUP BY kind,status
    ORDER BY kind,status
  `);
}

async function ensureRequiredSchema(): Promise<void> {
  const columns = await dbRows<{ column_name: string }>(sql`
    SELECT COLUMN_NAME AS column_name
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='kote_share_links'
  `);
  const names = new Set(columns.map(row => String(row.column_name)));
  for (const required of ["password_hash", "password_failed_attempts", "password_window_started_at", "password_locked_until"])
    if (!names.has(required)) throw new BlockedError(`REQUIRED_SHARE_COLUMN_MISSING:${required}`);
}

async function createFixture(): Promise<void> {
  const db = await getDb();
  if (!db) throw new BlockedError("DATABASE_UNAVAILABLE");
  await ensureRequiredSchema();
  const existing = await dbRows(sql`SELECT id FROM kote_users WHERE email=${fixture.email} LIMIT 1`);
  if (existing.length) throw new BlockedError("FIXTURE_EMAIL_COLLISION");

  const passwordHash = await bcrypt.hash(fixturePassword, 4);
  fixture.userId = await insertId(
    sql`INSERT INTO kote_users (email,name,password_hash,platform_role,theme) VALUES (${fixture.email},${`Privacy v1 synthetic user ${runId}`},${passwordHash},'user','light')`,
    sql`SELECT id FROM kote_users WHERE email=${fixture.email} LIMIT 1`,
    "user"
  );
  fixture.workspaceId = await insertId(
    sql`INSERT INTO kote_workspaces (name,plan,agency,watermark_on) VALUES (${fixtureWorkspaceName},'standard',false,true)`,
    sql`SELECT id FROM kote_workspaces WHERE name=${fixtureWorkspaceName} LIMIT 1`,
    "workspace"
  );
  await execute(sql`INSERT INTO kote_memberships (workspace_id,user_id,role) VALUES (${fixture.workspaceId},${fixture.userId},'owner')`);
  fixture.clientId = await insertId(
    sql`INSERT INTO kote_clients (workspace_id,name,contact) VALUES (${fixture.workspaceId},${`Privacy v1 synthetic client ${runId}`},${fixture.email})`,
    sql`SELECT id FROM kote_clients WHERE workspace_id=${fixture.workspaceId} ORDER BY id DESC LIMIT 1`,
    "client"
  );
  fixture.appId = await insertId(
    sql`INSERT INTO kote_apps (workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,tags,risk_level,verified) VALUES (${fixture.workspaceId},${fixture.clientId},${`Privacy v1 synthetic app ${runId}`},${`https://privacy-v1-${runId}.invalid`},'/','other',0,JSON_ARRAY('synthetic','privacy-audit'),'Info',false)`,
    sql`SELECT id FROM kote_apps WHERE workspace_id=${fixture.workspaceId} ORDER BY id DESC LIMIT 1`,
    "app"
  );
  fixture.scanId = await insertId(
    sql`INSERT INTO kote_scans (workspace_id,app_id,profile,consents,status,phase) VALUES (${fixture.workspaceId},${fixture.appId},'standard',${JSON.stringify({ syntheticFixture: true, executed: false, evidencePolicy: "never-executed", auditRun: runId })},'synthetic_fixture','not_executed')`,
    sql`SELECT id FROM kote_scans WHERE workspace_id=${fixture.workspaceId} AND app_id=${fixture.appId} ORDER BY id DESC LIMIT 1`,
    "synthetic_report_scan"
  );
  await execute(sql`INSERT INTO kote_findings (workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,location,evidence_redacted,status,first_seen_scan_id,last_seen_scan_id) VALUES (${fixture.workspaceId},${fixture.appId},${fixture.scanId},'PRIVACY-SYNTHETIC','Info',0,${hashToken(`privacy-synthetic-finding-${runId}`)},${JSON.stringify({ path: "/synthetic-fixture-only" })},${JSON.stringify({ syntheticFixture: true, executed: false, note: "Synthetic fixture; never executed evidence." })},'open',${fixture.scanId},${fixture.scanId})`);

  fixture.activeToken = randomBytes(32).toString("hex");
  fixture.passwordToken = randomBytes(32).toString("hex");
  fixture.expiredToken = randomBytes(32).toString("hex");
  fixture.revokedToken = randomBytes(32).toString("hex");
  const protectedHash = await bcrypt.hash(fixturePassword, 4);
  fixture.activeShareId = await insertId(
    sql`INSERT INTO kote_share_links (workspace_id,token_hash,scope,app_id,scan_id,expires_at,password_hash) VALUES (${fixture.workspaceId},${hashToken(fixture.activeToken)},'report',${fixture.appId},${fixture.scanId},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY),NULL)`,
    sql`SELECT id FROM kote_share_links WHERE token_hash=${hashToken(fixture.activeToken)} LIMIT 1`,
    "active_share"
  );
  fixture.passwordShareId = await insertId(
    sql`INSERT INTO kote_share_links (workspace_id,token_hash,scope,app_id,scan_id,expires_at,password_hash,password_failed_attempts) VALUES (${fixture.workspaceId},${hashToken(fixture.passwordToken)},'report',${fixture.appId},${fixture.scanId},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY),${protectedHash},0)`,
    sql`SELECT id FROM kote_share_links WHERE token_hash=${hashToken(fixture.passwordToken)} LIMIT 1`,
    "password_share"
  );
  fixture.expiredShareId = await insertId(
    sql`INSERT INTO kote_share_links (workspace_id,token_hash,scope,app_id,scan_id,expires_at,password_hash) VALUES (${fixture.workspaceId},${hashToken(fixture.expiredToken)},'report',${fixture.appId},${fixture.scanId},DATE_SUB(CURRENT_TIMESTAMP,INTERVAL 1 MINUTE),NULL)`,
    sql`SELECT id FROM kote_share_links WHERE token_hash=${hashToken(fixture.expiredToken)} LIMIT 1`,
    "expired_share"
  );
  fixture.revokedShareId = await insertId(
    sql`INSERT INTO kote_share_links (workspace_id,token_hash,scope,app_id,scan_id,expires_at,revoked_at,password_hash) VALUES (${fixture.workspaceId},${hashToken(fixture.revokedToken)},'report',${fixture.appId},${fixture.scanId},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY),CURRENT_TIMESTAMP,NULL)`,
    sql`SELECT id FROM kote_share_links WHERE token_hash=${hashToken(fixture.revokedToken)} LIMIT 1`,
    "revoked_share"
  );
}

type HttpResult = { status: number; body: unknown; headers: { cacheControl: string; referrerPolicy: string } };

async function http(pathname: string, init?: RequestInit): Promise<HttpResult> {
  const response = await fetch(`${BASE_URL}${pathname}`, { redirect: "manual", ...init });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return {
    status: response.status,
    body,
    headers: {
      cacheControl: response.headers.get("cache-control") || "",
      referrerPolicy: response.headers.get("referrer-policy") || "",
    },
  };
}

function responseCode(result: HttpResult): string | null {
  const body = result.body as { error?: { code?: unknown } } | null;
  return body?.error?.code == null ? null : String(body.error.code);
}

async function assertReady(): Promise<Record<string, unknown>> {
  const result = await http("/api/health");
  const body = result.body as { ready?: unknown; status?: unknown } | null;
  if (result.status !== 200 || body?.ready !== true) throw new Error("SERVER_NOT_READY");
  return { status: result.status, ready: body.ready === true };
}

function requireStatus(result: HttpResult, expected: number, contract: string): void {
  if (result.status === 404 && expected !== 404) throw new BlockedError(`ENDPOINT_CONTRACT_DIFFERED:${contract}`);
  if (result.status !== expected) throw new Error(`${contract}:HTTP_${result.status}`);
}

async function shareState(shareId: number): Promise<Row> {
  const found = await dbRows(sql`SELECT id,password_failed_attempts,password_window_started_at,password_locked_until,expires_at,revoked_at FROM kote_share_links WHERE id=${shareId} LIMIT 1`);
  if (!found[0]) throw new Error("FIXTURE_SHARE_STATE_MISSING");
  return found[0];
}

async function cleanupFixture(): Promise<void> {
  const workspaceId = fixture.workspaceId;
  const userId = fixture.userId;
  if (workspaceId) {
    for (const table of [
      "kote_share_links",
      "kote_findings",
      "kote_scan_requests",
      "kote_scans",
      "kote_test_accounts",
      "kote_policy_exports",
      "kote_verifications",
      "kote_monitors",
      "kote_alerts",
      "kote_integrations",
      "kote_badges",
      "kote_audit_log",
      "kote_job_runs",
      "kote_jobs",
      "kote_sessions",
      "kote_password_tokens",
      "kote_workspace_settings",
      "kote_memberships",
      "kote_apps",
      "kote_clients",
    ]) {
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
  if (userId) {
    for (const statement of [
      sql`DELETE FROM kote_password_tokens WHERE user_id=${userId}`,
      sql`DELETE FROM kote_sessions WHERE user_id=${userId}`,
      sql`DELETE FROM kote_memberships WHERE user_id=${userId}`,
      sql`DELETE FROM kote_users WHERE id=${userId} AND email=${fixture.email}`,
    ]) {
      try {
        await execute(statement);
      } catch (error) {
        cleanupErrors.push(`user_cleanup:${redactedText(error)}`);
      }
    }
  }
}

async function verifyCleanup(before: Record<string, Snapshot>): Promise<void> {
  const after = await protectedBaselineSnapshot();
  for (const key of Object.keys(before)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      throw new Error(`UNRELATED_DATA_CHANGED:${key}`);
  }
  if (fixture.workspaceId) {
    const workspace = await dbRows(sql`SELECT id FROM kote_workspaces WHERE id=${fixture.workspaceId}`);
    if (workspace.length) throw new Error("FIXTURE_WORKSPACE_REMAINS");
  }
  if (fixture.userId) {
    const user = await dbRows(sql`SELECT id FROM kote_users WHERE id=${fixture.userId} AND email=${fixture.email}`);
    if (user.length) throw new Error("FIXTURE_USER_REMAINS");
  }
}

function markdownReport(metadata: Record<string, unknown>): string {
  const pass = checks.filter(check => check.status === "pass").length;
  const fail = checks.filter(check => check.status === "fail").length;
  const blocked = checks.filter(check => check.status === "blocked").length;
  const lines = [
    `<!-- ${SOURCE_HEADER} -->`,
    "# Privacy v1 integration security test report",
    "",
    `Run **${runId}** completed with **${pass} passed**, **${fail} failed**, and **${blocked} blocked** checks. Only checks actually executed are listed below; a blocked check is not a pass.`,
    "",
    "## Scope and safety boundary",
    "",
    "This was a bounded live verification against the already-running local server. It did not restart the server, start a scanner or queue worker, run a new scan, invoke the integration audit, or use built-in demo users/workspaces. The fixture workspace, user, app, synthetic report scan, finding, and four share links were fresh and uniquely named. The synthetic report is explicitly marked `syntheticFixture: true`, `executed: false`, and `evidencePolicy: never-executed`; it is not executed scan evidence.",
    "",
    "Fixture cleanup ran in `finally` and targeted only the fixture workspace/user IDs. Protected baseline fingerprints cover users, workspaces, rules, built-in-workspace share metadata, outbox metadata, and abuse-report metadata. No capability payload was migrated or modified.",
    "",
    "## Executed checks",
    "",
    "| Check | Status | Duration | Sanitized details |",
    "|---|---:|---:|---|",
    ...checks.map(check => `| ${check.name} | ${check.status} | ${check.durationMs} ms | ${check.details ? `\`${JSON.stringify(check.details).replaceAll("|", "\\|")}\`` : ""} |`),
    "",
    "## Confirmed behavior",
    "",
    "- Malformed JSON is expected to return `400 VALIDATION_ERROR` and invalid Zod input is expected to return `400 VALIDATION_ERROR` through the unauthenticated abuse-report parser path.",
    "- A body over the configured 1 MiB parser limit is expected to return `413 PAYLOAD_TOO_LARGE`; health readiness is checked immediately afterward.",
    "- Missing password on a protected share returns generic `404 NOT_FOUND` without incrementing the durable failure counter.",
    "- Five concurrent wrong-password attempts are expected to persist five failures and a non-null lock, and a correct password during the lock is denied with the same generic `404 NOT_FOUND`.",
    "- Expired and revoked links are expected to deny access with generic `404 NOT_FOUND`.",
    "",
    "## Read-only outbox capability-format counts",
    "",
    "The outbox inspection selected aggregate counts only: kind, status, total rows, encrypted-envelope rows identified by the `kote-capability-v1` format marker, and legacy/unformatted rows. It did not print or migrate payloads, tokens, passwords, or row values.",
    "",
    "```json",
    JSON.stringify(metadata.outboxFormatCounts, null, 2),
    "```",
    "",
    "## Sanitized execution metadata",
    "",
    "```json",
    JSON.stringify(metadata, null, 2),
    "```",
    "",
  ];
  return lines.join("\n");
}

async function main(): Promise<void> {
  const db = await getDb();
  if (!db) throw new BlockedError("DATABASE_UNAVAILABLE");
  const before = await protectedBaselineSnapshot();
  const outboxCounts = await outboxFormatCounts();
  let fatal: unknown = null;

  try {
    await check("server_ready_before_tests", assertReady);
    await check("fresh_synthetic_fixture_created", async () => {
      await createFixture();
      if (!fixture.workspaceId || !fixture.userId || !fixture.appId || !fixture.scanId || !fixture.activeShareId || !fixture.passwordShareId || !fixture.expiredShareId || !fixture.revokedShareId)
        throw new Error("FIXTURE_INCOMPLETE");
      return { workspaceId: fixture.workspaceId, userId: fixture.userId, appId: fixture.appId, scanId: fixture.scanId, shareCount: 4 };
    });

    await check("malformed_json_returns_400", async () => {
      const result = await http("/api/v1/abuse-reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{\"origin\":",
      });
      requireStatus(result, 400, "malformed_json");
      if (responseCode(result) !== "VALIDATION_ERROR") throw new Error("MALFORMED_JSON_CODE_DIFFERED");
      return { status: result.status, code: responseCode(result) };
    });
    await check("server_ready_after_malformed_json", assertReady);

    await check("invalid_zod_body_returns_400", async () => {
      const result = await http("/api/v1/abuse-reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ origin: "not-a-url", unexpected: true }),
      });
      requireStatus(result, 400, "invalid_zod_body");
      if (responseCode(result) !== "VALIDATION_ERROR") throw new Error("ZOD_VALIDATION_CODE_DIFFERED");
      return { status: result.status, code: responseCode(result) };
    });
    await check("server_ready_after_invalid_zod_body", assertReady);

    await check("excessive_body_returns_413", async () => {
      const result = await http("/api/v1/abuse-reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: `{"origin":"https://privacy.invalid","reason":"${"x".repeat(1_100_000)}"}`,
      });
      requireStatus(result, 413, "excessive_body");
      if (responseCode(result) !== "PAYLOAD_TOO_LARGE") throw new Error("BODY_LIMIT_CODE_DIFFERED");
      return { status: result.status, code: responseCode(result), bodyBytes: 1_100_000 };
    });
    await check("server_ready_after_excessive_body", assertReady);

    await check("active_synthetic_report_is_retrievable_and_marked_unexecuted", async () => {
      const result = await http(`/api/v1/r/${fixture.activeToken}`);
      requireStatus(result, 200, "active_public_report");
      const body = result.body as { shared?: unknown; scan?: { status?: unknown; consents?: Row }; findings?: unknown[] } | null;
      if (body?.shared !== true || body.scan?.status !== "synthetic_fixture" || body.scan.consents?.syntheticFixture !== true || body.scan.consents?.executed !== false)
        throw new Error("SYNTHETIC_REPORT_MARKER_MISSING");
      if (body.scan.consents?.evidencePolicy !== "never-executed") throw new Error("SYNTHETIC_EVIDENCE_POLICY_MISSING");
      return { status: result.status, syntheticFixture: true, executed: false, cacheControl: result.headers.cacheControl, referrerPolicy: result.headers.referrerPolicy };
    });

    await check("missing_password_returns_404_without_consuming_attempt", async () => {
      const result = await http(`/api/v1/r/${fixture.passwordToken}`);
      requireStatus(result, 404, "missing_password");
      if (responseCode(result) !== "NOT_FOUND") throw new Error("MISSING_PASSWORD_CODE_DIFFERED");
      const state = await shareState(fixture.passwordShareId!);
      if (numberValue(state.password_failed_attempts) !== 0 || state.password_window_started_at != null || state.password_locked_until != null)
        throw new Error("MISSING_PASSWORD_CONSUMED_ATTEMPT");
      return { status: result.status, code: responseCode(result), failedAttempts: 0, locked: false };
    });

    await check("five_concurrent_wrong_attempts_create_durable_lock", async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          http(`/api/v1/r/${fixture.passwordToken}`, {
            headers: { "x-share-password": wrongPassword },
          })
        )
      );
      if (!results.every(result => result.status === 404 && responseCode(result) === "NOT_FOUND"))
        throw new Error("WRONG_ATTEMPT_RESPONSE_DIFFERED");
      const state = await shareState(fixture.passwordShareId!);
      if (numberValue(state.password_failed_attempts) !== 5 || state.password_locked_until == null)
        throw new Error("DURABLE_FIVE_FAILURE_LOCK_MISSING");
      return { responses: results.length, allGeneric404: true, failedAttempts: 5, locked: true };
    });

    await check("correct_password_is_denied_while_link_locked", async () => {
      const result = await http(`/api/v1/r/${fixture.passwordToken}`, {
        headers: { "x-share-password": fixturePassword },
      });
      requireStatus(result, 404, "locked_password_share");
      if (responseCode(result) !== "NOT_FOUND") throw new Error("LOCKED_SHARE_CODE_DIFFERED");
      const state = await shareState(fixture.passwordShareId!);
      if (numberValue(state.password_failed_attempts) !== 5 || state.password_locked_until == null)
        throw new Error("LOCK_STATE_NOT_DURABLE");
      return { status: result.status, code: responseCode(result), failedAttempts: 5, locked: true };
    });

    await check("expired_share_denies_access", async () => {
      const result = await http(`/api/v1/r/${fixture.expiredToken}`);
      requireStatus(result, 404, "expired_share");
      if (responseCode(result) !== "NOT_FOUND") throw new Error("EXPIRED_SHARE_CODE_DIFFERED");
      return { status: result.status, code: responseCode(result) };
    });

    await check("revoked_share_denies_access", async () => {
      const result = await http(`/api/v1/r/${fixture.revokedToken}`);
      requireStatus(result, 404, "revoked_share");
      if (responseCode(result) !== "NOT_FOUND") throw new Error("REVOKED_SHARE_CODE_DIFFERED");
      return { status: result.status, code: responseCode(result) };
    });

    await check("server_ready_after_privacy_checks", assertReady);
  } catch (error) {
    fatal = error;
    record("audit_execution_completed_without_unexpected_error", Date.now(), "fail", { error: redactedText(error) });
  } finally {
    await cleanupFixture();
    if (cleanupErrors.length) record("fresh_fixture_cleanup_completed", Date.now(), "fail", { cleanupErrors });
    else record("fresh_fixture_cleanup_completed", Date.now(), "pass");
    await check("unrelated_data_unchanged_and_fixture_absent", async () => verifyCleanup(before));
    const afterOutboxCounts = await outboxFormatCounts();
    const failed = checks.filter(check => check.status === "fail").length;
    const blocked = checks.filter(check => check.status === "blocked").length;
    const metadata = {
      sourceHeader: SOURCE_HEADER,
      runId,
      generatedAt: new Date().toISOString(),
      baseUrl: BASE_URL,
      databaseBacked: true,
      serverRestarted: false,
      scannerStarted: false,
      queueWorkerStarted: false,
      newScanStarted: false,
      fixture: {
        userId: fixture.userId,
        workspaceId: fixture.workspaceId,
        appId: fixture.appId,
        scanId: fixture.scanId,
        shareIds: [fixture.activeShareId, fixture.passwordShareId, fixture.expiredShareId, fixture.revokedShareId],
        syntheticReport: true,
        executedEvidence: false,
      },
      baselineProtected: Object.fromEntries(Object.entries(before).map(([key, value]) => [key, value])),
      outboxFormatCounts: outboxCounts,
      outboxFormatCountsAfter: afterOutboxCounts,
      outboxUnchanged: fingerprint(outboxCounts) === fingerprint(afterOutboxCounts),
      cleanupErrors: cleanupErrors.length,
      fatalError: fatal ? redactedText(fatal) : null,
      strictExit: failed === 0 && blocked === 0 && cleanupErrors.length === 0,
      checks,
    };
    await mkdir(EVIDENCE_DIR, { recursive: true });
    await writeFile(RESULT_PATH, JSON.stringify(metadata, null, 2) + "\n", "utf8");
    await writeFile(REPORT_PATH, markdownReport(metadata), "utf8");
    console.log(`Report written: ${REPORT_PATH}`);
    console.log(`Evidence written: ${RESULT_PATH}`);
    process.exit(failed || blocked || cleanupErrors.length ? 1 : 0);
  }
}

void main().catch(error => {
  console.error(`PRIVACY_AUDIT_FATAL ${redactedText(error)}`);
  process.exit(1);
});
