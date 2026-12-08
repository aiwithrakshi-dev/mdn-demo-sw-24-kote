/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
/*
 * Generation-10 two-account runtime recheck audit.
 *
 * This runner is intentionally not self-starting: it never starts a server or a
 * queue worker. The parent must freeze/restart the product and explicitly run
 * with --generation10-ready. All live rows are fixture-owned and are removed in
 * finally. Synthetic click-fixture scans are rendering data only, never scan
 * evidence.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { access, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  chromium,
  type Browser,
  type Page,
  type Response as PlaywrightResponse,
} from "playwright";
import { sql } from "drizzle-orm";
import { getDb } from "../server/db";
import { execute, hashToken, query } from "../server/kote/db";
import {
  cleanupClickFixtures,
  createClickFixtures,
  type ClickFixture,
} from "./click-fixtures";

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
  process.env.KOTE_TWO_ACCOUNT_OUT ?? "output/reports/two-account-runtime-v1"
);
const REPORT_PATH = path.resolve(
  process.cwd(),
  "docs/TWO_ACCOUNT_RUNTIME_REPORT.md"
);
const REQUEST_TIMEOUT_MS = 15_000;
const SCAN_TIMEOUT_MS = 240_000;
const TOTAL_TIMEOUT_MS = 20 * 60_000;
const MAX_API_CALLS = 600;
const READY_FLAG = "--generation10-ready";
const MISSING_INPUT_ONLY_FLAG = "--missing-input-only";
const MISSING_INPUT_REPORT_PATH = path.resolve(
  process.cwd(),
  "docs/TWO_ACCOUNT_MISSING_INPUT_DIAGNOSIS.md"
);
const PHONE_VIEWPORT = { width: 390, height: 844 } as const;

const knownPolicy = {
  tables: [{ schema: "public", name: "orders", rls: true }],
  policies: [
    {
      schema: "public",
      table: "orders",
      command: "select",
      roles: ["authenticated"],
      using: "(user_metadata->>'id') = user_id",
    },
  ],
  views: [],
  grants: [],
};

type Row = Record<string, unknown>;
type Json =
  | Record<string, unknown>
  | unknown[]
  | string
  | number
  | boolean
  | null;
type CheckStatus = "pass" | "fail" | "blocked" | "skip";
type Check = {
  name: string;
  status: CheckStatus;
  durationMs: number;
  details?: Record<string, unknown>;
};
type Session = { cookie: string; userId: number; workspaceId: number };
type FixtureIds = Pick<
  ClickFixture,
  | "workspaceId"
  | "isolationWorkspaceId"
  | "appIds"
  | "findingIds"
  | "scanIds"
  | "users"
  | "prefix"
  | "fixtureId"
>;
type Response = {
  status: number;
  data: Json | null;
  headers: Headers;
  bytes: number;
};
type Snapshot = { count: number; fingerprint: string };
type ResponseDiagnostic = {
  status: number;
  errorCode: string | null;
  responseBodyRetained: false;
};

type RuntimeState = {
  fixture: ClickFixture | null;
  owner: Session | null;
  platformAdmin: Session | null;
  originalIdor: boolean | null;
  initialScanId: number | null;
  initialFindingId: number | null;
  negativeScanId: number | null;
  reopenedScanId: number | null;
  reopenedFindingId: number | null;
  monitorId: number | null;
  monitorScanId: number | null;
  baseline: Record<string, Snapshot> | null;
  browser: Browser | null;
  progress: Array<Record<string, unknown>>;
  fixtureMeta: {
    fixtureId: string;
    workspaceIds: number[];
    appId: number;
  } | null;
  fixtureCleaned: boolean;
  globalIssueRestored: boolean;
  protectedSnapshotRestored: boolean | null;
  cleanupErrors: string[];
  missingInputOnly: boolean;
  missingInputDiagnostics: Record<string, unknown>;
};

const checks: Check[] = [];
const state: RuntimeState = {
  fixture: null,
  owner: null,
  platformAdmin: null,
  originalIdor: null,
  initialScanId: null,
  initialFindingId: null,
  negativeScanId: null,
  reopenedScanId: null,
  reopenedFindingId: null,
  monitorId: null,
  monitorScanId: null,
  baseline: null,
  browser: null,
  progress: [],
  fixtureMeta: null,
  fixtureCleaned: false,
  globalIssueRestored: false,
  protectedSnapshotRestored: null,
  cleanupErrors: [],
  missingInputOnly: process.argv.includes(MISSING_INPUT_ONLY_FLAG),
  missingInputDiagnostics: {},
};
let apiCalls = 0;
let runStartedAt = 0;
let deadline = 0;

function rowsOf<T extends Row = Row>(result: unknown): T[] {
  if (Array.isArray(result))
    return (Array.isArray(result[0]) ? result[0] : result) as T[];
  if (
    result &&
    typeof result === "object" &&
    Array.isArray((result as { rows?: unknown[] }).rows)
  )
    return (result as { rows: T[] }).rows;
  return [];
}

function numberValue(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function safeId(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return "[BINARY]";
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
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
}

function sanitizedText(value: unknown): string {
  return String(value instanceof Error ? value.message : (value ?? "unknown"))
    .replace(
      /(password|token|secret|cookie|authorization|api[_-]?key|credential|ciphertext|iv|auth[_-]?tag|database[_-]?url|dsn)\s*[:=]\s*[^,;\s]+/gi,
      "$1=[REDACTED]"
    )
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]")
    .replace(/https?:\/\/[^\s]+/gi, "[URL_REDACTED]")
    .slice(0, 320);
}

function safeDetails(value: unknown): unknown {
  if (value == null || typeof value === "number" || typeof value === "boolean")
    return value;
  if (typeof value === "string") return sanitizedText(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array)
    return "[REDACTED_BINARY]";
  if (Array.isArray(value)) return value.slice(0, 40).map(safeDetails);
  if (typeof value === "object") {
    const out: Row = {};
    for (const [key, item] of Object.entries(value as Row)) {
      if (
        /password|token|secret|cookie|authorization|api[_-]?key|credential|ciphertext|^iv$|auth[_-]?tag|response.?body|row.?value|record.?id|email/i.test(
          key
        )
      )
        out[key] = "[REDACTED]";
      else out[key] = safeDetails(item);
    }
    return out;
  }
  return sanitizedText(value);
}

function assertNotExpired(): void {
  if (Date.now() > deadline) throw new Error("RUNTIME_AUDIT_TIMEOUT");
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
  details: unknown = {}
): Promise<void> {
  const entry = {
    phase,
    status,
    at: new Date().toISOString(),
    details: safeDetails(details),
  };
  state.progress.push(entry);
  await atomicJson("progress.json", {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    runStatus: status,
    phase,
    checks: checks.length,
    apiCalls,
    events: state.progress,
  });
  await atomicJson(`progress-${phase}.json`, entry);
}

function record(
  name: string,
  started: number,
  status: CheckStatus,
  details?: unknown
): void {
  const check: Check = { name, status, durationMs: Date.now() - started };
  if (details !== undefined)
    check.details = safeDetails(details) as Record<string, unknown>;
  checks.push(check);
  console.log(`${status.toUpperCase()} ${name}`);
}

async function checked<T>(
  name: string,
  operation: () => Promise<T>,
  assertion: (value: T) => boolean,
  details?: (value: T) => unknown
): Promise<T> {
  const started = Date.now();
  try {
    assertNotExpired();
    const value = await operation();
    const ok = assertion(value);
    record(
      name,
      started,
      ok ? "pass" : "fail",
      details ? details(value) : undefined
    );
    if (!ok) throw new Error(`ASSERTION_FAILED:${name}`);
    return value;
  } catch (error) {
    if (!checks.some(check => check.name === name && check.status === "fail"))
      record(name, started, "fail", { error: sanitizedText(error) });
    throw error;
  }
}

function cookieValue(cookie: string): string {
  return cookie.replace(/^kt_session=/, "").split(";", 1)[0] ?? "";
}

async function api(
  pathname: string,
  init: RequestInit = {},
  session?: Session
): Promise<Response> {
  assertNotExpired();
  apiCalls += 1;
  if (apiCalls > MAX_API_CALLS) throw new Error("RUNTIME_API_CALL_CAP");
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("Origin", BASE_URL);
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (session?.cookie) headers.set("Cookie", session.cookie);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE}${pathname}`, {
      ...init,
      headers,
      redirect: "manual",
      signal: controller.signal,
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") ?? "";
    let data: Json | null = null;
    if (contentType.includes("json")) {
      try {
        data = JSON.parse(new TextDecoder().decode(bytes)) as Json;
      } catch {
        data = null;
      }
    }
    return {
      status: response.status,
      data,
      headers: response.headers,
      bytes: bytes.byteLength,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function json(
  pathname: string,
  body: Row,
  session?: Session
): Promise<Response> {
  return api(pathname, { method: "POST", body: JSON.stringify(body) }, session);
}

async function patch(
  pathname: string,
  body: Row,
  session?: Session
): Promise<Response> {
  return api(
    pathname,
    { method: "PATCH", body: JSON.stringify(body) },
    session
  );
}

function errorCode(response: Response): string | null {
  const data = response.data as Row | null;
  const error = data?.error as Row | undefined;
  return typeof error?.code === "string" ? error.code : null;
}

function errorCodeFromData(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const error = (value as Row).error;
  if (!error || typeof error !== "object" || Array.isArray(error)) return null;
  const code = (error as Row).code;
  return typeof code === "string" ? code : null;
}

async function responseDiagnostic(
  response: PlaywrightResponse
): Promise<ResponseDiagnostic> {
  const data = await response.json().catch(() => null);
  return {
    status: response.status(),
    errorCode: errorCodeFromData(data),
    responseBodyRetained: false,
  };
}

async function login(
  email: string,
  password: string,
  expectedWorkspaceId: number,
  userId: number
): Promise<Session> {
  const response = await json("/auth/login", { email, password });
  const setCookie = response.headers.get("set-cookie") ?? "";
  const cookie = setCookie.match(/kt_session=[^;]+/)?.[0] ?? "";
  const data = response.data as Row | null;
  const workspace = data?.workspace as Row | undefined;
  if (
    response.status !== 200 ||
    !cookie ||
    numberValue(workspace?.id) !== expectedWorkspaceId
  )
    throw new Error(`LOGIN_FAILED:${response.status}`);
  return { cookie, userId, workspaceId: expectedWorkspaceId };
}

async function getScan(session: Session, scanId: number): Promise<Row | null> {
  const response = await api(`/scans/${scanId}`, {}, session);
  if (
    response.status !== 200 ||
    !response.data ||
    typeof response.data !== "object"
  )
    return null;
  return response.data as Row;
}

async function waitScan(session: Session, scanId: number): Promise<Row> {
  const started = Date.now();
  let last: Row | null = null;
  while (Date.now() - started < SCAN_TIMEOUT_MS) {
    assertNotExpired();
    last = await getScan(session, scanId);
    const scan = last?.scan as Row | undefined;
    if (
      scan &&
      ["completed", "failed", "cancelled"].includes(String(scan.status))
    )
      return last!;
    await new Promise(resolve => setTimeout(resolve, 2_000));
  }
  throw new Error(`SCAN_TIMEOUT:${scanId}`);
}

async function scanIdFromQueued(response: Response): Promise<number> {
  const id = safeId(
    (response.data as Row | null)?.scan &&
      ((response.data as Row).scan as Row).id
  );
  if (response.status !== 202 || !id)
    throw new Error(
      `SCAN_ENQUEUE_FAILED:${response.status}:${errorCode(response) ?? "UNKNOWN"}`
    );
  return id;
}

async function queueIdentity(
  workspaceId: number,
  scanId: number,
  expectedExtra: Row = {}
): Promise<Row> {
  const jobRows = await query(
    sql`SELECT id,workspace_id,job_key,kind,payload,status,attempts FROM kote_jobs WHERE workspace_id=${workspaceId} AND job_key=${`scan:${workspaceId}:${scanId}`} LIMIT 1`
  );
  if (jobRows.length !== 1) throw new Error("ATOMIC_JOB_IDENTITY_MISSING");
  const job = jobRows[0];
  const payload = parseJson(job.payload) as Row | null;
  if (
    numberValue(job.workspace_id) !== workspaceId ||
    String(job.job_key) !== `scan:${workspaceId}:${scanId}` ||
    String(job.kind) !== "scan" ||
    numberValue(payload?.scanId) !== scanId
  )
    throw new Error("ATOMIC_SCAN_JOB_MISMATCH");
  for (const [key, value] of Object.entries(expectedExtra))
    if (payload?.[key] !== value)
      throw new Error(`ATOMIC_SCAN_EXTRA_MISMATCH:${key}`);
  return {
    id: numberValue(job.id),
    status: job.status,
    payloadKeys: Object.keys(payload ?? {}).sort(),
  };
}

async function requestTotals(
  scanId: number,
  workspaceId: number
): Promise<{ count: number; bytes: number }> {
  const rows = await query(
    sql`SELECT COUNT(*) AS count,COALESCE(SUM(bytes),0) AS bytes FROM kote_scan_requests WHERE workspace_id=${workspaceId} AND scan_id=${scanId}`
  );
  return {
    count: numberValue(rows[0]?.count),
    bytes: numberValue(rows[0]?.bytes),
  };
}

async function sourcePolicy(scanId: number, workspaceId: number): Promise<Row> {
  const rows = await query(
    sql`SELECT id,workspace_id,app_id,profile,consents,status,phase,pages,requests,bytes FROM kote_scans WHERE id=${scanId} AND workspace_id=${workspaceId} LIMIT 1`
  );
  if (rows.length !== 1) throw new Error("SOURCE_SCAN_NOT_FOUND");
  const row = rows[0];
  const consents = parseJson(row.consents);
  if (!consents || typeof consents !== "object" || Array.isArray(consents))
    throw new Error("SOURCE_CONSENTS_NOT_OBJECT");
  for (const key of ["ownership", "supabase", "twoAccount", "keepTestAccounts"])
    if (typeof (consents as Row)[key] !== "boolean")
      throw new Error(`SOURCE_CONSENT_NOT_BOOLEAN:${key}`);
  if (String(row.profile) !== "full")
    throw new Error("SOURCE_PROFILE_NOT_FULL");
  return { ...row, consents };
}

async function scanRequests(session: Session, scanId: number): Promise<Row[]> {
  const response = await api(`/scans/${scanId}/requests`, {}, session);
  if (
    response.status !== 200 ||
    !response.data ||
    typeof response.data !== "object"
  )
    throw new Error(`REQUEST_LOG_FAILED:${response.status}`);
  const rows = (response.data as Row).requests;
  if (!Array.isArray(rows)) throw new Error("REQUEST_LOG_NOT_ARRAY");
  return rows.filter(item => item && typeof item === "object") as Row[];
}

function scanEvidence(scan: Row): Row {
  const evidence = scan.evidence;
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence))
    throw new Error("SCAN_EVIDENCE_MISSING");
  return evidence as Row;
}

function findingForRule(payload: Row, ruleId: string): Row | null {
  const findings = payload.findings;
  if (!Array.isArray(findings)) return null;
  return (
    (findings.find(
      item =>
        item &&
        typeof item === "object" &&
        String((item as Row).ruleId) === ruleId
    ) as Row | undefined) ?? null
  );
}

function assertTwoAccountEvidence(finding: Row | null): void {
  if (!finding) throw new Error("KT_AC_002_FINDING_MISSING");
  if (!/^[a-f0-9]{64}$/i.test(String(finding.fingerprint ?? "")))
    throw new Error("FINGERPRINT_NOT_SHA256");
  const evidence = finding.evidenceRedacted;
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence))
    throw new Error("KT_AC_002_EVIDENCE_MISSING");
  const row = evidence as Row;
  if (numberValue(row.matchedRecordCount) !== 1)
    throw new Error("MATCHED_RECORD_COUNT_NOT_ONE");
  if (
    !Array.isArray(row.matchedRecordHashes) ||
    row.matchedRecordHashes.length !== 1 ||
    !/^[a-f0-9]{64}$/i.test(String(row.matchedRecordHashes[0]))
  )
    throw new Error("MATCHED_RECORD_HASH_NOT_SHA256");
  if (
    !Array.isArray(row.ownerFields) ||
    !row.ownerFields.map(String).includes("user_id")
  )
    throw new Error("OWNER_FIELD_PROOF_MISSING");
  if (
    Object.keys(row).some(key =>
      /record.?id|row.?value|credential|password|email|token/i.test(key)
    )
  )
    throw new Error("UNSAFE_TWO_ACCOUNT_EVIDENCE_KEY");
  if (
    /matchedRecordIds|\"phone\"|\"name\"|asha@|ravi@|Test@12345/i.test(
      JSON.stringify(row)
    )
  )
    throw new Error("UNSAFE_TWO_ACCOUNT_EVIDENCE_VALUE");
}

async function setDemoIssue(issue: "idor", enabled: boolean): Promise<void> {
  if (!state.platformAdmin) throw new Error("PLATFORM_ADMIN_SESSION_MISSING");
  const response = await patch(
    `/admin/demo-apps/chai-corner/${issue}`,
    { enabled },
    state.platformAdmin
  );
  if (response.status !== 200)
    throw new Error(
      `DEMO_ISSUE_UPDATE_FAILED:${response.status}:${errorCode(response) ?? "UNKNOWN"}`
    );
}

async function saveOriginalIssue(): Promise<boolean> {
  if (!state.platformAdmin) throw new Error("PLATFORM_ADMIN_SESSION_MISSING");
  const response = await api("/admin/demo-apps", {}, state.platformAdmin);
  if (
    response.status !== 200 ||
    !response.data ||
    typeof response.data !== "object"
  )
    throw new Error("DEMO_ISSUE_READ_FAILED");
  const rows = (response.data as Row).demoApps;
  if (!Array.isArray(rows)) throw new Error("DEMO_ISSUE_ROWS_MISSING");
  const match = rows.find(
    item =>
      item &&
      typeof item === "object" &&
      String((item as Row).demoKey) === "chai-corner" &&
      String((item as Row).issueKey) === "idor"
  ) as Row | undefined;
  if (!match || typeof match.enabled !== "boolean")
    throw new Error("ORIGINAL_IDOR_NOT_FOUND");
  return match.enabled;
}

async function restoreOriginalIssue(): Promise<void> {
  if (state.originalIdor === null) return;
  if (state.globalIssueRestored) return;
  try {
    await setDemoIssue("idor", state.originalIdor);
  } catch {
    // Cleanup must not depend on an expired session, API cap, or audit deadline.
    // Restore only the exact global demo flag this audit was authorized to toggle.
    await execute(
      sql`UPDATE kote_demo_issues SET enabled=${state.originalIdor},updated_at=CURRENT_TIMESTAMP WHERE demo_key='chai-corner' AND issue_key='idor'`
    );
  }
  const rows = await query(
    sql`SELECT enabled FROM kote_demo_issues WHERE demo_key='chai-corner' AND issue_key='idor' LIMIT 1`
  );
  if (rows.length !== 1 || Boolean(rows[0].enabled) !== state.originalIdor)
    throw new Error("ORIGINAL_IDOR_RESTORE_UNCONFIRMED");
  state.globalIssueRestored = true;
  record("original-demo-idor-switch-restored", Date.now(), "pass", {
    enabled: state.originalIdor,
  });
}

async function updateVerificationHash(fixture: ClickFixture): Promise<void> {
  const verificationUrl = `${BASE_URL}/demo-apps/chai-corner/.well-known/kote-verify.txt`;
  const response = await fetch(verificationUrl, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status !== 200)
    throw new Error(`FIXTURE_VERIFICATION_HTTP_FAILED:${response.status}`);
  let token = await response.text();
  const actualHash = hashToken(token.trim());
  token = "";
  await execute(
    sql`UPDATE kote_verifications SET token_hash=${actualHash},token_hint='actual…demo',status='pending',last_checked_at=NULL,expires_at=NULL,evidence=${JSON.stringify({ fixtureId: fixture.fixtureId, syntheticFixture: false, executed: false, actualHttpWorkerProof: false, workerVerificationPending: true, productionExternalOriginProof: false, evidencePolicy: "runtime-ownership-preparation-only", note: "The fixture hash was prepared from the sanctioned built-in demo HTTP file; only subsequent worker verification establishes scan-time ownership." })} WHERE workspace_id=${fixture.workspaceId} AND app_id=${fixture.appIds.chai}`
  );
}

async function normalizeFixtureDemoTargets(
  fixture: ClickFixture
): Promise<void> {
  // The sanctioned built-in demo target is the server origin plus a scope path.
  // Keep this correction fixture-local so no existing demo app or product source
  // is changed; it also makes worker ownership verification deterministic.
  await execute(
    sql`UPDATE kote_apps SET origin=${BASE_URL},scope_path='/demo-apps/chai-corner' WHERE workspace_id=${fixture.workspaceId} AND id=${fixture.appIds.chai}`
  );
  await execute(
    sql`UPDATE kote_apps SET origin=${BASE_URL},scope_path='/demo-apps/tutorly' WHERE workspace_id=${fixture.workspaceId} AND id=${fixture.appIds.tutorly}`
  );
}

async function createPolicyIfNeeded(): Promise<void> {
  if (!state.owner || !state.fixture)
    throw new Error("OWNER_OR_FIXTURE_MISSING");
  const response = await json(
    `/apps/${state.fixture.appIds.chai}/policy-exports`,
    {
      policy: knownPolicy,
      deleteAfter: new Date(Date.now() + 7 * 86400000).toISOString(),
    },
    state.owner
  );
  if (response.status !== 201)
    throw new Error(
      `POLICY_CREATE_FAILED:${response.status}:${errorCode(response) ?? "UNKNOWN"}`
    );
}

async function inputCounts(): Promise<{ accounts: number; policies: number }> {
  if (!state.fixture) throw new Error("FIXTURE_MISSING");
  const accountRows = await query(
    sql`SELECT COUNT(*) AS count FROM kote_test_accounts WHERE workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai} AND delete_after>CURRENT_TIMESTAMP`
  );
  const policyRows = await query(
    sql`SELECT COUNT(*) AS count FROM kote_policy_exports WHERE workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai} AND delete_after>CURRENT_TIMESTAMP`
  );
  return {
    accounts: numberValue(accountRows[0]?.count),
    policies: numberValue(policyRows[0]?.count),
  };
}

async function snapshotSafeDatabase(): Promise<Record<string, Snapshot>> {
  const selections: Record<string, ReturnType<typeof sql>> = {
    users: sql`SELECT id,email,name,platform_role,theme,failed_logins,locked_until FROM kote_users ORDER BY id`,
    workspaces: sql`SELECT id,name,plan,agency,watermark_on FROM kote_workspaces ORDER BY id`,
    rules: sql`SELECT id,category,severity,confidence,owasp,title,enabled FROM kote_rules ORDER BY id`,
    // Only this explicitly toggled demo switch's audit timestamp may change.
    // Every enabled value and every other demo issue timestamp remains protected.
    demoIssues: sql`SELECT demo_key,issue_key,enabled,CASE WHEN demo_key='chai-corner' AND issue_key='idor' THEN NULL ELSE updated_at END AS updated_at FROM kote_demo_issues ORDER BY demo_key,issue_key`,
    scans: sql`SELECT id,workspace_id,app_id,profile,consents,status,phase,pages,requests,bytes FROM kote_scans ORDER BY id`,
    findings: sql`SELECT id,workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,status,first_seen_scan_id,last_seen_scan_id,fixed_scan_id FROM kote_findings ORDER BY id`,
    jobs: sql`SELECT id,workspace_id,job_key,kind,payload,status,attempts,max_attempts,run_after,finished_at FROM kote_jobs ORDER BY id`,
    scanRequests: sql`SELECT id,workspace_id,scan_id,method,url,purpose,status_code,bytes,duration_ms FROM kote_scan_requests ORDER BY id`,
    jobRuns: sql`SELECT id,job_id,workspace_id,kind,status,attempt,worker_id,metadata,finished_at,duration_ms,error FROM kote_job_runs ORDER BY id`,
  };
  const snapshot: Record<string, Snapshot> = {};
  for (const [key, statement] of Object.entries(selections)) {
    const result = await query(statement);
    snapshot[key] = { count: result.length, fingerprint: fingerprint(result) };
  }
  return snapshot;
}

function snapshotsEqual(
  a: Record<string, Snapshot>,
  b: Record<string, Snapshot>
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

async function fixtureRowsExist(): Promise<boolean> {
  if (!state.fixture) return false;
  const rows = await query(
    sql`SELECT id FROM kote_workspaces WHERE id IN (${state.fixture.workspaceId},${state.fixture.isolationWorkspaceId}) AND name LIKE ${`${state.fixture.prefix}%`}`
  );
  return rows.length === 2;
}

async function runFreshScan(
  label: string
): Promise<{ scanId: number; payload: Row }> {
  if (!state.owner || !state.fixture)
    throw new Error("OWNER_OR_FIXTURE_MISSING");
  const response = await json(
    "/scans",
    {
      appId: state.fixture.appIds.chai,
      profile: "full",
      consents: {
        ownership: true,
        supabase: true,
        twoAccount: true,
        keepTestAccounts: true,
      },
      password: state.fixture.password,
    },
    state.owner
  );
  const scanId = await scanIdFromQueued(response);
  if (label === "positive") state.initialScanId = scanId;
  await queueIdentity(state.fixture.workspaceId, scanId);
  const payload = await waitScan(state.owner, scanId);
  await assertCompletedScan(scanId, payload, label);
  return { scanId, payload };
}

export function runtimeRequestMetadataIssues(
  value: string,
  expectedOrigin: string
): string[] {
  try {
    const url = new URL(value);
    const scope = "/demo-apps/chai-corner";
    const issues: string[] = [];
    if (url.origin !== expectedOrigin) issues.push("origin");
    if (url.pathname !== scope && !url.pathname.startsWith(`${scope}/`))
      issues.push("scope");
    if (url.username || url.password) issues.push("userinfo");
    if (url.hash) issues.push("fragment");
    const query = [...url.searchParams.entries()];
    // The demo's opt-in count/column reads use this exact public projection.
    // No arbitrary query, credential, duplicate parameter, or token is accepted.
    if (
      query.length &&
      !(
        url.pathname === `${scope}/api/orders` &&
        query.length === 1 &&
        query[0][0] === "select" &&
        query[0][1] === "*"
      )
    )
      issues.push("unexpected-query");
    return issues;
  } catch {
    return ["invalid-url"];
  }
}

async function assertCompletedScan(
  scanId: number,
  payload: Row,
  label: string
): Promise<void> {
  if (!state.owner || !state.fixture)
    throw new Error("OWNER_OR_FIXTURE_MISSING");
  const scan = payload.scan as Row | undefined;
  const evidence = scan ? scanEvidence(scan) : {};
  const totals = await requestTotals(scanId, state.fixture.workspaceId);
  await progress(`scan-${label}-terminal`, "observed", {
    scanId,
    status: scan?.status,
    persistedRequests: scan?.requests,
    persistedBytes: scan?.bytes,
    loggedRequests: totals.count,
    loggedBytes: totals.bytes,
    executed: evidence.executed,
  });
  if (!scan || String(scan.status) !== "completed")
    throw new Error(`SCAN_NOT_COMPLETED:${label}`);
  if (
    numberValue(scan.requests) !== totals.count ||
    numberValue(scan.bytes) !== totals.bytes
  )
    throw new Error(`REQUEST_COUNTER_MISMATCH:${label}`);
  if (
    evidence.executed !== true ||
    evidence.seededHistory === true ||
    evidence.syntheticFixture === true
  )
    throw new Error(`LIVE_SCAN_EVIDENCE_INVALID:${label}`);
  if (
    !Array.isArray(scan.checkedRules) ||
    !scan.checkedRules.map(String).includes("KT-AC-002")
  )
    throw new Error(`AC002_NOT_CHECKED:${label}`);
  await sourcePolicy(scanId, state.fixture.workspaceId);
  const requests = await scanRequests(state.owner, scanId);
  const bGets = requests.filter(row =>
    String(row.purpose).includes("record B-owned GET")
  );
  const aReplays = requests.filter(row =>
    String(row.purpose).includes("replay B-owned GET with account A session")
  );
  if (
    !bGets.length ||
    !aReplays.length ||
    !bGets.some(b => aReplays.some(a => String(a.url) === String(b.url)))
  )
    throw new Error(`FRESH_B_A_REQUEST_PROOF_MISSING:${label}`);
  for (const row of [...bGets, ...aReplays])
    if (String(row.method) !== "GET")
      throw new Error(`TWO_ACCOUNT_METHOD_NOT_GET:${label}`);
  const expectedEndpoint = `${BASE_URL}/demo-apps/chai-corner/api/orders/2`;
  const recordB = bGets.find(
    row =>
      String(row.url) === expectedEndpoint &&
      numberValue(row.statusCode ?? row.status_code) === 200
  );
  const replayA = aReplays.find(row => String(row.url) === expectedEndpoint);
  const replayStatus = numberValue(replayA?.statusCode ?? replayA?.status_code);
  if (
    !recordB ||
    !replayA ||
    (label === "negative"
      ? ![401, 403, 404].includes(replayStatus)
      : replayStatus !== 200)
  )
    throw new Error(`EXACT_RECORD_REPLAY_PROOF_INVALID:${label}`);
  if (
    totals.count > 600 ||
    totals.bytes > 50 * 1024 * 1024 ||
    numberValue(scan.pages) > 200
  )
    throw new Error(`SCAN_CAPS_EXCEEDED:${label}`);
  for (const row of requests) {
    const url = new URL(String(row.url));
    const metadataIssues = runtimeRequestMetadataIssues(
      String(row.url),
      BASE_URL
    );
    if (metadataIssues.length) {
      record(`${label}-request-metadata-failure`, Date.now(), "fail", {
        scanId,
        issues: metadataIssues,
        method: row.method,
        pathHash: fingerprint(url.pathname),
        queryKeys: [...url.searchParams.keys()],
      });
      throw new Error(`SCAN_REQUEST_SCOPE_OR_PRIVACY_FAILED:${label}`);
    }
    const method = String(row.method);
    if (
      !["GET", "HEAD", "OPTIONS"].includes(method) &&
      !(method === "POST" && url.pathname.endsWith("/api/auth/sign-in"))
    )
      throw new Error(`SCAN_REQUEST_METHOD_FAILED:${label}`);
  }
  record(`${label}-exact-request-accounting-and-replay`, Date.now(), "pass", {
    scanId,
    persistedRequests: numberValue(scan.requests),
    loggedRequests: totals.count,
    persistedBytes: numberValue(scan.bytes),
    loggedBytes: totals.bytes,
    freshBStatus: 200,
    replayAStatus: replayStatus,
    scopeAndMethodsAllowed: true,
    sourceProfile: "full",
    consentBooleansRetained: true,
  });
}

async function captureFinding(
  page: Page,
  findingId: number,
  fileName: string
): Promise<void> {
  await page.goto(`${BASE_URL}/app/findings/${findingId}`, {
    waitUntil: "domcontentloaded",
    timeout: REQUEST_TIMEOUT_MS,
  });
  await page
    .locator("main h1")
    .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
  await page
    .locator("main .workspace-detail-origin")
    .filter({ hasText: "KT-AC-002" })
    .first()
    .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
  await page
    .getByRole("button", { name: "Mark fixed", exact: true })
    .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
  await page.screenshot({
    path: path.join(REPORT_DIR, fileName),
    fullPage: true,
  });
}

async function loginInBrowser(
  page: Page,
  fixture: ClickFixture
): Promise<void> {
  await page.goto(`${BASE_URL}/login`, {
    waitUntil: "domcontentloaded",
    timeout: REQUEST_TIMEOUT_MS,
  });
  await page.locator("#auth-email").fill(fixture.users.owner.email);
  await page.locator("#auth-password").fill(fixture.password);
  await page.getByRole("button", { name: /^Log in$/ }).click();
  await page.waitForURL(/\/app(?:\/|$)/, { timeout: REQUEST_TIMEOUT_MS });
  const cookie = (await page.context().cookies(BASE_URL)).find(
    item => item.name === "kt_session"
  );
  if (!cookie) throw new Error("BROWSER_OWNER_SESSION_MISSING");
  // Subsequent API assertions and expiry target the actual browser session.
  state.owner = {
    cookie: `kt_session=${cookie.value}`,
    userId: fixture.users.owner.id,
    workspaceId: fixture.workspaceId,
  };
}

async function expireFixtureStepUp(label = "step-up-expiry-readback"): Promise<void> {
  if (!state.fixture || !state.owner) throw new Error("OWNER_SESSION_MISSING");
  const tokenHash = hashToken(cookieValue(state.owner.cookie));
  await execute(
    sql`UPDATE kote_sessions SET step_up_until=DATE_SUB(CURRENT_TIMESTAMP,INTERVAL 1 SECOND) WHERE user_id=${state.fixture.users.owner.id} AND token_hash=${tokenHash}`
  );
  const rows = await query(
    sql`SELECT COUNT(*) AS count FROM kote_sessions WHERE user_id=${state.fixture.users.owner.id} AND token_hash=${tokenHash} AND step_up_until<CURRENT_TIMESTAMP`
  );
  const readbackCount = numberValue(rows[0]?.count);
  if (readbackCount !== 1) throw new Error("STEP_UP_EXPIRY_READBACK_FAILED");
  record(label, Date.now(), "pass", {
    expired: true,
    readbackCount,
    cookiePersisted: false,
  });
}

async function assertNoNewFixtureScan(
  beforeCount: number,
  beforeJobs: number
): Promise<void> {
  if (!state.fixture) throw new Error("FIXTURE_MISSING");
  const scans = await query(
    sql`SELECT COUNT(*) AS count FROM kote_scans WHERE workspace_id=${state.fixture.workspaceId}`
  );
  const jobs = await query(
    sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE workspace_id=${state.fixture.workspaceId}`
  );
  if (
    numberValue(scans[0]?.count) !== beforeCount ||
    numberValue(jobs[0]?.count) !== beforeJobs
  )
    throw new Error("UNEXPECTED_FIXTURE_QUEUE_AFTER_CANCEL_OR_INPUT_ERROR");
}

async function browserMarkFixedFlow(page: Page): Promise<number> {
  if (!state.fixture || !state.initialFindingId || !state.owner)
    throw new Error("INITIAL_FINDING_MISSING");
  await expireFixtureStepUp();
  const beforeScans = numberValue(
    (
      await query(
        sql`SELECT COUNT(*) AS count FROM kote_scans WHERE workspace_id=${state.fixture.workspaceId}`
      )
    )[0]?.count
  );
  const beforeJobs = numberValue(
    (
      await query(
        sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE workspace_id=${state.fixture.workspaceId}`
      )
    )[0]?.count
  );
  await page.goto(`${BASE_URL}/app/findings/${state.initialFindingId}`, {
    waitUntil: "domcontentloaded",
    timeout: REQUEST_TIMEOUT_MS,
  });
  const markFixed = page.getByRole("button", {
    name: "Mark fixed",
    exact: true,
  });
  await markFixed.click();
  await page
    .getByRole("heading", { name: "Confirm your password" })
    .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
  await page.locator("#kote-step-up-password").fill(state.fixture.password);
  await page.screenshot({
    path: path.join(REPORT_DIR, "password-step-up-390x844.png"),
    fullPage: true,
  });
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await cancel.click();
  await page
    .locator("#kote-step-up-password")
    .waitFor({ state: "detached", timeout: REQUEST_TIMEOUT_MS });
  await assertNoNewFixtureScan(beforeScans, beforeJobs);
  const unchanged = await api(
    `/findings/${state.initialFindingId}`,
    {},
    state.owner
  );
  if (
    unchanged.status !== 200 ||
    String(((unchanged.data as Row).finding as Row).status) !== "open"
  )
    throw new Error("CANCEL_CHANGED_FINDING_STATE");
  await page.waitForFunction(
    () => document.activeElement?.textContent?.trim() === "Mark fixed",
    undefined,
    { timeout: REQUEST_TIMEOUT_MS }
  );
  record("phone-step-up-cancel-clears-password-no-queue", Date.now(), "pass", {
    queued: false,
    findingStatus: "open",
    focusReturned: true,
  });

  let queuedScanId: number | null = null;
  const statusResponsePromise = page.waitForResponse(
    response =>
      response
        .url()
        .includes(`/api/v1/findings/${state.initialFindingId}/status`) &&
      response.request().method() === "POST" &&
      response.status() === 200,
    { timeout: REQUEST_TIMEOUT_MS }
  );
  await markFixed.click();
  await page
    .getByRole("heading", { name: "Confirm your password" })
    .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
  if (await page.locator("#kote-step-up-password").inputValue())
    throw new Error("CANCELLED_STEP_UP_PASSWORD_RETAINED");
  await page.locator("#kote-step-up-password").fill(state.fixture.password);
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  const actionResponse = await statusResponsePromise;
  const capturedStatusResponse: { status: number; data: Json | null } = {
    status: actionResponse.status(),
    data: (await actionResponse.json().catch(() => null)) as Json | null,
  };
  await page.waitForURL(/\/app\/scans\/\d+$/, { timeout: REQUEST_TIMEOUT_MS });
  queuedScanId = safeId(page.url().match(/\/app\/scans\/(\d+)$/)?.[1]);
  if (
    !queuedScanId ||
    !capturedStatusResponse ||
    capturedStatusResponse.status !== 200
  )
    throw new Error("UI_FIXED_RECHECK_RESPONSE_MISSING");
  const apiQueuedId = safeId(
    ((capturedStatusResponse.data as Row).scan as Row | undefined)?.id ??
      (capturedStatusResponse.data as Row).scanId
  );
  if (apiQueuedId !== queuedScanId)
    throw new Error("UI_NAVIGATION_SCAN_ID_MISMATCH");
  const immediate = await api(
    `/findings/${state.initialFindingId}`,
    {},
    state.owner
  );
  const immediateFinding = (immediate.data as Row).finding as Row;
  if (
    immediate.status !== 200 ||
    String(immediateFinding.status) !== "open" ||
    !String(immediateFinding.statusReason ?? "").includes("Recheck queued")
  )
    throw new Error("OPTIMISTIC_FIXED_STATE");
  await queueIdentity(state.fixture.workspaceId, queuedScanId, {
    findingId: state.initialFindingId,
    ruleId: "KT-AC-002",
  });
  await page.screenshot({
    path: path.join(REPORT_DIR, "targeted-recheck-live-390x844.png"),
    fullPage: true,
  });
  record(
    "phone-step-up-retry-exact-scan-no-optimistic-fixed",
    Date.now(),
    "pass",
    {
      status: 200,
      scanId: queuedScanId,
      findingStatus: "open",
      passwordClearedOnReopen: true,
    }
  );
  return queuedScanId;
}

async function deleteFixtureInputs(): Promise<void> {
  if (!state.fixture) throw new Error("FIXTURE_MISSING");
  await execute(
    sql`DELETE FROM kote_test_accounts WHERE workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai}`
  );
  await execute(
    sql`DELETE FROM kote_policy_exports WHERE workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai}`
  );
}

async function prepareMissingInputSyntheticRows(): Promise<void> {
  if (!state.fixture) throw new Error("FIXTURE_MISSING");
  const syntheticConsents = JSON.stringify({
    auditFixture: true,
    fixtureId: state.fixture.fixtureId,
    syntheticFixture: true,
    executed: false,
    evidencePolicy: "never-executed",
    seededHistory: true,
    demo: true,
    seedMarker: "seeded-history-v1",
    ownership: true,
    supabase: true,
    twoAccount: true,
    keepTestAccounts: true,
  });
  await execute(
    sql`UPDATE kote_scans SET profile='full',consents=${syntheticConsents} WHERE id=${state.fixture.scanIds.chai} AND workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai}`
  );
  await execute(
    sql`UPDATE kote_findings SET rule_id='KT-AC-002',location=${JSON.stringify({ path: "/demo-apps/chai-corner/api/orders/2", method: "GET" })},evidence_redacted=${JSON.stringify({ source: "bounded missing-input fixture", syntheticFixture: true, executed: false, evidencePolicy: "never-executed" })},status='reopened',status_reason=NULL WHERE id=${state.fixture.findingIds.chai} AND workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai} AND scan_id=${state.fixture.scanIds.chai}`
  );
  const rows = await query(
    sql`SELECT profile,consents FROM kote_scans WHERE id=${state.fixture.scanIds.chai} AND workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai} LIMIT 1`
  );
  const consents = parseJson(rows[0]?.consents) as Row | null;
  if (
    rows.length !== 1 ||
    String(rows[0]?.profile) !== "full" ||
    consents?.syntheticFixture !== true ||
    consents?.executed !== false ||
    consents?.ownership !== true ||
    consents?.supabase !== true ||
    consents?.twoAccount !== true ||
    consents?.keepTestAccounts !== true
  )
    throw new Error("MISSING_INPUT_SYNTHETIC_SCAN_PREPARATION_FAILED");
  record("missing-input-own-synthetic-full-fixture-prepared", Date.now(), "pass", {
    profile: "full",
    consents: "all boolean true",
    syntheticFixture: true,
    executed: false,
    workerProof: false,
    findingRule: "KT-AC-002",
    scopedPath: "/demo-apps/chai-corner/api/orders/2",
  });
}

async function fixtureFindingCountAndStatuses(): Promise<{
  count: number;
  statuses: string[];
}> {
  if (!state.fixture) throw new Error("FIXTURE_MISSING");
  const rows = await query(
    sql`SELECT status FROM kote_findings WHERE workspace_id=${state.fixture.workspaceId} AND app_id=${state.fixture.appIds.chai} ORDER BY id`
  );
  return {
    count: rows.length,
    statuses: rows.map(row => String(row.status)),
  };
}

async function runMissingInputOnly(): Promise<void> {
  if (!state.fixture || !state.owner) throw new Error("OWNER_OR_FIXTURE_MISSING");
  const beforeScans = numberValue(
    (
      await query(
        sql`SELECT COUNT(*) AS count FROM kote_scans WHERE workspace_id=${state.fixture.workspaceId}`
      )
    )[0]?.count
  );
  const beforeJobs = numberValue(
    (
      await query(
        sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE workspace_id=${state.fixture.workspaceId}`
      )
    )[0]?.count
  );
  const beforeFindings = await fixtureFindingCountAndStatuses();
  state.browser = await chromium.launch({ headless: true });
  const context = await state.browser.newContext({ viewport: PHONE_VIEWPORT });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", error => {
    if (pageErrors.length < 10) pageErrors.push(sanitizedText(error));
  });
  try {
    await loginInBrowser(page, state.fixture);
    if (!state.reopenedFindingId) state.reopenedFindingId = state.fixture.findingIds.chai;
    await page.goto(`${BASE_URL}/app/findings/${state.reopenedFindingId}`, {
      waitUntil: "domcontentloaded",
      timeout: REQUEST_TIMEOUT_MS,
    });
    await captureFinding(
      page,
      state.reopenedFindingId,
      "missing-input-finding-390x844.png"
    );
    await deleteFixtureInputs();
    const retained = await inputCounts();
    if (retained.accounts !== 0 || retained.policies !== 0)
      throw new Error("MISSING_INPUT_FIXTURE_INPUT_DELETE_FAILED");
    await expireFixtureStepUp("missing-input-step-up-expiry-readback");

    const markFixed = page.getByRole("button", {
      name: "Mark fixed",
      exact: true,
    });
    const statusUrl = `/api/v1/findings/${state.reopenedFindingId}/status`;
    const firstResponsePromise = page.waitForResponse(
      response =>
        response.url().includes(statusUrl) &&
        response.request().method() === "POST",
      { timeout: REQUEST_TIMEOUT_MS }
    );
    await markFixed.click();
    const firstResponse = await firstResponsePromise;
    const firstDiagnostic = await responseDiagnostic(firstResponse);
    state.missingInputDiagnostics.firstStatusResponse = firstDiagnostic;
    const stepUpHeading = page.getByRole("heading", {
      name: "Confirm your password",
    });
    const dialogVisible = await stepUpHeading.isVisible().catch(() => false);
    state.missingInputDiagnostics.dialogVisibleAfterFirstResponse = dialogVisible;
    state.missingInputDiagnostics.pageErrorsBeforeDialogWait = pageErrors.length;
    if (
      firstDiagnostic.status !== 403 ||
      firstDiagnostic.errorCode !== "STEP_UP_REQUIRED" ||
      !dialogVisible
    )
      throw new Error("MISSING_INPUT_FIRST_RESPONSE_OR_STEP_UP_INVALID");
    await stepUpHeading.waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });

    const retryResponsePromise = page.waitForResponse(
      response =>
        response.url().includes(statusUrl) &&
        response.request().method() === "POST",
      { timeout: REQUEST_TIMEOUT_MS }
    );
    await page.locator("#kote-step-up-password").fill(state.fixture.password);
    await page.getByRole("button", { name: "Confirm and continue" }).click();
    const retryResponse = await retryResponsePromise;
    const retryDiagnostic = await responseDiagnostic(retryResponse);
    state.missingInputDiagnostics.correctPasswordRetryResponse = retryDiagnostic;
    if (
      retryDiagnostic.status !== 409 ||
      retryDiagnostic.errorCode !== "NEEDS_INPUT"
    )
      throw new Error("MISSING_INPUT_RETRY_RESPONSE_INVALID");
    await page
      .getByRole("alert")
      .filter({ hasText: /current test accounts|Add two/i })
      .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
    const setupLink = page.getByRole("link", {
      name: /Open this app's scan-input setup/i,
    });
    const expectedSetupHref = `/app/apps/${state.fixture.appIds.chai}/scan`;
    const setupHref = await setupLink.getAttribute("href");
    if (setupHref !== expectedSetupHref)
      throw new Error("MISSING_INPUT_SETUP_LINK_SCOPE_INVALID");
    await setupLink.click();
    await page.waitForURL(new RegExp(`/app/apps/${state.fixture.appIds.chai}/scan$`), {
      timeout: REQUEST_TIMEOUT_MS,
    });
    await assertNoNewFixtureScan(beforeScans, beforeJobs);
    const afterFindings = await fixtureFindingCountAndStatuses();
    if (
      afterFindings.count !== beforeFindings.count ||
      JSON.stringify(afterFindings.statuses) !== JSON.stringify(beforeFindings.statuses)
    )
      throw new Error("MISSING_INPUT_FINDING_CHANGED");
    state.missingInputDiagnostics.noNewScanOrJob = true;
    state.missingInputDiagnostics.findingCountUnchanged = true;
    state.missingInputDiagnostics.pageErrorsAfterRetry = pageErrors.length;
    record("missing-input-first-403-step-up-then-409-no-queue", Date.now(), "pass", {
      firstStatus: firstDiagnostic.status,
      firstCode: firstDiagnostic.errorCode,
      dialogVisible,
      retryStatus: retryDiagnostic.status,
      retryCode: retryDiagnostic.errorCode,
      setupHref,
      noNewScanOrJob: true,
      findingCountUnchanged: true,
      pageErrorCount: pageErrors.length,
      responseBodiesRetained: false,
      actualHttpWorkerProof: false,
    });
    await progress("missing-input-only", "completed", {
      firstStatus: firstDiagnostic.status,
      firstCode: firstDiagnostic.errorCode,
      retryStatus: retryDiagnostic.status,
      retryCode: retryDiagnostic.errorCode,
      queueCreated: false,
      findingCountUnchanged: true,
      actualHttpWorkerProof: false,
      globalDemoIssueTouched: false,
    });
  } catch (error) {
    state.missingInputDiagnostics.pageErrors = pageErrors;
    await page
      .screenshot({
        path: path.join(REPORT_DIR, "missing-input-diagnostic-failure-390x844.png"),
        fullPage: true,
      })
      .catch(() => undefined);
    throw error;
  } finally {
    await context.close();
  }
}

async function runFixtureMonitor(): Promise<void> {
  if (!state.fixture || !state.owner)
    throw new Error("OWNER_OR_FIXTURE_MISSING");
  const created = await json(
    "/monitors",
    {
      appId: state.fixture.appIds.chai,
      cadence: "weekly",
      checks: { rescan: true },
    },
    state.owner
  );
  const monitor = (created.data as Row | null)?.monitor as Row | undefined;
  const monitorId = safeId(monitor?.id);
  if (
    created.status !== 201 ||
    !monitorId ||
    numberValue(monitor?.workspace_id) !== state.fixture.workspaceId ||
    numberValue(monitor?.app_id) !== state.fixture.appIds.chai
  )
    throw new Error("MONITOR_CREATE_SCOPE_FAILED");
  state.monitorId = monitorId;
  const response = await api(
    `/monitors/${monitorId}/run`,
    { method: "POST" },
    state.owner
  );
  const scanId = await scanIdFromQueued(response);
  state.monitorScanId = scanId;
  const job = (response.data as Row).job as Row | undefined;
  const persistedJob = await queueIdentity(state.fixture.workspaceId, scanId);
  if (
    !job ||
    numberValue(job.id) !== numberValue(persistedJob.id) ||
    numberValue((job.payload as Row)?.scanId) !== scanId
  )
    throw new Error("MONITOR_RESPONSE_JOB_IDENTITY_FAILED");
  await sourcePolicy(scanId, state.fixture.workspaceId);
  const payload = await waitScan(state.owner, scanId);
  await assertCompletedScan(scanId, payload, "monitor");
  assertTwoAccountEvidence(findingForRule(payload, "KT-AC-002"));
  const retained = await inputCounts();
  if (retained.accounts !== 2 || retained.policies < 1)
    throw new Error("MONITOR_INPUT_RETENTION_FAILED");
  record(
    "manual-monitor-full-profile-exact-worker-and-job",
    Date.now(),
    "pass",
    {
      monitorId,
      scanId,
      jobId: numberValue(job.id),
      profile: "full",
      accountCount: retained.accounts,
      policyCount: retained.policies,
      keepTestAccounts: true,
      nativeCadenceProof: false,
      publishedScheduleProof: false,
    }
  );
}

async function cancelActiveFixtureJobs(): Promise<void> {
  if (!state.fixture) return;
  const active = await query(
    sql`SELECT id FROM kote_scans WHERE workspace_id=${state.fixture.workspaceId} AND status IN ('queued','running')`
  );
  for (const row of active) {
    if (state.owner)
      await api(
        `/scans/${numberValue(row.id)}/cancel`,
        { method: "POST" },
        state.owner
      ).catch(() => undefined);
    await execute(
      sql`UPDATE kote_scans SET status='cancelled',finished_at=COALESCE(finished_at,CURRENT_TIMESTAMP) WHERE id=${numberValue(row.id)} AND workspace_id=${state.fixture.workspaceId} AND status IN ('queued','running')`
    );
    await execute(
      sql`UPDATE kote_jobs SET status='cancelled',finished_at=COALESCE(finished_at,CURRENT_TIMESTAMP),error='SCAN_CANCELLED' WHERE workspace_id=${state.fixture.workspaceId} AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.scanId'))=${numberValue(row.id)} AND status IN ('queued','running')`
    );
  }
}

async function writeReport(
  finalStatus: string,
  fatal?: unknown
): Promise<void> {
  const pass = checks.filter(check => check.status === "pass").length;
  const fail = checks.filter(check => check.status === "fail").length;
  const blocked = checks.filter(check => check.status === "blocked").length;
  const fixtureMeta = state.fixtureMeta
    ? {
        ...state.fixtureMeta,
        initialScanId: state.initialScanId,
        negativeScanId: state.negativeScanId,
        reopenedScanId: state.reopenedScanId,
        initialFindingId: state.initialFindingId,
        reopenedFindingId: state.reopenedFindingId,
        monitorId: state.monitorId,
        monitorScanId: state.monitorScanId,
      }
    : null;
  const reportPath = state.missingInputOnly
    ? MISSING_INPUT_REPORT_PATH
    : REPORT_PATH;
  const lines = [
    `<!-- ${SOURCE_HEADER} -->`,
    state.missingInputOnly
      ? "# Two-account missing-input diagnosis"
      : "# Two-account runtime recheck audit",
    "",
    `Status: **${finalStatus}**. Checks: **${pass} passed**, **${fail} failed**, **${blocked} blocked**.`,
    "",
    "## Evidence boundary",
    "",
    state.missingInputOnly
      ? "This bounded probe uses one fresh generated Chai fixture only. Its scan and finding rows are synthetic rendering fixtures (`syntheticFixture: true`, `executed: false`, `evidencePolicy: never-executed`). The probe never queues a scan and makes no claim of actual HTTP worker proof."
      : "This audit uses fresh generated Chai fixtures only. The helper’s synthetic scan/finding rows are rendering fixtures (`syntheticFixture: true`, `executed: false`, `evidencePolicy: never-executed`) and are never treated as actual evidence. Actual proof comes only from fresh worker scans whose response has `executed: true`, `checkedRules` containing `KT-AC-002`, and a persisted request log showing a fresh B-owned GET followed by an A-session replay.",
    "",
    "The fixture verification hash is prepared from the SHA-256 hash of the sanctioned built-in demo file response. The raw token is discarded and never written to output. Preparation remains pending/executed:false until the worker re-verifies ownership; it does not claim production external-origin proof.",
    "",
    "Only safe metadata is persisted: Kote scan/finding identifiers, statuses, counts, SHA-256 fingerprints/hashes, request method/purpose/status/counters, and sanitized phase details. No raw cookie, password, secret, token, response body, demo record ID, row value, or credential is persisted.",
    "",
    "Protected snapshots compare only the selected metadata fields for users, workspaces, rules, demo issues, scans, findings, jobs, scan requests and job runs. They are not an exhaustive snapshot of every table or column. All demo switch values and all other demo issue timestamps are included. Only the expressly toggled Chai IDOR switch's updated_at is excluded because legitimate apply/restore calls advance its audit timestamp. The original enabled value is restored and verified before fixture users/sessions are removed; failure to confirm restoration retains the fixture for recovery.",
    "",
    ...(state.missingInputOnly
      ? [
          "## Diagnosis",
          "",
          "The original v2 timeout was a harness-observation gap: the first status response was not retained before the dialog wait. The shared expiry helper also filtered the browser-login session by `workspace_id`, although that session stores the workspace as NULL; the helper could therefore report no expiry update. The harness now targets the exact current session token and verifies the expiry readback. This probe confirmed the expected product path: first `403 STEP_UP_REQUIRED`, visible password dialog, then `409 NEEDS_INPUT` after the correct password, with no scan/job and no finding change.",
          "",
          "No product defect is confirmed by this probe. It uses synthetic rows only, does not run a worker, and does not toggle the global demo vulnerability.",
          "",
          "## Exact next step",
          "",
          "Keep the product unchanged. If full runtime acceptance is required, run the existing full command only after the parent preserves the v2 full report; do not relabel the prior v2 result as passed. The bounded probe result itself is complete at `output/reports/two-account-missing-input-v1/results.json`.",
          "",
        ]
      : []),
    "## Parent execution contract",
    "",
    state.missingInputOnly
      ? "The parent supplied the already-running product. This probe never starts or restarts the source or queue worker and never toggles the global Chai demo vulnerability:"
      : "The parent must freeze/restart the product and explicitly run the prepared command. This runner never starts or restarts the source or queue worker:",
    "",
    "```bash",
    state.missingInputOnly
      ? "KOTE_BASE_URL=http://127.0.0.1:3000 KOTE_TWO_ACCOUNT_OUT=output/reports/two-account-missing-input-v1 pnpm tsx scripts/two-account-recheck-audit.ts --generation10-ready --missing-input-only"
      : "KOTE_BASE_URL=http://127.0.0.1:3000 pnpm tsx scripts/two-account-recheck-audit.ts --generation10-ready",
    "```",
    "",
    "The live queue worker must already be available. Each scan has a 240-second timeout and the whole run has a 20-minute deadline. No source flag is polled and no schedule is created.",
    "",
    "## Assertions",
    "",
    "| Check | Status | Duration | Sanitized details |",
    "|---|---:|---:|---|",
    ...checks.map(
      check =>
        `| ${check.name} | ${check.status} | ${check.durationMs} ms | ${check.details ? `\`${JSON.stringify(check.details).replaceAll("|", "\\|")}\`` : ""} |`
    ),
    "",
    "## Safe run metadata",
    "",
    "```json",
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        finalStatus,
        apiCalls,
        elapsedMs: runStartedAt ? Date.now() - runStartedAt : null,
        fixture: fixtureMeta,
        fixtureCleaned: state.fixtureCleaned,
        globalIssueRestored: state.globalIssueRestored,
        protectedSnapshotRestored: state.protectedSnapshotRestored,
        missingInputOnly: state.missingInputOnly,
        missingInputDiagnostics: state.missingInputDiagnostics,
        globalDemoIssueTouched: state.originalIdor !== null,
        cleanupErrors: state.cleanupErrors,
        fatal: fatal ? sanitizedText(fatal) : undefined,
      },
      null,
      2
    ),
    "```",
    "",
  ];
  await writeFile(reportPath, lines.join("\n"), "utf8");
  await atomicJson(
    "results.json",
    safeDetails({
      finalStatus,
      checks,
      fixture: fixtureMeta,
      fixtureCleaned: state.fixtureCleaned,
      globalIssueRestored: state.globalIssueRestored,
      protectedSnapshotRestored: state.protectedSnapshotRestored,
      missingInputOnly: state.missingInputOnly,
      missingInputDiagnostics: state.missingInputDiagnostics,
      globalDemoIssueTouched: state.originalIdor !== null,
      cleanupErrors: state.cleanupErrors,
      apiCalls,
      elapsedMs: runStartedAt ? Date.now() - runStartedAt : null,
    })
  );
}

async function main(): Promise<void> {
  if (!process.argv.includes(READY_FLAG))
    throw new Error("GENERATION10_READY_FLAG_REQUIRED");
  runStartedAt = Date.now();
  deadline = runStartedAt + TOTAL_TIMEOUT_MS;
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL_REQUIRED");
  if (!(await getDb())) throw new Error("DATABASE_UNAVAILABLE");
  await mkdir(REPORT_DIR, { recursive: true });
  await progress("preflight", "started", {
    baseUrl: BASE_URL,
    scanTimeoutMs: SCAN_TIMEOUT_MS,
    totalTimeoutMs: TOTAL_TIMEOUT_MS,
    apiCallCap: MAX_API_CALLS,
    worker: "parent-provided; runner does not start worker",
  });
  state.baseline = await snapshotSafeDatabase();
  record("baseline.safe-metadata-fingerprint", Date.now(), "pass", {
    tables: Object.keys(state.baseline),
  });

  await progress("fixture", "started");
  state.fixture = await createClickFixtures({ baseUrl: BASE_URL });
  state.fixtureMeta = {
    fixtureId: state.fixture.fixtureId,
    workspaceIds: [
      state.fixture.workspaceId,
      state.fixture.isolationWorkspaceId,
    ],
    appId: state.fixture.appIds.chai,
  };
  if (
    state.fixture.workspaceId <= 2 ||
    state.fixture.isolationWorkspaceId <= 2 ||
    state.fixture.workspaceId === state.fixture.isolationWorkspaceId
  )
    throw new Error("FIXTURE_WORKSPACE_NOT_FRESH");
  await normalizeFixtureDemoTargets(state.fixture);
  await updateVerificationHash(state.fixture);
  state.owner = await login(
    state.fixture.users.owner.email,
    state.fixture.password,
    state.fixture.workspaceId,
    state.fixture.users.owner.id
  );
  state.platformAdmin = await login(
    state.fixture.users.platformAdmin.email,
    state.fixture.password,
    state.fixture.workspaceId,
    state.fixture.users.platformAdmin.id
  );
  await json(
    "/auth/step-up",
    { password: state.fixture.password },
    state.owner
  );
  await createPolicyIfNeeded();
  const retained = await inputCounts();
  if (retained.accounts !== 2 || retained.policies < 1)
    throw new Error("FIXTURE_INPUTS_NOT_READY");
  record("fresh-fixture-and-inputs", Date.now(), "pass", {
    workspaceCount: 2,
    roleCount: 6,
    accounts: retained.accounts,
    policies: retained.policies,
    syntheticRows: true,
  });
  await progress("fixture", "completed", {
    workspaceCount: 2,
    roleCount: 6,
    syntheticRows: true,
    verification:
      "actual-http-hash-installed; worker-proof-only-not-production-origin-proof",
  });

  if (state.missingInputOnly) {
    await prepareMissingInputSyntheticRows();
    await runMissingInputOnly();
    const afterRunInputs = await inputCounts();
    if (afterRunInputs.accounts !== 0 || afterRunInputs.policies !== 0)
      throw new Error("MISSING_INPUT_FIXTURE_INPUT_DELETE_SCOPE_FAILED");
    await cancelActiveFixtureJobs();
    await progress("cleanup", "started", {
      cancelActiveFixtureJobs: true,
      globalDemoIssueTouched: false,
    });
    await cleanupClickFixtures(state.fixture);
    state.fixture = null;
    state.fixtureCleaned = true;
    if (state.baseline) {
      const after = await snapshotSafeDatabase();
      state.protectedSnapshotRestored = snapshotsEqual(state.baseline, after);
      if (!state.protectedSnapshotRestored)
        throw new Error("UNRELATED_DATA_CHANGED_OR_SCAN_HISTORY_NOT_RESTORED");
      record(
        "missing-input-unrelated-users-workspaces-rules-and-history-unchanged",
        Date.now(),
        "pass",
        {
          baselineFingerprints: Object.keys(state.baseline).length,
          fixtureHistoryDeleted: true,
          globalDemoIssueTouched: false,
        }
      );
    }
    await progress("cleanup", "completed", {
      fixtureDeleted: true,
      unrelatedDataUnchanged: true,
      globalDemoIssueTouched: false,
    });
    return;
  }

  state.originalIdor = await saveOriginalIssue();
  await setDemoIssue("idor", true);
  await progress("positive-scan", "started", {
    issue: "idor=true",
    profile: "full",
    consents: "all boolean true",
    keepTestAccounts: true,
  });
  const positive = await runFreshScan("positive");
  state.initialScanId = positive.scanId;
  const positiveFinding = findingForRule(positive.payload, "KT-AC-002");
  assertTwoAccountEvidence(positiveFinding);
  state.initialFindingId = safeId(positiveFinding?.id);
  if (!state.initialFindingId) throw new Error("INITIAL_FINDING_ID_MISSING");
  await checked(
    "positive-actual-worker-evidence",
    async () => ({
      scanId: positive.scanId,
      findingId: state.initialFindingId,
      sourcePolicy: await sourcePolicy(
        positive.scanId,
        state.fixture!.workspaceId
      ),
    }),
    value => String((value.sourcePolicy as Row).profile) === "full",
    value => ({
      scanId: value.scanId,
      findingId: value.findingId,
      profile: (value.sourcePolicy as Row).profile,
      consents: (value.sourcePolicy as Row).consents,
    })
  );
  record("positive-ac002-safe-evidence", Date.now(), "pass", {
    matchedRecordCount: 1,
    matchedRecordHashCount: 1,
    fingerprintLength: 64,
    requestProof: "fresh B GET + A replay",
    rawRecordIds: false,
  });
  await progress("positive-scan", "completed", {
    scanId: positive.scanId,
    findingId: state.initialFindingId,
    checkedRulesIncludes: "KT-AC-002",
  });

  state.browser = await chromium.launch({ headless: true });
  const context = await state.browser.newContext({ viewport: PHONE_VIEWPORT });
  const page = await context.newPage();
  await loginInBrowser(page, state.fixture);
  await captureFinding(
    page,
    state.initialFindingId,
    "finding-initial-390x844.png"
  );
  record("phone-finding-ui-captured", Date.now(), "pass", {
    viewport: "390x844",
    screenshot: "finding-initial-390x844.png",
  });

  await setDemoIssue("idor", false);
  await progress("negative-recheck", "started", {
    issue: "idor=false",
    action: "Mark fixed via phone UI",
  });
  const fixedScanId = await browserMarkFixedFlow(page);
  const negative = await waitScan(state.owner, fixedScanId);
  await assertCompletedScan(fixedScanId, negative, "negative");
  state.negativeScanId = fixedScanId;
  const negativeScan = negative.scan as Row;
  const negativeEvidence = scanEvidence(negativeScan);
  if (
    String(negativeScan.status) !== "completed" ||
    !Array.isArray(negativeScan.checkedRules) ||
    !negativeScan.checkedRules.map(String).includes("KT-AC-002") ||
    findingForRule(negative, "KT-AC-002")
  )
    throw new Error("NEGATIVE_AC002_RECHECK_INVALID");
  const fixedPayload = await api(
    `/findings/${state.initialFindingId}`,
    {},
    state.owner
  );
  const fixedFinding = (fixedPayload.data as Row).finding as Row;
  if (
    fixedPayload.status !== 200 ||
    String(fixedFinding.status) !== "fixed" ||
    safeId(fixedFinding.fixedScanId) !== fixedScanId
  )
    throw new Error("INITIAL_FINDING_NOT_FIXED_CONFIRMED");
  const afterNegativeInputs = await inputCounts();
  if (
    afterNegativeInputs.accounts !== 2 ||
    afterNegativeInputs.policies < 1 ||
    negativeEvidence.executed !== true
  )
    throw new Error("OPTIONAL_INPUTS_NOT_RETAINED_AFTER_NEGATIVE");
  record("negative-checked-ac002-no-finding", Date.now(), "pass", {
    scanId: fixedScanId,
    checkedRulesIncludes: "KT-AC-002",
    findingPresent: false,
    initialFindingStatus: "fixed",
    accountCount: afterNegativeInputs.accounts,
    policyCount: afterNegativeInputs.policies,
  });
  await progress("negative-recheck", "completed", {
    scanId: fixedScanId,
    fixedConfirmed: true,
    inputsRetained: true,
  });

  await setDemoIssue("idor", true);
  await progress("reopened-recheck", "started", {
    issue: "idor=true",
    action: "exact targeted recheck",
  });
  const reopenedResponse = await api(
    `/findings/${state.initialFindingId}/recheck`,
    { method: "POST" },
    state.owner
  );
  const reopenedScanId = await scanIdFromQueued(reopenedResponse);
  state.reopenedScanId = reopenedScanId;
  await queueIdentity(state.fixture.workspaceId, reopenedScanId, {
    findingId: state.initialFindingId,
    ruleId: "KT-AC-002",
  });
  const reopened = await waitScan(state.owner, reopenedScanId);
  await assertCompletedScan(reopenedScanId, reopened, "reopened");
  const reopenedFinding = findingForRule(reopened, "KT-AC-002");
  assertTwoAccountEvidence(reopenedFinding);
  state.reopenedFindingId = safeId(reopenedFinding?.id);
  if (
    !state.reopenedFindingId ||
    String(reopenedFinding?.status) !== "reopened" ||
    String(reopenedFinding?.fingerprint) !==
      String(positiveFinding?.fingerprint)
  )
    throw new Error("REOPENED_FINGERPRINT_OR_STATUS_INVALID");
  const afterReopenInputs = await inputCounts();
  if (afterReopenInputs.accounts !== 2 || afterReopenInputs.policies < 1)
    throw new Error("OPTIONAL_INPUTS_NOT_RETAINED_AFTER_REOPEN");
  record("reopened-same-fingerprint-account-proof", Date.now(), "pass", {
    scanId: reopenedScanId,
    findingId: state.reopenedFindingId,
    status: "reopened",
    sameFingerprint: true,
    matchedRecordCount: 1,
    matchedRecordHashCount: 1,
    accountCount: afterReopenInputs.accounts,
    policyCount: afterReopenInputs.policies,
  });
  await progress("reopened-recheck", "completed", {
    scanId: reopenedScanId,
    findingId: state.reopenedFindingId,
    sameFingerprint: true,
  });

  await progress("manual-monitor", "started", {
    profile: "full",
    keepTestAccounts: true,
  });
  await runFixtureMonitor();
  await progress("manual-monitor", "completed", {
    scanId: state.monitorScanId,
    nativeCadenceProof: false,
  });
  await deleteFixtureInputs();
  const missingBeforeScans = numberValue(
    (
      await query(
        sql`SELECT COUNT(*) AS count FROM kote_scans WHERE workspace_id=${state.fixture.workspaceId}`
      )
    )[0]?.count
  );
  const missingBeforeJobs = numberValue(
    (
      await query(
        sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE workspace_id=${state.fixture.workspaceId}`
      )
    )[0]?.count
  );
  if (!state.monitorId) throw new Error("FIXTURE_MONITOR_MISSING");
  const missingMonitor = await api(
    `/monitors/${state.monitorId}/run`,
    { method: "POST" },
    state.owner
  );
  if (
    missingMonitor.status !== 409 ||
    errorCode(missingMonitor) !== "NEEDS_INPUT"
  )
    throw new Error("MONITOR_MISSING_INPUT_NOT_409");
  await assertNoNewFixtureScan(missingBeforeScans, missingBeforeJobs);
  record("manual-monitor-missing-input-409-no-queue", Date.now(), "pass", {
    status: 409,
    code: "NEEDS_INPUT",
    queued: false,
  });
  await page.goto(`${BASE_URL}/app/findings/${state.reopenedFindingId}`, {
    waitUntil: "domcontentloaded",
    timeout: REQUEST_TIMEOUT_MS,
  });
  await captureFinding(
    page,
    state.reopenedFindingId,
    "finding-reopened-390x844.png"
  );
  await expireFixtureStepUp();
  const missingResponsePromise = page.waitForResponse(
    response =>
      response
        .url()
        .includes(`/api/v1/findings/${state.reopenedFindingId}/status`) &&
      response.request().method() === "POST" &&
      response.status() === 409,
    { timeout: REQUEST_TIMEOUT_MS }
  );
  await page.getByRole("button", { name: "Mark fixed", exact: true }).click();
  await page
    .getByRole("heading", { name: "Confirm your password" })
    .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
  await page.locator("#kote-step-up-password").fill(state.fixture.password);
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  const missingResponse = await missingResponsePromise;
  const missingResponseBody = (await missingResponse.json()) as Row;
  if ((missingResponseBody.error as Row | undefined)?.code !== "NEEDS_INPUT")
    throw new Error("FINDING_MISSING_INPUT_NOT_409_NEEDS_INPUT");
  await page
    .getByRole("alert")
    .filter({ hasText: /current test accounts|Add two/i })
    .waitFor({ state: "visible", timeout: REQUEST_TIMEOUT_MS });
  const setupLink = page.getByRole("link", {
    name: /Open this app's scan-input setup/i,
  });
  if (
    (await setupLink.getAttribute("href")) !==
    `/app/apps/${state.fixture.appIds.chai}/scan`
  )
    throw new Error("NEEDS_INPUT_LINK_NOT_FIXTURE_APP");
  await page.screenshot({
    path: path.join(REPORT_DIR, "needs-input-390x844.png"),
    fullPage: true,
  });
  await setupLink.click();
  await page.waitForURL(
    new RegExp(`/app/apps/${state.fixture.appIds.chai}/scan$`),
    { timeout: REQUEST_TIMEOUT_MS }
  );
  await assertNoNewFixtureScan(missingBeforeScans, missingBeforeJobs);
  const missingFinding = await api(
    `/findings/${state.reopenedFindingId}`,
    {},
    state.owner
  );
  if (
    missingFinding.status !== 200 ||
    String(((missingFinding.data as Row).finding as Row).status) !== "reopened"
  )
    throw new Error("NEEDS_INPUT_CHANGED_FINDING");
  record("missing-input-409-no-queue-no-fixed", Date.now(), "pass", {
    status: 409,
    code: "NEEDS_INPUT",
    queued: false,
    fixed: false,
    setupNavigation: `/app/apps/${state.fixture.appIds.chai}/scan`,
  });
  await progress("missing-input", "completed", {
    code: "NEEDS_INPUT",
    queueCreated: false,
    findingStatus: "reopened",
  });
  await context.close();

  const afterRunInputs = await inputCounts();
  if (afterRunInputs.accounts !== 0 || afterRunInputs.policies !== 0)
    throw new Error("FIXTURE_INPUT_DELETE_SCOPE_FAILED");
  await cancelActiveFixtureJobs();
  await restoreOriginalIssue();
  await progress("cleanup", "started", { cancelActiveFixtureJobs: true });
  await cleanupClickFixtures(state.fixture);
  state.fixture = null;
  state.fixtureCleaned = true;
  if (state.baseline) {
    const after = await snapshotSafeDatabase();
    state.protectedSnapshotRestored = snapshotsEqual(state.baseline, after);
    if (!state.protectedSnapshotRestored)
      throw new Error("UNRELATED_DATA_CHANGED_OR_SCAN_HISTORY_NOT_RESTORED");
    record(
      "unrelated-users-workspaces-rules-and-history-unchanged",
      Date.now(),
      "pass",
      {
        baselineFingerprints: Object.keys(state.baseline).length,
        fixtureHistoryDeleted: true,
      }
    );
  }
  await progress("cleanup", "completed", {
    fixtureDeleted: true,
    unrelatedDataUnchanged: true,
  });
}

export function canDeleteRuntimeFixture(
  originalIdor: boolean | null,
  globalIssueRestored: boolean,
  cancellationConfirmed: boolean
): boolean {
  return (
    cancellationConfirmed && (originalIdor === null || globalIssueRestored)
  );
}

async function finallyRestoreAndCleanup(): Promise<void> {
  // Restore the global demo switch before deleting its fixture admin session.
  try {
    await restoreOriginalIssue();
  } catch (error) {
    state.cleanupErrors.push(`RESTORE_IDOR:${sanitizedText(error)}`);
  }
  if (state.fixture) {
    let cancellationConfirmed = false;
    try {
      await cancelActiveFixtureJobs();
      cancellationConfirmed = true;
    } catch (error) {
      state.cleanupErrors.push(`CLEANUP_CANCEL:${sanitizedText(error)}`);
    }
    if (
      canDeleteRuntimeFixture(
        state.originalIdor,
        state.globalIssueRestored,
        cancellationConfirmed
      )
    ) {
      try {
        await cleanupClickFixtures(state.fixture);
        state.fixtureCleaned = true;
        state.fixture = null;
      } catch (error) {
        state.cleanupErrors.push(`CLEANUP_FIXTURE:${sanitizedText(error)}`);
      }
    } else {
      state.cleanupErrors.push(
        "FIXTURE_RETAINED_FOR_RECOVERY:RESTORATION_OR_CANCELLATION_UNCONFIRMED"
      );
    }
  }
  if (state.baseline) {
    try {
      state.protectedSnapshotRestored = snapshotsEqual(
        state.baseline,
        await snapshotSafeDatabase()
      );
      if (!state.protectedSnapshotRestored)
        state.cleanupErrors.push("PROTECTED_SNAPSHOT_MISMATCH");
    } catch (error) {
      state.cleanupErrors.push(`SNAPSHOT:${sanitizedText(error)}`);
    }
  }
  if (state.browser) {
    try {
      await state.browser.close();
    } catch {
      /* best effort */
    }
    state.browser = null;
  }
}

