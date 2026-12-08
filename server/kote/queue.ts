/*!
 * Kote queue helpers · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { execute, query } from "./db";

export type QueueJobKind =
  | "scan"
  | "recheck"
  | "monitor"
  | "verification"
  | string;

export type ScanJobExtra = {
  ruleId?: string;
  findingId?: number;
};

export type QueueJob = {
  id: number;
  workspaceId: number | null;
  kind: QueueJobKind;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  maxAttempts: number;
  runAfter: Date | string | null;
  lockedBy: string | null;
  leaseUntil: Date | string | null;
  jobKey: string;
};

export type QueueJobContext = {
  /** True when the job was cancelled or its scan was cancelled. Handlers should check between phases. */
  isCancelled: () => Promise<boolean>;
  /** True only while this worker still owns the lease (fencing token). */
  isLeaseOwner: () => Promise<boolean>;
  /** Refresh the lease immediately; heartbeat already does this automatically. */
  heartbeat: () => Promise<boolean>;
};

export type QueueHandler = (
  job: QueueJob,
  context: QueueJobContext
) => Promise<void>;

export type QueueOptions = {
  workerId?: string;
  pollMs?: number;
  leaseMs?: number;
  maxAttempts?: number;
  onFailure?: (event: QueueFailureEvent) => void;
};

export type QueueFailureEvent = {
  phase: "pump" | "heartbeat" | "run";
  code: string;
  workerId: string;
  jobId?: number;
  workspaceId?: number | null;
};

const DEFAULT_LEASE_MS = 60_000;
const DEFAULT_POLL_MS = 500;
const DEFAULT_MAX_ATTEMPTS = 3;
const TRANSIENT_CODES = new Set([
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
  "PROTOCOL_CONNECTION_LOST",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "SCAN_REQUEST_TIMEOUT",
  "TEMPORARY_FAILURE",
]);

function rows<T extends Record<string, unknown>>(result: unknown): T[] {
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

function jsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "string" || !value)
    return (value && typeof value === "object" ? value : {}) as Record<
      string,
      unknown
    >;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function number(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function isDuplicateSchemaError(error: unknown): boolean {
  const duplicateCodes = new Set([
    "ER_DUP_FIELDNAME",
    "ER_DUP_KEYNAME",
    "ER_TABLE_EXISTS_ERROR",
  ]);
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current === "object") {
      const candidate = current as {
        code?: unknown;
        errno?: unknown;
        cause?: unknown;
      };
      if (
        typeof candidate.code === "string" &&
        duplicateCodes.has(candidate.code)
      )
        return true;
      if ([1050, 1060, 1061].includes(Number(candidate.errno))) return true;
      current = candidate.cause;
    } else {
      break;
    }
  }
  return false;
}

function toJob(row: Record<string, unknown>): QueueJob {
  return {
    id: number(row.id),
    workspaceId: row.workspace_id == null ? null : number(row.workspace_id),
    kind: String(row.kind),
    payload: jsonObject(row.payload),
    status: String(row.status),
    attempts: number(row.attempts),
    maxAttempts: number(row.max_attempts, DEFAULT_MAX_ATTEMPTS),
    runAfter: row.run_after as Date | string | null,
    lockedBy: row.locked_by == null ? null : String(row.locked_by),
    leaseUntil: row.lease_until as Date | string | null,
    jobKey: String(row.job_key ?? `job:${row.id}`),
  };
}

type QueueExecutor = {
  execute(statement: ReturnType<typeof sql>): Promise<unknown>;
};

/** Enqueue on a caller-owned transaction using the stable scan job key. */
export async function enqueueScanWithExecutor(
  executor: QueueExecutor,
  workspaceId: number,
  scanId: number,
  extra: ScanJobExtra = {}
): Promise<QueueJob> {
  const jobKey = `scan:${workspaceId}:${scanId}`;
  const payload = JSON.stringify({ scanId, ...extra });
  await executor.execute(sql`INSERT INTO kote_jobs (workspace_id,job_key,kind,payload,status,max_attempts,run_after)
    VALUES (${workspaceId},${jobKey},'scan',${payload},'queued',${DEFAULT_MAX_ATTEMPTS},CURRENT_TIMESTAMP)
    ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`);
  const found = rows<Record<string, unknown>>(
    await executor.execute(
      sql`SELECT * FROM kote_jobs WHERE workspace_id=${workspaceId} AND job_key=${jobKey} LIMIT 1`
    )
  );
  if (!found[0]) throw new Error("QUEUE_ENQUEUE_FAILED");
  return toJob(found[0]);
}

