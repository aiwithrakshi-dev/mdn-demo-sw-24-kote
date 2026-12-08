/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 *
 * Generation 11 bounded live-contract audit for resource identity, scoped
 * test-account collection deletion, and monitor creation timing. This runner
 * is intentionally standalone: it never starts a server, worker, scheduler,
 * scan, native maintenance pass, or built-in demo mutation.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { access, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import mysql, {
  type ExecuteValues,
  type Pool,
  type QueryValues,
  type RowDataPacket,
} from "mysql2/promise";
import {
  createClickFixtures,
  cleanupClickFixtures,
  type ClickFixture,
} from "./click-fixtures.js";
import { getDb } from "../server/db.js";

const SOURCE_HEADER =
  "Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/";
const BASE_URL = (
  process.env.KOTE_BASE_URL ??
  process.env.AUDIT_BASE_URL ??
  `http://127.0.0.1:${process.env.PORT ?? "3000"}`
).replace(/\/$/, "");
const API_BASE = `${BASE_URL}/api/v1`;
const REPORT_DIR = path.resolve(
  process.cwd(),
  process.env.RESOURCE_IDENTITY_RUNTIME_OUT ??
    "output/reports/resource-identity-runtime-v1"
);
const REQUEST_TIMEOUT_MS = 10_000;
const TOTAL_TIMEOUT_MS = 7 * 60_000;
const TIMESTAMP_TOLERANCE_MS = 2 * 60_000;
const MAX_API_CALLS = 120;

type SafeRecord = Record<string, unknown>;
type Status = "pass" | "fail" | "blocked" | "skip";
type Check = {
  name: string;
  status: Status;
  durationMs: number;
  details?: SafeRecord;
};
type ProgressEvent = {
  phase: string;
  status: string;
  at: string;
  details: SafeRecord;
};
type HttpResponse = {
  status: number;
  data: SafeRecord | null;
  headers: Headers;
  bytes: number;
};
type Session = {
  cookie: string;
  userId: number;
  workspaceId: number;
  role: string;
};
type Snapshot = Record<string, { count: number; fingerprint: string }>;
type FixtureState = {
  fixture: ClickFixture | null;
  owner: Session | null;
  ownerSessionToken: string | null;
  addedMembership: boolean;
  baseline: Snapshot | null;
  baselineVolatile: Snapshot | null;
  fixtureRowsAbsent: boolean | null;
  cleanupErrors: string[];
  cleaned: boolean;
  standalonePoolClosed: boolean;
};

const checks: Check[] = [];
const progressEvents: ProgressEvent[] = [];
const state: FixtureState = {
  fixture: null,
  owner: null,
  ownerSessionToken: null,
  addedMembership: false,
  baseline: null,
  baselineVolatile: null,
  fixtureRowsAbsent: null,
  cleanupErrors: [],
  cleaned: false,
  standalonePoolClosed: false,
};
let dbPool: Pool | null = null;
let runStartedAt = 0;
let deadline = 0;
let apiCalls = 0;

const safeMetadataSelections: Record<string, string> = {
  users:
    "SELECT id,email,name,platform_role,theme,failed_logins,locked_until,created_at,updated_at FROM kote_users ORDER BY id",
  workspaces:
    "SELECT id,name,plan,agency,watermark_on,created_at,updated_at FROM kote_workspaces ORDER BY id",
  memberships:
    "SELECT id,workspace_id,user_id,role,client_id,created_at FROM kote_memberships ORDER BY id",
  sessions:
    "SELECT id,user_id,workspace_id,created_at FROM kote_sessions ORDER BY id",
  clients:
    "SELECT id,workspace_id,name,contact,created_at,updated_at FROM kote_clients ORDER BY id",
  apps:
    "SELECT id,workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,risk_level,last_scan_id,verified,demo_key,created_at,updated_at FROM kote_apps ORDER BY id",
  scans:
    "SELECT id,workspace_id,app_id,profile,status,phase,pages,requests,bytes,started_at,finished_at,created_at FROM kote_scans ORDER BY id",
  findings:
    "SELECT id,workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,status,first_seen_scan_id,last_seen_scan_id,fixed_scan_id,created_at,updated_at FROM kote_findings ORDER BY id",
  monitors:
    "SELECT id,workspace_id,app_id,cadence,next_run_at,enabled,created_at,updated_at FROM kote_monitors ORDER BY id",
  testAccounts:
    "SELECT id,workspace_id,app_id,label,username,delete_after,created_at FROM kote_test_accounts ORDER BY id",
  auditLog:
    "SELECT id,workspace_id,user_id,action,resource,resource_id,created_at FROM kote_audit_log ORDER BY id",
  jobs:
    "SELECT id,workspace_id,kind,status,attempts,run_after,locked_at,finished_at,created_at FROM kote_jobs ORDER BY id",
  jobRuns:
    "SELECT id,job_id,workspace_id,kind,status,started_at,finished_at,duration_ms,created_at FROM kote_job_runs ORDER BY id",
};

const volatileMetadataSelections: Record<string, string> = {
  sessions:
    "SELECT id,user_id,workspace_id,expires_at,step_up_until,created_at FROM kote_sessions ORDER BY id",
};

function nowIso(): string {
  return new Date().toISOString();
}

function assertWithinDeadline(): void {
  if (Date.now() > deadline) throw new Error("RESOURCE_RUNTIME_AUDIT_TIMEOUT");
}

function numberValue(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function idValue(value: unknown): number | null {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return "[BINARY]";
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as SafeRecord)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonical(item)])
    );
  }
  return value;
}