async function run(): Promise<void> {
  const priorResultExists = await access(path.join(REPORT_DIR, "results.json"))
    .then(() => true)
    .catch(() => false);
  if (priorResultExists) throw new Error("AUDIT_OUTPUT_ALREADY_EXISTS");
  let finalStatus = "passed";
  let fatal: unknown;
  try {
    await main();
  } catch (error) {
    finalStatus = "failed";
    fatal = error;
    record("runtime-audit-fatal", Date.now(), "fail", {
      error: sanitizedText(error),
    });
  } finally {
    await finallyRestoreAndCleanup();
    if (state.cleanupErrors.length) {
      finalStatus = "failed";
      record("cleanup-confirmation", Date.now(), "fail", {
        errors: state.cleanupErrors,
      });
      fatal ??= new Error("CLEANUP_NOT_FULLY_CONFIRMED");
    }
    try {
      await progress("finalize", finalStatus, {
        fixtureCleaned: state.fixtureCleaned,
        globalIssueRestored: state.globalIssueRestored,
        protectedSnapshotRestored: state.protectedSnapshotRestored,
      });
    } catch {
      /* output best effort */
    }
    try {
      await writeReport(finalStatus, fatal);
    } finally {
      // This is the standalone audit process's pool, not the managed web server.
      // Finite audits must not remain alive on mysql2's idle-connection timer.
      const database = await getDb();
      await database?.$client.end();
    }
  }
  if (finalStatus !== "passed") process.exitCode = 1;
}

if (process.argv[1]?.endsWith("two-account-recheck-audit.ts")) void run();