/** Additive queue schema. Safe to call during bootstrap on an existing installation. */
export async function ensureQueueSchema(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(
    sql.raw(`
    CREATE TABLE IF NOT EXISTS kote_jobs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      workspace_id INT NULL,
      job_key VARCHAR(255) NOT NULL,
      kind VARCHAR(40) NOT NULL,
      payload JSON NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'queued',
      attempts INT NOT NULL DEFAULT 0,
      max_attempts INT NOT NULL DEFAULT 3,
      run_after TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      locked_at TIMESTAMP NULL,
      locked_by VARCHAR(128) NULL,
      lease_until TIMESTAMP NULL,
      heartbeat_at TIMESTAMP NULL,
      finished_at TIMESTAMP NULL,
      error TEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY kote_jobs_job_key_uq (job_key),
      KEY kote_jobs_status_idx (status,run_after),
      KEY kote_jobs_lease_idx (status,lease_until),
      KEY kote_jobs_workspace_idx (workspace_id,status,run_after)
    )`)
  );
  await db.execute(
    sql.raw(`
    CREATE TABLE IF NOT EXISTS kote_job_runs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      job_id INT NULL,
      workspace_id INT NULL,
      kind VARCHAR(40) NOT NULL,
      status VARCHAR(20) NOT NULL,
      attempt INT NULL,
      worker_id VARCHAR(128) NULL,
      metadata JSON NULL,
      started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      finished_at TIMESTAMP NULL,
      duration_ms INT NULL,
      error TEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`)
  );
  await db.execute(
    sql.raw(`
    CREATE TABLE IF NOT EXISTS kote_queue_mutex (
      id TINYINT UNSIGNED PRIMARY KEY,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`)
  );
  const alters = [
    "ALTER TABLE kote_jobs ADD COLUMN job_key VARCHAR(255) NULL",
    "ALTER TABLE kote_jobs ADD COLUMN max_attempts INT NOT NULL DEFAULT 3",
    "ALTER TABLE kote_jobs ADD COLUMN locked_by VARCHAR(128) NULL",
    "ALTER TABLE kote_jobs ADD COLUMN lease_until TIMESTAMP NULL",
    "ALTER TABLE kote_jobs ADD COLUMN heartbeat_at TIMESTAMP NULL",
    "ALTER TABLE kote_jobs ADD UNIQUE KEY kote_jobs_job_key_uq (job_key)",
    "ALTER TABLE kote_jobs ADD KEY kote_jobs_lease_idx (status,lease_until)",
    "ALTER TABLE kote_jobs ADD KEY kote_jobs_workspace_idx (workspace_id,status,run_after)",
    "ALTER TABLE kote_job_runs ADD COLUMN attempt INT NULL",
    "ALTER TABLE kote_job_runs ADD COLUMN worker_id VARCHAR(128) NULL",
    "ALTER TABLE kote_job_runs ADD COLUMN metadata JSON NULL",
  ];
  for (const statement of alters) {
    try {
      await db.execute(sql.raw(statement));
    } catch (error) {
      if (!isDuplicateSchemaError(error)) throw error;
    }
  }
  // Rows created by the pre-queue schema need a deterministic key before the unique index is used.
  await db.execute(
    sql`UPDATE kote_jobs SET job_key=CONCAT('legacy:',id) WHERE job_key IS NULL OR job_key=''`
  );
  await db.execute(
    sql`INSERT INTO kote_queue_mutex (id) VALUES (1) ON DUPLICATE KEY UPDATE id=VALUES(id)`
  );
}