function fingerprint(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
}

function safeText(value: unknown): string {
  return String(value instanceof Error ? value.message : value ?? "unknown")
    .replace(
      /(password|token|secret|cookie|authorization|api[_-]?key|credential|ciphertext|iv|auth[_-]?tag|database[_-]?url|dsn)\s*[:=]\s*[^,;\s]+/gi,
      "$1=[REDACTED]"
    )
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]")
    .replace(/https?:\/\/[^\s]+/gi, "[URL_REDACTED]")
    .slice(0, 240);
}

function safeDetails(value: unknown): unknown {
  if (value === null || typeof value === "number" || typeof value === "boolean")
    return value;
  if (typeof value === "string") return safeText(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array)
    return "[REDACTED_BINARY]";
  if (Array.isArray(value)) return value.slice(0, 30).map(safeDetails);
  if (typeof value === "object") {
    const output: SafeRecord = {};
    for (const [key, item] of Object.entries(value as SafeRecord)) {
      if (
        /password|token|secret|cookie|authorization|api[_-]?key|credential|ciphertext|^iv$|auth[_-]?tag|response.?body|raw.?row|payload|email|username|contact/i.test(
          key
        )
      ) {
        output[key] = "[REDACTED]";
      } else {
        output[key] = safeDetails(item);
      }
    }
    return output;
  }
  return safeText(value);
}

async function atomicJson(fileName: string, value: unknown): Promise<void> {
  await mkdir(REPORT_DIR, { recursive: true });
  const target = path.join(REPORT_DIR, fileName);
  const temporary = `${target}.tmp-${process.pid}`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, target);
}

async function progress(
  phase: string,
  status: string,
  details: SafeRecord = {}
): Promise<void> {
  const event: ProgressEvent = {
    phase,
    status,
    at: nowIso(),
    details: safeDetails(details) as SafeRecord,
  };
  progressEvents.push(event);
  console.log(`PROGRESS ${phase} ${status}`);
  await atomicJson("progress.json", {
    schemaVersion: 1,
    source: SOURCE_HEADER,
    generatedAt: nowIso(),
    runStatus: status,
    phase,
    checks: checks.length,
    apiCalls,
    events: progressEvents,
  });
}

function record(
  name: string,
  startedAt: number,
  status: Status,
  details: SafeRecord = {}
): void {
  const check: Check = {
    name,
    status,
    durationMs: Date.now() - startedAt,
    details: safeDetails(details) as SafeRecord,
  };
  checks.push(check);
  console.log(`${status.toUpperCase()} ${name}`);
}

async function checked(
  name: string,
  operation: () => Promise<SafeRecord>,
  assertion: (value: SafeRecord) => boolean,
  details: (value: SafeRecord) => SafeRecord = value => value
): Promise<SafeRecord> {
  const startedAt = Date.now();
  try {
    assertWithinDeadline();
    const value = await operation();
    const passed = assertion(value);
    record(name, startedAt, passed ? "pass" : "fail", details(value));
    if (!passed) throw new Error(`ASSERTION_FAILED:${name}`);
    return value;
  } catch (error) {
    if (!checks.some(check => check.name === name && check.status === "fail"))
      record(name, startedAt, "fail", { error: safeText(error) });
    throw error;
  }
}

async function ensureFreshReportDirectory(): Promise<void> {
  try {
    await access(REPORT_DIR);
    throw new Error(
      `REPORT_DIRECTORY_NOT_EMPTY_OR_ALREADY_EXISTS:${REPORT_DIR}; use a fresh RESOURCE_IDENTITY_RUNTIME_OUT path`
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("REPORT_DIRECTORY_NOT_EMPTY")
    )
      throw error;
  }
  await mkdir(REPORT_DIR, { recursive: true });
}

function makeDbPool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_UNAVAILABLE");
  return mysql.createPool({
    uri: process.env.DATABASE_URL,
    connectionLimit: 2,
    maxIdle: 1,
    idleTimeout: 120_000,
  });
}

