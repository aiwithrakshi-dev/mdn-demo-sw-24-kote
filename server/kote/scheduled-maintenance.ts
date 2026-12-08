/*!
 * Kote scheduled maintenance callback · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 *
 * This module is intentionally separate from the native maintenance scheduler.
 * The parent bootstrap mounts it under /api/scheduled and calls the additive
 * schema helper before the first published callback can arrive.
 */
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { jwtVerify, type JWTPayload } from "jose";
import { getDb } from "../db";
import { query } from "./db";
import { runMaintenance, type MaintenanceEffects } from "./maintenance";

const OAUTH_LOOKUP_PATH =
  "/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt";
const CRON_OPEN_ID_PREFIX = "cron_";
const MAINTENANCE_PURPOSE = "maintenance";
const LOOKUP_TIMEOUT_MS = 5_000;
const WORK_WINDOW_MS = 90_000;
const QUEUE_DRAIN_WINDOW_MS = 20_000;
const LEASE_MS = 110_000;
const QUEUE_POLL_MS = 500;

export type ScheduledTicket = {
  token: string;
  openId: string;
  projectId: string;
  taskUid: string;
  invocationKey: string;
  claims: JWTPayload;
};

export type ScheduledBinding = {
  taskUid: string;
  purpose: string;
  projectId: string;
  enabled: boolean;
};

type Row = Record<string, unknown>;
type SqlExecutor = {
  execute(statement: ReturnType<typeof sql>): Promise<unknown>;
};
type Database = SqlExecutor & {
  transaction<T>(callback: (tx: SqlExecutor) => Promise<T>): Promise<T>;
};

type RuntimeConfig = {
  projectId: string;
  jwtSecret: string;
  oauthUrl: string;
};

type OAuthUserInfo = {
  openId: string;
  projectId: string;
  taskUid: string;
};

type RunRow = {
  id: number;
  task_uid: string;
  invocation_key: string;
  status: string;
  lease_until: unknown;
  last_result: unknown;
};

type ClaimedRun = {
  runId: number;
  taskUid: string;
  invocationKey: string;
  leaseOwner: string;
  status: "claimed" | "in_progress" | "terminal";
  previousStatus?: string;
  lastResult?: Record<string, unknown>;
};

type WorkResult = {
  status: "completed" | "timed_out" | "failed";
  phase: string;
  queueRemaining?: number;
  effects?: MaintenanceEffects;
  errorCode?: string;
};

export type ScheduledMaintenanceDependencies = {
  runMaintenance?: (reason: string) => Promise<MaintenanceEffects>;
  countQueue?: () => Promise<number>;
  sleep?: (milliseconds: number) => Promise<void>;
  now?: () => number;
  lookup?: (
    ticket: Omit<ScheduledTicket, "taskUid">,
    config: RuntimeConfig
  ) => Promise<OAuthUserInfo>;
};