/** Enqueue one scan exactly once for a workspace/scan pair. Duplicate calls return the original row. */
export async function enqueueScan(
  workspaceId: number,
  scanId: number,
  extra: ScanJobExtra = {}
): Promise<QueueJob> {
  await ensureQueueSchema();
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return enqueueScanWithExecutor(db, workspaceId, scanId, extra);
}

/** Enqueue an arbitrary idempotent job for monitor/maintenance callers. */
export async function enqueueJob(input: {
  workspaceId?: number | null;
  kind: QueueJobKind;
  jobKey: string;
  payload?: Record<string, unknown>;
  maxAttempts?: number;
  runAfter?: Date;
}): Promise<QueueJob> {
  await ensureQueueSchema();
  const payload = JSON.stringify(input.payload ?? {});
  await execute(sql`INSERT INTO kote_jobs (workspace_id,job_key,kind,payload,status,max_attempts,run_after)
    VALUES (${input.workspaceId ?? null},${input.jobKey},${input.kind},${payload},'queued',${input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS},${input.runAfter ?? new Date()})
    ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`);
  const found = await query(
    sql`SELECT * FROM kote_jobs WHERE job_key=${input.jobKey} LIMIT 1`
  );
  if (!found[0]) throw new Error("QUEUE_ENQUEUE_FAILED");
  return toJob(found[0]);
}

export async function cancelJob(jobId: number): Promise<boolean> {
  const before = await query(
    sql`SELECT id,status FROM kote_jobs WHERE id=${jobId} LIMIT 1`
  );
  if (
    !before[0] ||
    ["completed", "failed", "cancelled"].includes(String(before[0].status))
  )
    return false;
  await execute(
    sql`UPDATE kote_jobs SET status='cancelled',finished_at=CURRENT_TIMESTAMP,locked_by=NULL,lease_until=NULL WHERE id=${jobId} AND status IN ('queued','running')`
  );
  return true;
}

function isTransient(error: unknown): boolean {
  const candidate = error as {
    code?: unknown;
    transient?: unknown;
    message?: unknown;
  } | null;
  if (candidate?.transient === true) return true;
  const code = typeof candidate?.code === "string" ? candidate.code : "";
  const message =
    typeof candidate?.message === "string"
      ? candidate.message
      : String(error ?? "");
  return (
    TRANSIENT_CODES.has(code) ||
    /timeout|temporar|deadlock|connection reset|connection lost|try again|5\d\d/.test(
      `${code} ${message}`.toLowerCase()
    )
  );
}

const STABLE_ERROR_CODES = new Set([
  "JOB_CANCELLED",
  "SCAN_CANCELLED",
  "LEASE_FENCED",
  "OWNERSHIP_NOT_VERIFIED",
  "MISSING_TEST_INPUT",
  "QUEUE_MUTEX_UNAVAILABLE",
  "QUEUE_TRANSIENT_FAILURE",
  "QUEUE_DATABASE_ERROR",
  "QUEUE_JOB_FAILED",
]);

function safeError(error: unknown): string {
  const candidate = error as { code?: unknown; message?: unknown } | null;
  const code = typeof candidate?.code === "string" ? candidate.code : "";
  const message =
    typeof candidate?.message === "string" ? candidate.message : "";
  const known = [code, message].find(value => STABLE_ERROR_CODES.has(value));
  if (known) return known;
  if (/^MISSING_TEST_INPUT(?:\b|:)/.test(message)) return "MISSING_TEST_INPUT";
  if (message === "JOB_CANCELLED") return "JOB_CANCELLED";
  if (message === "SCAN_CANCELLED") return "SCAN_CANCELLED";
  if (message === "LEASE_FENCED") return "LEASE_FENCED";
  if (isTransient(error)) return "QUEUE_TRANSIENT_FAILURE";
  if (
    code.startsWith("ER_") ||
    code.startsWith("PROTOCOL_") ||
    code.startsWith("ECONN")
  )
    return "QUEUE_DATABASE_ERROR";
  return "QUEUE_JOB_FAILED";
}

