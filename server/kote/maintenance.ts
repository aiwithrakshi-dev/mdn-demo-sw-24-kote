/*!
 * Kote maintenance scheduler · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import cron from "node-cron";
import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { authFromRequest } from "./resources";
import { query } from "./db";
import { enqueueScanWithExecutor } from "./queue";
import { sourceScanPolicy, type ScanProfile } from "./core-scan";
import { verifyOwnership } from "./verification";
import { assertSafeOriginForScan } from "../../scanner/safe-scan";
import { sameRequestOrigin } from "./request-security";

const runSchema = z
  .object({ reason: z.string().trim().max(120).optional() })
  .strict();
type Row = Record<string, unknown>;
type TxExecutor = {
  execute(statement: ReturnType<typeof sql>): Promise<unknown>;
};
type RequestWithAuth = Request & {
  maintenanceAuth?: {
    user: { id: number; platformRole: string };
    workspace: { id: number };
  };
};
export type MaintenanceEffects = {
  reason: string;
  monitorCandidates: number;
  queuedScans: number;
  ownershipStopped: number;
  expiredInputs: number;
  expiredShareLinks: number;
  reopenedAcceptedRisk: number;
  simulatedOutboxDelivered: number;
  retentionDeleted: number;
  skippedWebhookDeliveries: number;
};
const num = (v: unknown): number =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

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

function effectiveProfile(
  profile: ScanProfile,
  consents: { supabase?: boolean; twoAccount?: boolean }
): ScanProfile {
  const hasSupabase = consents.supabase === true;
  const hasTwoAccount = consents.twoAccount === true;
  if (profile === "full") {
    if (hasSupabase && hasTwoAccount) return "full";
    if (hasSupabase) return "supabase";
    if (hasTwoAccount) return "two-account";
    return "standard";
  }
  if (profile === "supabase") return hasSupabase ? "supabase" : "standard";
  if (profile === "two-account")
    return hasTwoAccount ? "two-account" : "standard";
  return "standard";
}

function needsTwoAccountInputs(profile: ScanProfile): boolean {
  return profile === "two-account" || profile === "full";
}

async function disableMonitorWithAlert(
  tx: TxExecutor,
  monitor: Row,
  kind: "verification.failed" | "monitor.inputs_unavailable",
  payload: Record<string, unknown>
): Promise<void> {
  const workspaceId = num(monitor.workspace_id);
  const monitorId = num(monitor.id);
  const appId = num(monitor.app_id);
  await tx.execute(
    sql`UPDATE kote_monitors SET enabled=false,next_run_at=NULL WHERE id=${monitorId} AND workspace_id=${workspaceId} AND enabled=true`
  );
  await tx.execute(
    sql`INSERT INTO kote_alerts (workspace_id,app_id,kind,payload) VALUES (${workspaceId},${appId},${kind},${JSON.stringify({ monitorId, ...payload })})`
  );
}

export async function ensureMaintenanceSchema(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(
    sql.raw(
      `CREATE TABLE IF NOT EXISTS kote_maintenance_locks (name VARCHAR(120) PRIMARY KEY, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`
    )
  );
  await db.execute(
    sql`INSERT IGNORE INTO kote_maintenance_locks (name) VALUES ('minute')`
  );
}

async function namedLock<T>(
  work: (tx: TxExecutor) => Promise<T>
): Promise<T | null> {
  const db = await getDb();
  if (!db) return null;
  return db.transaction(async tx => {
    const lockRows = rows<Row>(
      await tx.execute(
        sql`SELECT GET_LOCK('kote:maintenance:minute',0) AS acquired`
      )
    );
    if (!Number(lockRows[0]?.acquired)) return null;
    try {
      const mutexRows = rows<Row>(
        await tx.execute(
          sql`SELECT name FROM kote_maintenance_locks WHERE name='minute' FOR UPDATE`
        )
      );
      if (!mutexRows[0]) return null;
      return await work(tx);
    } finally {
      await tx.execute(sql`SELECT RELEASE_LOCK('kote:maintenance:minute')`);
    }
  });
}

export async function validateWebhookDestination(url: string): Promise<URL> {
  // Validation only. Maintenance never sends a webhook without an owner-supplied signed destination.
  return assertSafeOriginForScan(url, false);
}

export async function runMaintenance(
  reason = "manual"
): Promise<MaintenanceEffects> {
  const empty: MaintenanceEffects = {
    reason,
    monitorCandidates: 0,
    queuedScans: 0,
    ownershipStopped: 0,
    expiredInputs: 0,
    expiredShareLinks: 0,
    reopenedAcceptedRisk: 0,
    simulatedOutboxDelivered: 0,
    retentionDeleted: 0,
    skippedWebhookDeliveries: 0,
  };
  await ensureMaintenanceSchema();

  // Ownership performs network I/O and persists verification state through its own
  // connection. It must not run while the maintenance transaction holds its lock.
  const due = await query(
    sql`SELECT m.*,a.origin,a.scope_path,a.demo_key,a.verified,a.name AS app_name FROM kote_monitors m JOIN kote_apps a ON a.id=m.app_id AND a.workspace_id=m.workspace_id WHERE m.enabled=true AND m.next_run_at<=CURRENT_TIMESTAMP ORDER BY m.id LIMIT 100`
  );
  const ownership = new Map<number, boolean>();
  for (const monitor of due) {
    const monitorId = num(monitor.id);
    const workspaceId = num(monitor.workspace_id);
    const appId = num(monitor.app_id);
    const owns = await verifyOwnership(
      {
        id: appId,
        origin: String(monitor.origin),
        scope_path: String(monitor.scope_path || "/"),
        demo_key: monitor.demo_key ? String(monitor.demo_key) : undefined,
      },
      workspaceId,
      async () => undefined
    ).catch(() => false);
    ownership.set(monitorId, owns);
  }

  const result = await namedLock(async tx => {
    const effects = { ...empty, monitorCandidates: due.length };

    for (const candidate of due) {
      const candidateId = num(candidate.id);
      // Re-read and lock the exact tenant-correct row. A concurrent monitor edit or
      // another maintenance attempt can therefore make this candidate a no-op.
      const monitor = rows<Row>(
        await tx.execute(
          sql`SELECT m.*,a.origin,a.scope_path,a.demo_key,a.verified,a.name AS app_name FROM kote_monitors m JOIN kote_apps a ON a.id=m.app_id AND a.workspace_id=m.workspace_id WHERE m.id=${candidateId} AND m.workspace_id=${num(candidate.workspace_id)} AND m.enabled=true AND m.next_run_at<=CURRENT_TIMESTAMP LIMIT 1 FOR UPDATE`
        )
      )[0];
      if (!monitor) continue;

      if (ownership.get(candidateId) !== true) {
        await disableMonitorWithAlert(tx, monitor, "verification.failed", {
          reason: "OWNERSHIP_FAILED",
        });
        effects.ownershipStopped += 1;
        continue;
      }

      const workspaceId = num(monitor.workspace_id);
      const appId = num(monitor.app_id);
      const source = rows<Row>(
        await tx.execute(
          sql`SELECT s.profile,s.consents FROM kote_scans s JOIN kote_apps a ON a.id=s.app_id AND a.workspace_id=s.workspace_id WHERE s.workspace_id=${workspaceId} AND s.app_id=${appId} AND s.status='completed' ORDER BY s.created_at DESC,s.id DESC LIMIT 1`
        )
      )[0];
      const sourcePolicy = sourceScanPolicy(source ?? {});
      const profile = effectiveProfile(
        sourcePolicy.profile,
        sourcePolicy.consents
      );

      if (needsTwoAccountInputs(profile)) {
        const accountRows = rows<Row>(
          await tx.execute(
            sql`SELECT COUNT(*) AS count FROM kote_test_accounts WHERE workspace_id=${workspaceId} AND app_id=${appId} AND delete_after>CURRENT_TIMESTAMP`
          )
        );
        if (num(accountRows[0]?.count) < 2) {
          await disableMonitorWithAlert(
            tx,
            monitor,
            "monitor.inputs_unavailable",
            {
              reason: "MISSING_TEST_ACCOUNTS",
              profile,
              required: "two-account",
            }
          );
          continue;
        }
      }

      // The scan, its idempotent job, and the cadence fence share this transaction.
      // LAST_INSERT_ID is connection-local; no newest-row query can cross tenants or
      // race with another scan for the same app.
      await tx.execute(
        sql`INSERT INTO kote_scans (workspace_id,app_id,profile,consents,status) VALUES (${workspaceId},${appId},${profile},${JSON.stringify(sourcePolicy.consents)},'queued')`
      );
      const idRows = rows<Row>(
        await tx.execute(sql`SELECT LAST_INSERT_ID() AS id`)
      );
      const scanId = num(idRows[0]?.id);
      if (!scanId) throw new Error("SCAN_CREATE_FAILED");
      await enqueueScanWithExecutor(tx, workspaceId, scanId);
      const interval = String(monitor.cadence) === "weekly" ? "7 DAY" : "1 DAY";
      await tx.execute(
        sql`UPDATE kote_monitors SET next_run_at=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL ${sql.raw(interval)}) WHERE id=${num(monitor.id)} AND workspace_id=${workspaceId} AND enabled=true AND next_run_at<=CURRENT_TIMESTAMP`
      );
      effects.queuedScans += 1;
    }

    const expiredAccounts = rows<Row>(
      await tx.execute(
        sql`SELECT COUNT(*) AS count FROM kote_test_accounts WHERE delete_after<=CURRENT_TIMESTAMP`
      )
    );
    const expiredPolicies = rows<Row>(
      await tx.execute(
        sql`SELECT COUNT(*) AS count FROM kote_policy_exports WHERE delete_after<=CURRENT_TIMESTAMP`
      )
    );
    effects.expiredInputs =
      num(expiredAccounts[0]?.count) + num(expiredPolicies[0]?.count);
    await tx.execute(
      sql`DELETE FROM kote_test_accounts WHERE delete_after<=CURRENT_TIMESTAMP`
    );
    await tx.execute(
      sql`DELETE FROM kote_policy_exports WHERE delete_after<=CURRENT_TIMESTAMP`
    );

    const expiredShares = rows<Row>(
      await tx.execute(
        sql`SELECT COUNT(*) AS count FROM kote_share_links WHERE expires_at<=CURRENT_TIMESTAMP AND revoked_at IS NULL`
      )
    );
    effects.expiredShareLinks = num(expiredShares[0]?.count);
    await tx.execute(
      sql`UPDATE kote_share_links SET revoked_at=CURRENT_TIMESTAMP WHERE expires_at<=CURRENT_TIMESTAMP AND revoked_at IS NULL`
    );

    const reopened = rows<Row>(
      await tx.execute(
        sql`SELECT COUNT(*) AS count FROM kote_findings WHERE status='acceptedRisk' AND accepted_until IS NOT NULL AND accepted_until<=CURRENT_TIMESTAMP`
      )
    );
    effects.reopenedAcceptedRisk = num(reopened[0]?.count);
    await tx.execute(
      sql`UPDATE kote_findings SET status='reopened',status_reason='Accepted-risk period expired',accepted_until=NULL WHERE status='acceptedRisk' AND accepted_until IS NOT NULL AND accepted_until<=CURRENT_TIMESTAMP`
    );

    const outbox = rows<Row>(
      await tx.execute(
        sql`SELECT id FROM kote_outbox WHERE status='queued' ORDER BY id LIMIT 100`
      )
    );
    for (const row of outbox) {
      // Delivery is explicitly simulated; ciphertext is never decrypted or rewritten.
      await tx.execute(
        sql`UPDATE kote_outbox SET status='simulated_sent',sent_at=CURRENT_TIMESTAMP WHERE id=${num(row.id)} AND status='queued'`
      );
      effects.simulatedOutboxDelivered += 1;
    }

    const workspaces = rows<Row>(
      await tx.execute(
        sql`SELECT w.id,COALESCE(s.retention_days,90) AS retention_days FROM kote_workspaces w LEFT JOIN kote_workspace_settings s ON s.workspace_id=w.id`
      )
    );
    for (const workspace of workspaces) {
      const days = Math.max(1, num(workspace.retention_days) || 90);
      const workspaceId = num(workspace.id);
      const oldScans = rows<Row>(
        await tx.execute(
          sql`SELECT id FROM kote_scans WHERE workspace_id=${workspaceId} AND created_at<DATE_SUB(CURRENT_TIMESTAMP,INTERVAL ${days} DAY)`
        )
      );
      if (oldScans.length) {
        await tx.execute(
          sql`DELETE FROM kote_scan_requests WHERE workspace_id=${workspaceId} AND scan_id IN (SELECT id FROM kote_scans WHERE workspace_id=${workspaceId} AND created_at<DATE_SUB(CURRENT_TIMESTAMP,INTERVAL ${days} DAY))`
        );
        await tx.execute(
          sql`DELETE FROM kote_findings WHERE workspace_id=${workspaceId} AND scan_id IN (SELECT id FROM kote_scans WHERE workspace_id=${workspaceId} AND created_at<DATE_SUB(CURRENT_TIMESTAMP,INTERVAL ${days} DAY))`
        );
        await tx.execute(
          sql`DELETE FROM kote_scans WHERE workspace_id=${workspaceId} AND created_at<DATE_SUB(CURRENT_TIMESTAMP,INTERVAL ${days} DAY)`
        );
        effects.retentionDeleted += oldScans.length;
      }
    }
    // Webhooks are intentionally not delivered. A future owner-signed URL must pass validateWebhookDestination first.
    effects.skippedWebhookDeliveries = 0;
    return effects;
  });
  return result ?? empty;
}

const maintenanceAuth = async (
  req: RequestWithAuth,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!sameRequestOrigin(req)) {
    res.status(403).json({
      error: {
        code: "CSRF_REJECTED",
        message: "The request origin could not be verified.",
      },
    });
    return;
  }
  const auth = await authFromRequest(req);
  if (!auth) {
    res.status(401).json({
      error: { code: "AUTH_REQUIRED", message: "Sign in to continue." },
    });
    return;
  }
  req.maintenanceAuth = { user: auth.user, workspace: auth.workspace };
  if (auth.user.platformRole !== "platformAdmin") {
    res.status(403).json({
      error: {
        code: "FORBIDDEN",
        message: "Platform administrator access is required.",
      },
    });
    return;
  }
  next();
};
export function mountMaintenanceRoutes(router: Router): Router {
  router.post(
    "/maintenance/run",
    maintenanceAuth,
    async (req: RequestWithAuth, res: Response) => {
      const parsed = runSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid maintenance request.",
          },
        });
      try {
        res.json({
          effects: await runMaintenance(parsed.data.reason ?? "manual"),
        });
      } catch {
        res.status(503).json({
          error: {
            code: "MAINTENANCE_FAILED",
            message: "Maintenance could not complete.",
          },
        });
      }
    }
  );
  return router;
}

export function startMaintenance(): {
  stop: () => void;
  run: (reason?: string) => Promise<MaintenanceEffects>;
} {
  const task = cron.schedule("* * * * *", () => {
    void runMaintenance("cron").catch(() => undefined);
  });
  void runMaintenance("startup-drain").catch(() => undefined);
  return { stop: () => task.stop(), run: runMaintenance };
}