export class ScheduledMaintenanceError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, httpStatus: number, message = code) {
    super(message);
    this.name = "ScheduledMaintenanceError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function rows<T extends Row>(result: unknown): T[] {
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

function affectedRows(result: unknown): number | null {
  const header = Array.isArray(result) ? result[0] : result;
  if (!header || typeof header !== "object") return null;
  const value = (header as { affectedRows?: unknown }).affectedRows;
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function objectValue(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeCode(error: unknown): string {
  if (error instanceof ScheduledMaintenanceError) return error.code;
  const candidate = error as { code?: unknown; name?: unknown } | null;
  const code = typeof candidate?.code === "string" ? candidate.code : "";
  if (/^[A-Z][A-Z0-9_]{2,80}$/.test(code)) return code;
  if (candidate?.name === "AbortError") return "LOOKUP_TIMEOUT";
  return "MAINTENANCE_FAILED";
}

function runtimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  return {
    projectId: env.MANUS_PROJECT_ID ?? "",
    jwtSecret: env.MANUS_JWT_SECRET ?? "",
    oauthUrl: env.MANUS_OAUTH_API_URL ?? "",
  };
}

function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    if (key !== name) continue;
    const value = part.slice(separator + 1).trim();
    if (!value) return null;
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

/**
 * Verify only the platform scheduler cookie. Application session cookies and
 * Authorization headers are deliberately not accepted by this callback.
 */
export async function verifyScheduledTicket(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
  now = () => Math.floor(Date.now() / 1000)
): Promise<Omit<ScheduledTicket, "taskUid"> & { claims: JWTPayload }> {
  const config = runtimeConfig(env);
  if (!config.projectId || !config.jwtSecret)
    throw new ScheduledMaintenanceError("SCHEDULE_AUTH_UNAVAILABLE", 503);
  if (!token)
    throw new ScheduledMaintenanceError("SCHEDULE_AUTH_REQUIRED", 401);

  let payload: JWTPayload;
  try {
    const result = await jwtVerify(
      token,
      new TextEncoder().encode(config.jwtSecret),
      { algorithms: ["HS256"] }
    );
    payload = result.payload;
  } catch {
    // Do not expose jose's token, algorithm, or signature details to callers.
    throw new ScheduledMaintenanceError("SCHEDULE_AUTH_INVALID", 401);
  }

  const exp = payload.exp;
  const openId = payload.openId;
  const appId = payload.appId;
  if (
    typeof exp !== "number" ||
    !Number.isFinite(exp) ||
    exp <= now() ||
    typeof openId !== "string" ||
    !openId.startsWith(CRON_OPEN_ID_PREFIX) ||
    typeof appId !== "string" ||
    appId !== config.projectId
  )
    throw new ScheduledMaintenanceError("SCHEDULE_AUTH_INVALID", 401);

  return {
    token,
    openId,
    projectId: config.projectId,
    invocationKey: createHash("sha256").update(token).digest("hex"),
    claims: payload,
  };
}

function oauthLookupUrl(base: string): string {
  if (!base)
    throw new ScheduledMaintenanceError("SCHEDULE_LOOKUP_UNAVAILABLE", 503);
  return `${base.replace(/\/+$/, "")}${OAUTH_LOOKUP_PATH}`;
}

/** Resolve the scheduler identity using the platform's required JSON contract. */
export async function lookupScheduledTask(
  ticket: Omit<ScheduledTicket, "taskUid">,
  config: RuntimeConfig = runtimeConfig()
): Promise<OAuthUserInfo> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const response = await fetch(oauthLookupUrl(config.oauthUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jwt_token: ticket.token,
        project_id: config.projectId,
      }),
      signal: controller.signal,
    });
    if (!response.ok)
      throw new ScheduledMaintenanceError("SCHEDULE_LOOKUP_FAILED", 502);

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ScheduledMaintenanceError("SCHEDULE_LOOKUP_INVALID", 502);
    }
    const value = objectValue(body);
    if (value.error)
      throw new ScheduledMaintenanceError("SCHEDULE_LOOKUP_FAILED", 502);

    const openId = value.openId;
    const projectId = value.projectId;
    const taskUid = value.taskUid;
    if (
      typeof openId !== "string" ||
      openId !== ticket.openId ||
      typeof projectId !== "string" ||
      projectId !== config.projectId ||
      typeof taskUid !== "string" ||
      taskUid.trim().length === 0 ||
      taskUid.length > 255
    )
      throw new ScheduledMaintenanceError("SCHEDULE_LOOKUP_MISMATCH", 401);

    return { openId, projectId, taskUid: taskUid.trim() };
  } catch (error) {
    if (error instanceof ScheduledMaintenanceError) throw error;
    if ((error as { name?: unknown } | null)?.name === "AbortError")
      throw new ScheduledMaintenanceError("LOOKUP_TIMEOUT", 504);
    throw new ScheduledMaintenanceError("SCHEDULE_LOOKUP_FAILED", 502);
  } finally {
    clearTimeout(timer);
  }
}