async function dbRows(statement: string, params: QueryValues[] = []): Promise<SafeRecord[]> {
  if (!dbPool) throw new Error("STANDALONE_DB_POOL_UNAVAILABLE");
  const [rows] = await dbPool.query<RowDataPacket[]>(statement, params);
  return rows as unknown as SafeRecord[];
}

async function dbExecute(statement: string, params: ExecuteValues[] = []): Promise<void> {
  if (!dbPool) throw new Error("STANDALONE_DB_POOL_UNAVAILABLE");
  await dbPool.execute(statement, params);
}

async function snapshotSelections(
  selections: Record<string, string>
): Promise<Snapshot> {
  const snapshot: Snapshot = {};
  for (const [key, statement] of Object.entries(selections)) {
    const rows = await dbRows(statement);
    snapshot[key] = { count: rows.length, fingerprint: fingerprint(rows) };
  }
  return snapshot;
}

async function snapshotSafeMetadata(): Promise<Snapshot> {
  return snapshotSelections(safeMetadataSelections);
}

async function snapshotVolatileMetadata(): Promise<Snapshot> {
  return snapshotSelections(volatileMetadataSelections);
}

function snapshotsEqual(left: Snapshot, right: Snapshot): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function changedSnapshotTables(
  before: Snapshot | null,
  after: Snapshot | null
): SafeRecord[] {
  if (!before || !after) return [];
  return Object.keys({ ...before, ...after })
    .filter(key =>
      JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)
    )
    .sort()
    .map(table => ({
      table,
      beforeCount: before[table]?.count ?? null,
      afterCount: after[table]?.count ?? null,
      beforeFingerprint: before[table]?.fingerprint ?? null,
      afterFingerprint: after[table]?.fingerprint ?? null,
    }));
}

function cookieFor(token: string): string {
  return `kt_session=${token}`;
}

function dataKeys(data: SafeRecord | null): string[] {
  return data
    ? Object.keys(data)
        .filter(key => !/password|token|secret|cookie|ciphertext|auth.?tag|iv/i.test(key))
        .sort()
    : [];
}

function errorCode(data: SafeRecord | null): string | null {
  const error = data?.error;
  if (!error || typeof error !== "object" || Array.isArray(error)) return null;
  const code = (error as SafeRecord).code;
  return typeof code === "string" ? code : null;
}