function backoffMs(attempt: number): number {
  return Math.min(5 * 60_000, 1_000 * 2 ** Math.max(0, attempt - 1));
}

async function recoverStaleLeasesWith(executor: {
  execute(statement: ReturnType<typeof sql>): Promise<unknown>;
}): Promise<void> {
  await executor.execute(sql`UPDATE kote_jobs SET status='queued',locked_by=NULL,locked_at=NULL,lease_until=NULL,heartbeat_at=NULL,run_after=CURRENT_TIMESTAMP,error='LEASE_EXPIRED'
    WHERE status='running' AND lease_until IS NOT NULL AND lease_until<CURRENT_TIMESTAMP`);
}

async function recoverStaleLeases(): Promise<void> {
  await recoverStaleLeasesWith({ execute });
}

async function lockQueueMutex(executor: {
  execute(statement: ReturnType<typeof sql>): Promise<unknown>;
}): Promise<void> {
  await executor.execute(
    sql`INSERT INTO kote_queue_mutex (id) VALUES (1) ON DUPLICATE KEY UPDATE id=VALUES(id)`
  );
  const mutexRows = rows<Record<string, unknown>>(
    await executor.execute(
      sql`SELECT id FROM kote_queue_mutex WHERE id=1 LIMIT 1 FOR UPDATE`
    )
  );
  if (!mutexRows[0]) throw new Error("QUEUE_MUTEX_UNAVAILABLE");
}

async function claimNext(
  workerId: string,
  leaseMs: number,
  activeWorkspaces: Set<number>
): Promise<QueueJob | null> {
  const db = await getDb();
  if (!db) return null;
  return db.transaction(async tx => {
    const lockRows = rows<Record<string, unknown>>(
      await tx.execute(sql`SELECT GET_LOCK('kote:queue:claim',0) AS acquired`)
    );
    if (!number(lockRows[0]?.acquired)) return null;
    try {
      // GET_LOCK is retained for ordering with lifecycle operations. The row lock is
      // the commit-scoped fence; releasing GET_LOCK below cannot create a claim gap.
      await lockQueueMutex(tx);
      await recoverStaleLeasesWith(tx);
      const runningRows = rows<Record<string, unknown>>(
        await tx.execute(sql`SELECT COUNT(*) AS count FROM kote_jobs
        WHERE status='running' AND (lease_until IS NULL OR lease_until>CURRENT_TIMESTAMP)`)
      );
      if (number(runningRows[0]?.count) >= 2) return null;
      const candidates = rows<Record<string, unknown>>(
        await tx.execute(sql`SELECT j.* FROM kote_jobs j
        WHERE j.status='queued' AND j.run_after<=CURRENT_TIMESTAMP
          AND (j.workspace_id IS NULL OR NOT EXISTS (SELECT 1 FROM kote_jobs running WHERE running.workspace_id=j.workspace_id AND running.status='running' AND (running.lease_until IS NULL OR running.lease_until>CURRENT_TIMESTAMP)))
        ORDER BY j.id LIMIT 20 FOR UPDATE SKIP LOCKED`)
      );
      const candidate = candidates.find(
        row =>
          row.workspace_id == null ||
          !activeWorkspaces.has(number(row.workspace_id))
      );
      if (!candidate) return null;
      const id = number(candidate.id);
      const workspaceId =
        candidate.workspace_id == null ? null : number(candidate.workspace_id);
      const leaseUntil = new Date(Date.now() + leaseMs);
      await tx.execute(sql`UPDATE kote_jobs SET status='running',attempts=attempts+1,locked_at=CURRENT_TIMESTAMP,locked_by=${workerId},lease_until=${leaseUntil},heartbeat_at=CURRENT_TIMESTAMP
        WHERE id=${id} AND status='queued'`);
      const locked = rows<Record<string, unknown>>(
        await tx.execute(
          sql`SELECT * FROM kote_jobs WHERE id=${id} AND locked_by=${workerId} AND status='running' LIMIT 1`
        )
      );
      if (!locked[0]) return null;
      if (workspaceId != null) activeWorkspaces.add(workspaceId);
      return toJob(locked[0]);
    } finally {
      await tx.execute(sql`SELECT RELEASE_LOCK('kote:queue:claim')`);
    }
  });
}