/** Additive schema required by the first published callback version. */
export async function ensureScheduledMaintenanceSchema(): Promise<void> {
  const db = (await getDb()) as Database | null;
  if (!db) return;
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS kote_system_business_bindings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        task_uid VARCHAR(255) NOT NULL,
        purpose VARCHAR(80) NOT NULL,
        project_id VARCHAR(255) NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY kote_system_business_binding_uq (task_uid,purpose,project_id),
        KEY kote_system_business_binding_task_idx (task_uid,enabled)
      )
    `)
  );
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS kote_scheduled_maintenance_runs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        task_uid VARCHAR(255) NOT NULL,
        invocation_key CHAR(64) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'accepted',
        lease_owner VARCHAR(128) NULL,
        lease_until TIMESTAMP NULL,
        started_at TIMESTAMP NULL,
        finished_at TIMESTAMP NULL,
        last_result JSON NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY kote_scheduled_maintenance_run_uq (task_uid,invocation_key),
        KEY kote_scheduled_maintenance_lease_idx (status,lease_until)
      )
    `)
  );
}

export async function findScheduledMaintenanceBinding(
  taskUid: string,
  projectId: string
): Promise<ScheduledBinding | null> {
  const bindingRows = await query(
    sql`SELECT task_uid,purpose,project_id,enabled FROM kote_system_business_bindings WHERE task_uid=${taskUid} AND purpose=${MAINTENANCE_PURPOSE} AND project_id=${projectId} AND enabled=true LIMIT 1`
  );
  const row = bindingRows[0];
  if (!row) return null;
  return {
    taskUid: String(row.task_uid),
    purpose: String(row.purpose),
    projectId: String(row.project_id),
    enabled: Boolean(row.enabled),
  };
}

function leaseIsLive(value: unknown, now: number): boolean {
  const timestamp =
    value instanceof Date ? value.getTime() : Date.parse(String(value ?? ""));
  return Number.isFinite(timestamp) && timestamp > now;
}

function parseLastResult(value: unknown): Record<string, unknown> | undefined {
  const parsed = objectValue(value);
  return Object.keys(parsed).length ? parsed : undefined;
}

async function claimRun(
  taskUid: string,
  invocationKey: string,
  now = Date.now()
): Promise<ClaimedRun> {
  const db = (await getDb()) as Database | null;
  if (!db) throw new ScheduledMaintenanceError("DATABASE_UNAVAILABLE", 503);
  const leaseOwner = randomUUID();
  return db.transaction(async tx => {
    await tx.execute(
      sql`INSERT INTO kote_scheduled_maintenance_runs (task_uid,invocation_key,status) VALUES (${taskUid},${invocationKey},'accepted') ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`
    );
    const found = rows<RunRow>(
      await tx.execute(
        sql`SELECT id,task_uid,invocation_key,status,lease_until,last_result FROM kote_scheduled_maintenance_runs WHERE task_uid=${taskUid} AND invocation_key=${invocationKey} LIMIT 1 FOR UPDATE`
      )
    )[0];
    if (!found)
      throw new ScheduledMaintenanceError("RUN_STATE_UNAVAILABLE", 503);

    const lastResult = parseLastResult(found.last_result);
    if (["completed", "failed", "timed_out"].includes(String(found.status)))
      return {
        runId: Number(found.id),
        taskUid,
        invocationKey,
        leaseOwner,
        status: "terminal",
        previousStatus: String(found.status),
        lastResult,
      };
    if (
      String(found.status) === "running" &&
      leaseIsLive(found.lease_until, now)
    )
      return {
        runId: Number(found.id),
        taskUid,
        invocationKey,
        leaseOwner,
        status: "in_progress",
        previousStatus: String(found.status),
        lastResult,
      };

    const claimResult = await tx.execute(
      sql`UPDATE kote_scheduled_maintenance_runs SET status='running',lease_owner=${leaseOwner},lease_until=${new Date(now + LEASE_MS)},started_at=COALESCE(started_at,CURRENT_TIMESTAMP),last_result=${JSON.stringify({ phase: "running" })} WHERE id=${Number(found.id)} AND (status='accepted' OR status='running' AND (lease_until IS NULL OR lease_until<=CURRENT_TIMESTAMP))`
    );
    if (affectedRows(claimResult) !== 1)
      throw new ScheduledMaintenanceError("LEASE_CLAIM_FAILED", 409);
    return {
      runId: Number(found.id),
      taskUid,
      invocationKey,
      leaseOwner,
      status: "claimed",
      previousStatus: String(found.status),
      lastResult,
    };
  });
}