async function api(
  pathname: string,
  init: RequestInit = {},
  session?: Session
): Promise<HttpResponse> {
  assertWithinDeadline();
  apiCalls += 1;
  if (apiCalls > MAX_API_CALLS) throw new Error("RESOURCE_RUNTIME_API_CALL_CAP");
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("Origin", BASE_URL);
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (session) headers.set("Cookie", session.cookie);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE}${pathname}`, {
      ...init,
      headers,
      redirect: "manual",
      signal: controller.signal,
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") ?? "";
    let data: SafeRecord | null = null;
    if (contentType.includes("json")) {
      try {
        const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
          data = parsed as SafeRecord;
      } catch {
        data = null;
      }
    }
    return { status: response.status, data, headers: response.headers, bytes: bytes.byteLength };
  } finally {
    clearTimeout(timeout);
  }
}

async function json(
  pathname: string,
  body: SafeRecord,
  session?: Session
): Promise<HttpResponse> {
  return api(pathname, { method: "POST", body: JSON.stringify(body) }, session);
}

async function patch(
  pathname: string,
  body: SafeRecord,
  session?: Session
): Promise<HttpResponse> {
  return api(pathname, { method: "PATCH", body: JSON.stringify(body) }, session);
}

async function deleteRequest(pathname: string, session?: Session): Promise<HttpResponse> {
  return api(pathname, { method: "DELETE" }, session);
}

function responseDetails(response: HttpResponse): SafeRecord {
  return {
    status: response.status,
    errorCode: errorCode(response.data),
    responseKeys: dataKeys(response.data),
    responseBytes: response.bytes,
    responseBodyRetained: false,
  };
}

function workspaceFromMe(data: SafeRecord | null): SafeRecord | null {
  const workspace = data?.workspace;
  return workspace && typeof workspace === "object" && !Array.isArray(workspace)
    ? (workspace as SafeRecord)
    : null;
}

function userFromMe(data: SafeRecord | null): SafeRecord | null {
  const user = data?.user;
  return user && typeof user === "object" && !Array.isArray(user)
    ? (user as SafeRecord)
    : null;
}

async function addOwnerIsolationMembership(fixture: ClickFixture): Promise<void> {
  await dbExecute(
    "INSERT INTO kote_memberships (workspace_id,user_id,role,client_id) VALUES (?,?,?,NULL)",
    [fixture.isolationWorkspaceId, fixture.users.owner.id, "admin"]
  );
  state.addedMembership = true;
}

async function countTestAccounts(workspaceId: number, appId: number): Promise<number> {
  const rows = await dbRows(
    "SELECT COUNT(*) AS count FROM kote_test_accounts WHERE workspace_id=? AND app_id=?",
    [workspaceId, appId]
  );
  return numberValue(rows[0]?.count);
}

async function countWorkspaceTestAccounts(workspaceId: number): Promise<number> {
  const rows = await dbRows(
    "SELECT COUNT(*) AS count FROM kote_test_accounts WHERE workspace_id=?",
    [workspaceId]
  );
  return numberValue(rows[0]?.count);
}

async function monitorMetadata(monitorId: number, workspaceId: number): Promise<SafeRecord | null> {
  const rows = await dbRows(
    "SELECT id,workspace_id,app_id,cadence,next_run_at,created_at,enabled FROM kote_monitors WHERE id=? AND workspace_id=? LIMIT 1",
    [monitorId, workspaceId]
  );
  return rows[0] ?? null;
}

function dateValue(value: unknown): number | null {
  if (value instanceof Date) return value.getTime();
  const time = new Date(String(value ?? "")).getTime();
  return Number.isFinite(time) ? time : null;
}

async function runWorkspaceIdentity(fixture: ClickFixture): Promise<void> {
  const ownerToken = fixture.sessionTokens.owner;
  state.owner = {
    cookie: cookieFor(ownerToken),
    userId: fixture.users.owner.id,
    workspaceId: fixture.workspaceId,
    role: "owner",
  };
  state.ownerSessionToken = ownerToken;
  await addOwnerIsolationMembership(fixture);
  await checked(
    "owner-auth-me-initial-workspace-and-role",
    async () => {
      const response = await api("/auth/me", {}, state.owner!);
      const user = userFromMe(response.data);
      const workspace = workspaceFromMe(response.data);
      return {
        ...responseDetails(response),
        userId: numberValue(user?.id),
        workspaceId: numberValue(workspace?.id),
        role: String(user?.role ?? ""),
      };
    },
    value =>
      value.status === 200 &&
      value.userId === fixture.users.owner.id &&
      value.workspaceId === fixture.workspaceId &&
      value.role === "owner"
  );
  await checked(
    "owner-switches-to-second-fixture-workspace-and-role",
    async () => {
      const response = await json(
        "/auth/workspace-switch",
        { workspaceId: fixture.isolationWorkspaceId },
        state.owner!
      );
      const workspace = workspaceFromMe(response.data);
      const membership = response.data?.membership as SafeRecord | undefined;
      state.owner!.workspaceId = fixture.isolationWorkspaceId;
      state.owner!.role = String(membership?.role ?? "admin");
      return {
        ...responseDetails(response),
        workspaceId: numberValue(workspace?.id),
        role: String(membership?.role ?? ""),
      };
    },
    value =>
      value.status === 200 &&
      value.workspaceId === fixture.isolationWorkspaceId &&
      value.role === "admin"
  );
  await checked(
    "auth-me-follows-selected-workspace-with-same-user",
    async () => {
      const response = await api("/auth/me", {}, state.owner!);
      const user = userFromMe(response.data);
      const workspace = workspaceFromMe(response.data);
      return {
        ...responseDetails(response),
        userId: numberValue(user?.id),
        workspaceId: numberValue(workspace?.id),
        role: String(user?.role ?? ""),
      };
    },
    value =>
      value.status === 200 &&
      value.userId === fixture.users.owner.id &&
      value.workspaceId === fixture.isolationWorkspaceId &&
      value.role === "admin"
  );
  await checked(
    "owner-switches-back-to-primary-fixture-workspace",
    async () => {
      const response = await json(
        "/auth/workspace-switch",
        { workspaceId: fixture.workspaceId },
        state.owner!
      );
      state.owner!.workspaceId = fixture.workspaceId;
      state.owner!.role = "owner";
      const membership = response.data?.membership as SafeRecord | undefined;
      return { ...responseDetails(response), role: String(membership?.role ?? "") };
    },
    value => value.status === 200 && value.role === "owner"
  );
}

async function runTestAccountDeletion(fixture: ClickFixture): Promise<void> {
  if (!state.owner) throw new Error("OWNER_SESSION_MISSING");
  const deletePath = `/apps/${fixture.appIds.chai}/test-accounts`;
  let tutorlyBefore = await countTestAccounts(
    fixture.workspaceId,
    fixture.appIds.tutorly
  );
  const isolationBefore = await countWorkspaceTestAccounts(fixture.isolationWorkspaceId);
  await checked(
    "owner-delete-test-accounts-without-step-up-is-403",
    async () => {
      const response = await deleteRequest(deletePath, state.owner!);
      return responseDetails(response);
    },
    value => value.status === 403 && value.errorCode === "STEP_UP_REQUIRED"
  );
  await checked(
    "owner-step-up-succeeds-without-retaining-secret",
    async () => {
      const response = await json(
        "/auth/step-up",
        { password: fixture.password },
        state.owner!
      );
      return responseDetails(response);
    },
    value => value.status === 200
  );
  await checked(
    "owner-adds-fictional-other-app-account-for-scope-control",
    async () => {
      const response = await json(
        `/apps/${fixture.appIds.tutorly}/test-accounts`,
        {
          label: "C",
          username: "maya@chai.demo",
          password: fixture.password,
          deleteAfter: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
        state.owner!
      );
      const account = response.data?.testAccount as SafeRecord | undefined;
      tutorlyBefore = await countTestAccounts(fixture.workspaceId, fixture.appIds.tutorly);
      return { ...responseDetails(response), createdId: idValue(account?.id) };
    },
    value => value.status === 201 && typeof value.createdId === "number"
  );
  const before = await countTestAccounts(fixture.workspaceId, fixture.appIds.chai);
  await checked(
    "owner-scoped-test-account-collection-delete-returns-200",
    async () => {
      const response = await deleteRequest(deletePath, state.owner!);
      return { ...responseDetails(response), deletedCollection: response.data?.success === true };
    },
    value => value.status === 200 && value.deletedCollection === true
  );
  const after = await countTestAccounts(fixture.workspaceId, fixture.appIds.chai);
  await checked(
    "owner-delete-readback-removes-only-primary-app-accounts",
    async () => ({ primaryBefore: before, primaryAfter: after, tutorlyBefore, tutorlyAfter: await countTestAccounts(fixture.workspaceId, fixture.appIds.tutorly), isolationBefore, isolationAfter: await countWorkspaceTestAccounts(fixture.isolationWorkspaceId) }),
    value =>
      numberValue(value.primaryBefore) >= 2 &&
      numberValue(value.primaryAfter) === 0 &&
      numberValue(value.tutorlyAfter) === numberValue(value.tutorlyBefore) &&
      numberValue(value.isolationAfter) === isolationBefore
  );
  await checked(
    "owner-repeated-test-account-delete-is-idempotent",
    async () => {
      const response = await deleteRequest(deletePath, state.owner!);
      return { ...responseDetails(response), remaining: await countTestAccounts(fixture.workspaceId, fixture.appIds.chai) };
    },
    value => value.status === 200 && value.remaining === 0
  );
  await checked(
    "other-app-and-other-workspace-inputs-remain-unchanged",
    async () => ({
      otherApp: await countTestAccounts(fixture.workspaceId, fixture.appIds.tutorly),
      otherWorkspace: await countWorkspaceTestAccounts(fixture.isolationWorkspaceId),
    }),
    value =>
      numberValue(value.otherApp) === tutorlyBefore &&
      numberValue(value.otherWorkspace) === isolationBefore
  );
  await checked(
    "cross-workspace-app-delete-is-exact-404-under-allowed-admin-role",
    async () => {
      const switchResponse = await json(
        "/auth/workspace-switch",
        { workspaceId: fixture.isolationWorkspaceId },
        state.owner!
      );
      state.owner!.workspaceId = fixture.isolationWorkspaceId;
      state.owner!.role = "admin";
      const response = await deleteRequest(deletePath, state.owner!);
      return { ...responseDetails(response), switchStatus: switchResponse.status };
    },
    value => value.switchStatus === 200 && value.status === 404 && value.errorCode === "NOT_FOUND"
  );
  const switchBack = await json(
    "/auth/workspace-switch",
    { workspaceId: fixture.workspaceId },
    state.owner!
  );
  if (switchBack.status !== 200) throw new Error("PRIMARY_WORKSPACE_RESTORE_FAILED");
  state.owner.workspaceId = fixture.workspaceId;
  state.owner.role = "owner";
  await checked(
    "owner-adds-primary-account-before-role-denials",
    async () => {
      const response = await json(
        `/apps/${fixture.appIds.chai}/test-accounts`,
        {
          label: "C",
          username: "maya@chai.demo",
          password: fixture.password,
          deleteAfter: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
        state.owner!
      );
      const account = response.data?.testAccount as SafeRecord | undefined;
      return { ...responseDetails(response), createdId: idValue(account?.id) };
    },
    value => value.status === 201 && typeof value.createdId === "number"
  );
  await checked(
    "member-client-viewer-platform-admin-delete-denials",
    async () => {
      const results: SafeRecord[] = [];
      for (const [role, key] of [
        ["member", "member"],
        ["clientViewer", "viewer"],
        ["platformAdmin", "platformAdmin"],
      ] as const) {
        const session: Session = {
          cookie: cookieFor(fixture.sessionTokens[key]),
          userId: fixture.users[key].id,
          workspaceId: fixture.workspaceId,
          role,
        };
        const response = await deleteRequest(deletePath, session);
        results.push({ role, status: response.status, errorCode: errorCode(response.data) });
      }
      return { denialCount: results.filter(item => item.status === 403).length, statuses: results.map(item => item.status) };
    },
    value => value.denialCount === 3
  );
  await checked(
    "forbidden-roles-do-not-change-fixture-account-counts",
    async () => ({ primary: await countTestAccounts(fixture.workspaceId, fixture.appIds.chai), tutorly: await countTestAccounts(fixture.workspaceId, fixture.appIds.tutorly) }),
    value => numberValue(value.primary) === 1 && numberValue(value.tutorly) === tutorlyBefore
  );
  await checked(
    "owner-final-scoped-delete-clears-anti-vacuity-account",
    async () => {
      const response = await deleteRequest(deletePath, state.owner!);
      return { ...responseDetails(response), remaining: await countTestAccounts(fixture.workspaceId, fixture.appIds.chai) };
    },
    value => value.status === 200 && numberValue(value.remaining) === 0
  );
}

async function runMonitorCreation(fixture: ClickFixture): Promise<void> {
  if (!state.owner) throw new Error("OWNER_SESSION_MISSING");
  for (const cadence of ["daily", "weekly"] as const) {
    const response = await checked(
      `owner-create-${cadence}-monitor-returns-201`,
      async () => {
        const result = await json(
          "/monitors",
          { appId: fixture.appIds.chai, cadence, checks: { ownership: true } },
          state.owner!
        );
        const monitor = result.data?.monitor as SafeRecord | undefined;
        return {
          ...responseDetails(result),
          monitorId: idValue(monitor?.id),
          monitorKeys: monitor ? Object.keys(monitor).filter(key => !/payload|secret|token/i.test(key)).sort() : [],
        };
      },
      value => value.status === 201 && typeof value.monitorId === "number"
    );
    const monitorId = numberValue(response.monitorId);
    const metadata = await monitorMetadata(monitorId, fixture.workspaceId);
    await checked(
      `${cadence}-monitor-db-timestamp-readback-and-initial-cadence`,
      async () => {
        const createdAt = dateValue(metadata?.created_at);
        const nextRunAt = dateValue(metadata?.next_run_at);
        const expectedDays = cadence === "daily" ? 1 : 7;
        const deltaMs = createdAt !== null && nextRunAt !== null ? nextRunAt - createdAt : null;
        return {
          monitorPresent: Boolean(metadata),
          cadence: String(metadata?.cadence ?? ""),
          enabled: Boolean(metadata?.enabled),
          expectedDays,
          deltaHours: deltaMs === null ? null : Math.round(deltaMs / 3_600_000),
          withinTolerance: deltaMs !== null && Math.abs(deltaMs - expectedDays * 86_400_000) <= TIMESTAMP_TOLERANCE_MS,
          nextRunAtReadBack: nextRunAt !== null,
          createdAtReadBack: createdAt !== null,
        };
      },
      value =>
        value.monitorPresent === true &&
        value.cadence === cadence &&
        value.enabled === true &&
        value.withinTolerance === true &&
        value.nextRunAtReadBack === true &&
        value.createdAtReadBack === true
    );
  }
}

async function restoreOwnerWorkspaceBeforeCleanup(): Promise<void> {
  if (!state.fixture || !state.owner) return;
  if (state.owner.workspaceId === state.fixture.workspaceId) return;
  try {
    const response = await json(
      "/auth/workspace-switch",
      { workspaceId: state.fixture.workspaceId },
      state.owner
    );
    if (response.status !== 200) throw new Error(`WORKSPACE_RESTORE_HTTP_${response.status}`);
    state.owner.workspaceId = state.fixture.workspaceId;
    state.owner.role = "owner";
  } catch (error) {
    state.cleanupErrors.push(`workspace-restore:${safeText(error)}`);
    if (state.ownerSessionToken) {
      await dbExecute(
        "UPDATE kote_sessions SET workspace_id=? WHERE user_id=? AND token_hash=SHA2(?,256)",
        [state.fixture.workspaceId, state.fixture.users.owner.id, state.ownerSessionToken]
      );
    }
  }
}

async function disableOwnMonitors(): Promise<void> {
  if (!state.fixture || !state.owner) return;
  const rows = await dbRows(
    "SELECT id FROM kote_monitors WHERE workspace_id=? AND app_id IN (?,?)",
    [state.fixture.workspaceId, state.fixture.appIds.chai, state.fixture.appIds.tutorly]
  );
  for (const row of rows) {
    const monitorId = idValue(row.id);
    if (!monitorId) continue;
    try {
      const response = await patch(`/monitors/${monitorId}`, { enabled: false }, state.owner);
      if (![200, 404].includes(response.status))
        state.cleanupErrors.push(`monitor-disable:${monitorId}:HTTP_${response.status}`);
    } catch (error) {
      state.cleanupErrors.push(`monitor-disable:${monitorId}:${safeText(error)}`);
    }
  }
}

async function fixtureRowsAreAbsent(fixture: ClickFixture): Promise<boolean> {
  const workspaceTables = [
    "kote_memberships",
    "kote_sessions",
    "kote_clients",
    "kote_apps",
    "kote_verifications",
    "kote_scans",
    "kote_scan_requests",
    "kote_findings",
    "kote_monitors",
    "kote_test_accounts",
    "kote_policy_exports",
    "kote_badges",
    "kote_alerts",
    "kote_share_links",
    "kote_audit_log",
    "kote_jobs",
    "kote_job_runs",
  ];
  for (const table of workspaceTables) {
    const rows = await dbRows(`SELECT COUNT(*) AS count FROM ${table} WHERE workspace_id IN (?,?)`, [fixture.workspaceId, fixture.isolationWorkspaceId]);
    if (numberValue(rows[0]?.count) !== 0) return false;
  }
  const userRows = await dbRows(
    "SELECT COUNT(*) AS count FROM kote_users WHERE email LIKE ?",
    [`${fixture.prefix}.%@click-audit.invalid`]
  );
  return numberValue(userRows[0]?.count) === 0;
}

async function cleanup(): Promise<void> {
  if (!state.fixture || state.cleaned) return;
  await progress("cleanup", "started");
  await restoreOwnerWorkspaceBeforeCleanup();
  await disableOwnMonitors();
  try {
    await cleanupClickFixtures(state.fixture);
  } catch (error) {
    state.cleanupErrors.push(`fixture-cleanup:${safeText(error)}`);
  }
  try {
    state.fixtureRowsAbsent = await fixtureRowsAreAbsent(state.fixture);
    if (!state.fixtureRowsAbsent)
      state.cleanupErrors.push("fixture-cleanup:own-rows-remain");
  } catch (error) {
    state.cleanupErrors.push(`fixture-absence-readback:${safeText(error)}`);
    state.fixtureRowsAbsent = false;
  }
  state.cleaned = true;
  await progress("cleanup", state.cleanupErrors.length ? "failed" : "passed", {
    fixtureRowsAbsent: state.fixtureRowsAbsent,
    cleanupErrorCount: state.cleanupErrors.length,
  });
}

async function writeFinalReport(runStatus: string, error?: unknown): Promise<void> {
  let stableAfter: Snapshot | null = null;
  let volatileAfter: Snapshot | null = null;
  try {
    if (state.baseline) stableAfter = await snapshotSafeMetadata();
    if (state.baselineVolatile) volatileAfter = await snapshotVolatileMetadata();
  } catch (snapshotError) {
    state.cleanupErrors.push(`metadata-snapshot-after:${safeText(snapshotError)}`);
  }
  const stableChangedTables = changedSnapshotTables(state.baseline, stableAfter);
  const volatileChangedTables = changedSnapshotTables(
    state.baselineVolatile,
    volatileAfter
  );
  await atomicJson("checks.json", {
    schemaVersion: 1,
    source: SOURCE_HEADER,
    generatedAt: nowIso(),
    runStatus,
    baseUrl: BASE_URL,
    checks,
    cleanup: {
      attempted: Boolean(state.fixture),
      completed: state.cleaned,
      fixtureRowsAbsent: state.fixtureRowsAbsent,
      errors: state.cleanupErrors,
    },
    metadataSnapshot: {
      captured: Boolean(state.baseline),
      stableRestored: state.baseline ? snapshotsEqual(state.baseline, stableAfter ?? {}) : false,
      stableBefore: state.baseline,
      stableAfter,
      stableChangedTables,
      volatileFields: {
        sessions: ["expires_at", "step_up_until"],
      },
      volatileBefore: state.baselineVolatile,
      volatileAfter,
      volatileChangedTables,
      volatileRestorationAsserted: false,
      tables: Object.keys(safeMetadataSelections),
      fieldsOnly: true,
      secretValuesExcluded: true,
    },
    limitations: [
      "This is a bounded live-contract check, not an all-feature audit.",
      "Synthetic fixture scans and findings remain executed:false and are never started or used as live evidence.",
      "Monitor evidence covers creation timing only; no native cadence, due-run, worker, or maintenance proof was attempted.",
      "No response bodies, raw database rows, cookies, passwords, ciphertext, or secret fields are retained in artifacts.",
      "Session expires_at and step_up_until are classified volatile because authenticated reads can renew them; volatile restoration is not claimed.",
    ],
    error: error ? safeText(error) : null,
  });
  await atomicJson("summary.json", {
    schemaVersion: 1,
    source: SOURCE_HEADER,
    generatedAt: nowIso(),
    runStatus,
    passed: checks.filter(check => check.status === "pass").length,
    failed: checks.filter(check => check.status === "fail").length,
    cleanupErrors: state.cleanupErrors.length,
    fixtureRowsAbsent: state.fixtureRowsAbsent,
  });
}

async function main(): Promise<void> {
  runStartedAt = Date.now();
  deadline = runStartedAt + TOTAL_TIMEOUT_MS;
  await ensureFreshReportDirectory();
  dbPool = makeDbPool();
  await progress("preflight", "started", { baseUrl: BASE_URL, reportDirectory: REPORT_DIR });
  state.baseline = await snapshotSafeMetadata();
  state.baselineVolatile = await snapshotVolatileMetadata();
  await progress("preflight", "metadata-snapshot-captured", {
    tableCount: Object.keys(state.baseline).length,
    selectedRows: Object.values(state.baseline).reduce((sum, item) => sum + item.count, 0),
  });
  state.fixture = await createClickFixtures({ baseUrl: BASE_URL });
  await progress("fixture", "created", {
    fixtureId: state.fixture.fixtureId,
    workspaceCount: 2,
    appCount: 2,
    syntheticScanCount: 2,
    syntheticFindingCount: 2,
  });
  await runWorkspaceIdentity(state.fixture);
  await progress("workspace-identity", "passed");
  await runTestAccountDeletion(state.fixture);
  await progress("test-account-delete", "passed");
  await runMonitorCreation(state.fixture);
  await progress("monitor-creation", "passed");
  await cleanup();
  if (state.baseline) {
    const after = await snapshotSafeMetadata();
    const volatileAfter = await snapshotVolatileMetadata();
    const restored = snapshotsEqual(state.baseline, after);
    record("selected-metadata-snapshot-restored", Date.now(), restored ? "pass" : "fail", {
      tablesCompared: Object.keys(state.baseline).length,
      restored,
      stableChangedTables: changedSnapshotTables(state.baseline, after),
      volatileChangedTables: changedSnapshotTables(state.baselineVolatile, volatileAfter),
      volatileRestorationAsserted: false,
      fieldsOnly: true,
    });
    if (!restored) throw new Error("SELECTED_METADATA_SNAPSHOT_CHANGED");
  }
  if (state.cleanupErrors.length) throw new Error("CLEANUP_ERRORS_PRESENT");
  await writeFinalReport("passed");
  await progress("complete", "passed", { elapsedMs: Date.now() - runStartedAt });
}

async function closeStandalonePool(): Promise<void> {
  const ownPool = dbPool;
  dbPool = null;
  // Both pools live in this standalone process, never in the managed server PID.
  const fixtureDatabase = await getDb();
  await Promise.all([
    ownPool?.end(),
    fixtureDatabase?.$client.end(),
  ]);
  state.standalonePoolClosed = true;
}

async function poolLifecycleProbe(): Promise<void> {
  const startedAt = Date.now();
  dbPool = makeDbPool();
  try {
    await dbPool.query("SELECT 1");
    const fixtureDatabase = await getDb();
    if (!fixtureDatabase) throw new Error("DATABASE_UNAVAILABLE");
    await fixtureDatabase.$client.query("SELECT 1");
  } finally {
    await closeStandalonePool();
  }
  console.log(JSON.stringify({
    source: SOURCE_HEADER,
    probe: "runner-process-local-pool-lifecycle",
    passed: state.standalonePoolClosed,
    readOnlyQueries: 2,
    fixtureCreated: false,
    serverProcessTouched: false,
    elapsedMs: Date.now() - startedAt,
  }));
}

if (process.argv.includes("--pool-lifecycle-only")) {
  void poolLifecycleProbe().catch(error => {
    console.error(`POOL_LIFECYCLE_PROBE_FAILED ${safeText(error)}`);
    process.exitCode = 1;
  });
} else {
void main()
  .catch(async error => {
    try {
      await cleanup();
    } catch (cleanupError) {
      state.cleanupErrors.push(`cleanup-runner:${safeText(cleanupError)}`);
    }
    try {
      await writeFinalReport("failed", error);
    } catch (reportError) {
      console.error(`REPORT_WRITE_FAILED ${safeText(reportError)}`);
    }
    console.error(`RESOURCE_IDENTITY_RUNTIME_AUDIT_FAILED ${safeText(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await closeStandalonePool();
    } catch (error) {
      console.error(`STANDALONE_POOL_CLOSE_FAILED ${safeText(error)}`);
      process.exitCode = 1;
    }
  });
}