/** Start a durable queue pump. Only two handlers run globally and one runs per workspace. */
export function startQueue(
  handler: QueueHandler,
  options: QueueOptions = {}
): { stop: () => void; workerId: string } {
  const workerId = options.workerId ?? `kote-${process.pid}-${randomUUID()}`;
  const leaseMs = Math.max(10_000, options.leaseMs ?? DEFAULT_LEASE_MS);
  const pollMs = Math.max(100, options.pollMs ?? DEFAULT_POLL_MS);
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const activeWorkspaces = new Set<number>();
  let active = 0;
  let stopped = false;
  let pumping = false;
  let timer: NodeJS.Timeout | undefined;

  const reportFailure = (
    phase: QueueFailureEvent["phase"],
    error: unknown,
    job?: QueueJob
  ): void => {
    const event: QueueFailureEvent = {
      phase,
      code: safeError(error),
      workerId,
      ...(job ? { jobId: job.id, workspaceId: job.workspaceId } : {}),
    };
    try {
      options.onFailure?.(event);
    } catch {
      // Observability must never affect queue execution.
    }
  };

  const pump = async (): Promise<void> => {
    if (stopped || pumping || active >= 2) return;
    pumping = true;
    try {
      while (!stopped && active < 2) {
        const job = await claimNext(workerId, leaseMs, activeWorkspaces);
        if (!job) break;
        active += 1;
        void runOne(job)
          .catch(error => {
            reportFailure("run", error, job);
          })
          .finally(() => {
            active -= 1;
            if (job.workspaceId != null)
              activeWorkspaces.delete(job.workspaceId);
            void pump().catch(error => {
              reportFailure("pump", error);
            });
          })
          .catch(error => {
            reportFailure("run", error, job);
          });
      }
    } catch (error) {
      // A temporary database outage is retried by the next pump tick; it must not kill the server.
      reportFailure("pump", error);
    } finally {
      pumping = false;
    }
  };

  const runOne = async (job: QueueJob): Promise<void> => {
    const startedAt = Date.now();
    const intervalMs = Math.max(5_000, Math.floor(leaseMs / 3));
    let heartbeatTimer: NodeJS.Timeout | undefined;
    const heartbeat = async (): Promise<boolean> => {
      await execute(
        sql`UPDATE kote_jobs SET lease_until=${new Date(Date.now() + leaseMs)},heartbeat_at=CURRENT_TIMESTAMP WHERE id=${job.id} AND status='running' AND locked_by=${workerId}`
      );
      const owner = await query(
        sql`SELECT id FROM kote_jobs WHERE id=${job.id} AND status='running' AND locked_by=${workerId} AND lease_until>CURRENT_TIMESTAMP LIMIT 1`
      );
      return owner.length > 0;
    };
    const isLeaseOwner = async (): Promise<boolean> => {
      const owner = await query(
        sql`SELECT id FROM kote_jobs WHERE id=${job.id} AND status='running' AND locked_by=${workerId} AND lease_until>CURRENT_TIMESTAMP LIMIT 1`
      );
      return owner.length > 0;
    };
    const isCancelled = async (): Promise<boolean> => {
      const jobRows = await query(
        sql`SELECT status FROM kote_jobs WHERE id=${job.id} LIMIT 1`
      );
      if (!jobRows[0] || String(jobRows[0].status) === "cancelled") return true;
      const scanId = job.payload.scanId;
      if (job.kind === "scan" && scanId != null) {
        const scanRows = await query(
          sql`SELECT status FROM kote_scans WHERE id=${number(scanId)} AND workspace_id=${job.workspaceId} LIMIT 1`
        );
        return !scanRows[0] || String(scanRows[0].status) === "cancelled";
      }
      return false;
    };
    const context: QueueJobContext = { isCancelled, isLeaseOwner, heartbeat };
    try {
      heartbeatTimer = setInterval(() => {
        void heartbeat().catch(error => {
          reportFailure("heartbeat", error, job);
        });
      }, intervalMs);
      await execute(
        sql`INSERT INTO kote_job_runs (job_id,workspace_id,kind,status,attempt,worker_id,metadata) VALUES (${job.id},${job.workspaceId},${job.kind},'running',${job.attempts},${workerId},${JSON.stringify({ jobKey: job.jobKey, payloadKeys: Object.keys(job.payload) })})`
      );
      const runRows = await query(
        sql`SELECT id FROM kote_job_runs WHERE job_id=${job.id} AND worker_id=${workerId} ORDER BY id DESC LIMIT 1`
      );
      const runId = number(runRows[0]?.id);
      if (await isCancelled())
        throw Object.assign(new Error("JOB_CANCELLED"), { transient: false });
      await handler(job, context);
      if (!(await isLeaseOwner())) throw new Error("LEASE_FENCED");
      await execute(
        sql`UPDATE kote_jobs SET status='completed',finished_at=CURRENT_TIMESTAMP,locked_by=NULL,lease_until=NULL,heartbeat_at=NULL WHERE id=${job.id} AND status='running' AND locked_by=${workerId}`
      );
      await execute(
        sql`UPDATE kote_job_runs SET status='completed',finished_at=CURRENT_TIMESTAMP,duration_ms=${Date.now() - startedAt} WHERE id=${runId} AND job_id=${job.id}`
      );
    } catch (error) {
      const message = safeError(error);
      const cancelled =
        ["JOB_CANCELLED", "SCAN_CANCELLED"].includes(message) ||
        (await isCancelled().catch(() => false));
      const transient =
        !cancelled &&
        isTransient(error) &&
        job.attempts < Math.min(maxAttempts, job.maxAttempts);
      try {
        if (cancelled) {
          await execute(
            sql`UPDATE kote_jobs SET status='cancelled',finished_at=CURRENT_TIMESTAMP,locked_by=NULL,lease_until=NULL,heartbeat_at=NULL,error=${message} WHERE id=${job.id} AND locked_by=${workerId}`
          );
        } else if (transient) {
          await execute(
            sql`UPDATE kote_jobs SET status='queued',run_after=${new Date(Date.now() + backoffMs(job.attempts))},locked_by=NULL,lease_until=NULL,heartbeat_at=NULL,error=${message} WHERE id=${job.id} AND status='running' AND locked_by=${workerId}`
          );
        } else {
          await execute(
            sql`UPDATE kote_jobs SET status='failed',finished_at=CURRENT_TIMESTAMP,locked_by=NULL,lease_until=NULL,heartbeat_at=NULL,error=${message} WHERE id=${job.id} AND status='running' AND locked_by=${workerId}`
          );
        }
      } catch (updateError) {
        reportFailure("run", updateError, job);
      }
      try {
        const runRows = await query(
          sql`SELECT id FROM kote_job_runs WHERE job_id=${job.id} AND worker_id=${workerId} ORDER BY id DESC LIMIT 1`
        );
        const runId = number(runRows[0]?.id);
        if (runId) {
          await execute(
            sql`UPDATE kote_job_runs SET status=${cancelled ? "cancelled" : transient ? "retrying" : "failed"},finished_at=CURRENT_TIMESTAMP,duration_ms=${Date.now() - startedAt},error=${message} WHERE id=${runId} AND job_id=${job.id}`
          );
        }
      } catch (runError) {
        reportFailure("run", runError, job);
      }
    } finally {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
    }
  };

  timer = setInterval(() => {
    void pump().catch(error => {
      reportFailure("pump", error);
    });
  }, pollMs);
  void pump().catch(error => {
    reportFailure("pump", error);
  });
  return {
    workerId,
    stop: () => {
      stopped = true;
      if (timer) clearInterval(timer);
    },
  };
}

/** Explicit stale-lease recovery hook for cron/bootstrap health checks. */
export async function recoverQueueLeases(): Promise<void> {
  await ensureQueueSchema();
  await recoverStaleLeases();
}