async function persistTerminal(
  run: ClaimedRun,
  result: WorkResult
): Promise<void> {
  const db = (await getDb()) as Database | null;
  if (!db) throw new ScheduledMaintenanceError("DATABASE_UNAVAILABLE", 503);
  const terminalResult = await db.execute(
    sql`UPDATE kote_scheduled_maintenance_runs SET status=${result.status},lease_until=NULL,lease_owner=NULL,finished_at=CURRENT_TIMESTAMP,last_result=${JSON.stringify(result)} WHERE id=${run.runId} AND lease_owner=${run.leaseOwner} AND status='running' AND lease_until>CURRENT_TIMESTAMP`
  );
  if (affectedRows(terminalResult) !== 1)
    throw new ScheduledMaintenanceError("LEASE_LOST", 409);
}

async function defaultCountQueue(): Promise<number> {
  const queueRows = await query(
    sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE status IN ('queued','running') AND kind IN ('scan','recheck','monitor','verification','maintenance')`
  );
  return Math.max(0, Number(queueRows[0]?.count ?? 0));
}

async function withDeadline<T>(
  operation: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ScheduledMaintenanceError("WORK_WINDOW_EXCEEDED", 504)),
      timeoutMs
    );
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function drainQueue(
  countQueue: () => Promise<number>,
  deadline: number,
  now: () => number,
  sleep: (milliseconds: number) => Promise<void>
): Promise<number> {
  let remaining = await countQueue();
  while (remaining > 0 && now() < deadline) {
    await sleep(Math.min(QUEUE_POLL_MS, Math.max(1, deadline - now())));
    remaining = await countQueue();
  }
  return remaining;
}

async function performWork(
  run: ClaimedRun,
  taskUid: string,
  dependencies: ScheduledMaintenanceDependencies
): Promise<WorkResult> {
  const maintenanceRunner = dependencies.runMaintenance ?? runMaintenance;
  const countQueue = dependencies.countQueue ?? defaultCountQueue;
  const sleep =
    dependencies.sleep ??
    ((milliseconds: number) =>
      new Promise<void>(resolve => setTimeout(resolve, milliseconds)));
  const now = dependencies.now ?? Date.now;
  const started = now();
  const workDeadline = started + WORK_WINDOW_MS;
  let result: WorkResult;
  try {
    const effects = await withDeadline(
      maintenanceRunner(`scheduled:${taskUid.slice(0, 80)}`),
      Math.max(1, workDeadline - now())
    );
    const queueDeadline = Math.min(workDeadline, now() + QUEUE_DRAIN_WINDOW_MS);
    const queueRemaining = await drainQueue(countQueue, queueDeadline, now, sleep);
    if (queueRemaining > 0) {
      result = {
        status: "timed_out",
        phase: "queue_drain_window_exceeded",
        queueRemaining,
        effects,
        errorCode: "QUEUE_DRAIN_WINDOW_EXCEEDED",
      };
    } else {
      result = {
        status: "completed",
        phase: "completed",
        queueRemaining: 0,
        effects,
      };
    }
  } catch (error) {
    const code = safeCode(error);
    result = {
      status: code === "WORK_WINDOW_EXCEEDED" ? "timed_out" : "failed",
      phase:
        code === "WORK_WINDOW_EXCEEDED" ? "work_window_exceeded" : "failed",
      errorCode: code,
    };
  }
  // Keep lease/database fencing failures out of the work-error path. A failed
  // terminal write must not be converted into a fresh failure that can race a
  // newer lease owner.
  await persistTerminal(run, result);
  return result;
}

function acceptedBody(
  run: ClaimedRun,
  binding: ScheduledBinding,
  result?: WorkResult
): Record<string, unknown> {
  const terminal = run.status === "terminal";
  const status =
    result?.status ?? (terminal ? (run.previousStatus ?? "failed") : run.status);
  const lastResult = result ?? run.lastResult;
  return {
    accepted: true,
    completed: status === "completed",
    status,
    taskUid: binding.taskUid,
    runId: run.runId,
    ...(lastResult ? { lastResult } : {}),
  };
}

function responseStatus(status: string): number {
  if (status === "completed") return 200;
  if (status === "timed_out") return 504;
  if (status === "failed") return 500;
  return 202;
}

export async function handleScheduledMaintenance(
  req: Request,
  res: Response,
  dependencies: ScheduledMaintenanceDependencies = {}
): Promise<void> {
  const config = runtimeConfig();
  try {
    const token = cookieValue(req.headers.cookie, "app_session_id");
    const verified = await verifyScheduledTicket(token ?? "");
    const userInfo = dependencies.lookup
      ? await dependencies.lookup(verified, config)
      : await lookupScheduledTask(verified, config);
    const ticket: ScheduledTicket = { ...verified, taskUid: userInfo.taskUid };
    const binding = await findScheduledMaintenanceBinding(
      ticket.taskUid,
      config.projectId
    );
    if (!binding)
      throw new ScheduledMaintenanceError(
        "SCHEDULE_NOT_REGISTERED",
        403,
        "The scheduler task is not registered for maintenance."
      );

    const run = await claimRun(ticket.taskUid, ticket.invocationKey);
    if (run.status === "claimed") {
      // Keep the claiming request open until the fenced terminal result is
      // durable. A response before this await would let autoscaled runtimes
      // reclaim CPU while the side-effecting work is still in flight.
      const result = await performWork(run, ticket.taskUid, dependencies);
      res
        .status(responseStatus(result.status))
        .json(acceptedBody(run, binding, result));
      return;
    }

    const status =
      run.status === "terminal" ? run.previousStatus ?? "failed" : run.status;
    res.status(responseStatus(status)).json(acceptedBody(run, binding));
  } catch (error) {
    const status =
      error instanceof ScheduledMaintenanceError ? error.httpStatus : 500;
    const code = safeCode(error);
    if (!res.headersSent)
      res
        .status(status)
        .json({
          error: { code, message: "Scheduled maintenance was not accepted." },
        });
  }
}

/** Mount on a router that the parent exposes at `/api/scheduled`. */
export function mountScheduledMaintenanceRoutes(
  router: Router,
  dependencies: ScheduledMaintenanceDependencies = {}
): Router {
  router.post(
    "/maintenance",
    (req, res) => void handleScheduledMaintenance(req, res, dependencies)
  );
  return router;
}

/** Convenience mount for callers that do not use a `/api/scheduled` router. */
export function mountScheduledMaintenanceHandler(
  router: Router,
  dependencies: ScheduledMaintenanceDependencies = {}
): Router {
  router.post(
    "/api/scheduled/maintenance",
    (req, res) => void handleScheduledMaintenance(req, res, dependencies)
  );
  return router;
}

export const scheduledMaintenanceContract = {
  path: "/api/scheduled/maintenance",
  purpose: MAINTENANCE_PURPOSE,
  lookupPath: OAUTH_LOOKUP_PATH,
  workWindowMs: WORK_WINDOW_MS,
  queueDrainWindowMs: QUEUE_DRAIN_WINDOW_MS,
};
