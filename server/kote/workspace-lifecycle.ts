/*!
 * Kote workspace lifecycle · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { hashToken } from "./db";
import {
  seedDemoHistoryInTransaction,
  type SeedHistoryExecutor,
} from "./seed-history";

export type WorkspaceLifecycleExecutor = SeedHistoryExecutor;

type Row = Record<string, unknown>;

type DemoApp = {
  id: number;
  workspaceId: number;
  clientId: number | null;
  name: string;
  origin: string;
  scopePath: string;
  platform: string;
  confidence: number;
  riskLevel: string;
  demoKey: string | null;
};

const DEMO_WORKSPACES = new Map([
  [1, { name: "Pixelkatte Studio", plan: "demo" }],
  [2, { name: "Solo Maker", plan: "demo" }],
]);

const DEMO_CLIENTS = [
  {
    id: 1,
    workspaceId: 1,
    name: "Chai Corner",
    contact: "owner@chaicorner.demo",
  },
  { id: 2, workspaceId: 1, name: "Tutorly", contact: "owner@tutorly.demo" },
  {
    id: 3,
    workspaceId: 1,
    name: "Vastra Rentals",
    contact: "owner@vastra.demo",
  },
  {
    id: 4,
    workspaceId: 1,
    name: "Hubli Hardware",
    contact: "owner@hubli.demo",
  },
] as const;

function numberValue(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function rows<T extends Row = Row>(result: unknown): T[] {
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

export class WorkspaceLifecycleError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "WorkspaceLifecycleError";
    this.status = status;
    this.code = code;
  }
}

async function acquireQueueClaimLock(
  executor: WorkspaceLifecycleExecutor
): Promise<void> {
  const lockRows = rows(
    await executor.execute(
      sql`SELECT GET_LOCK('kote:queue:claim',10) AS acquired`
    )
  );
  if (!numberValue(lockRows[0]?.acquired))
    throw new WorkspaceLifecycleError(
      503,
      "LIFECYCLE_LOCK_UNAVAILABLE",
      "Workspace maintenance is temporarily busy. Try again."
    );
}

async function releaseQueueClaimLock(
  executor: WorkspaceLifecycleExecutor
): Promise<void> {
  await executor.execute(sql`SELECT RELEASE_LOCK('kote:queue:claim')`);
}

async function acquireQueueMutex(
  executor: WorkspaceLifecycleExecutor
): Promise<void> {
  // Acquire in the same order as queue claims: named lock, then the row lock.
  // The row lock remains held until the surrounding Drizzle transaction commits.
  await executor.execute(
    sql`INSERT INTO kote_queue_mutex (id) VALUES (1) ON DUPLICATE KEY UPDATE id=VALUES(id)`
  );
  const mutexRows = rows(
    await executor.execute(
      sql`SELECT id FROM kote_queue_mutex WHERE id=1 LIMIT 1 FOR UPDATE`
    )
  );
  if (!mutexRows[0])
    throw new WorkspaceLifecycleError(
      503,
      "LIFECYCLE_LOCK_UNAVAILABLE",
      "Workspace maintenance is temporarily busy. Try again."
    );
}

async function assertWorkspaceOwner(
  executor: WorkspaceLifecycleExecutor,
  workspaceId: number,
  userId: number
): Promise<Row> {
  const workspaceRows = rows(
    await executor.execute(
      sql`SELECT w.id,w.name,w.plan,w.agency,w.watermark_on FROM kote_workspaces w JOIN kote_memberships m ON m.workspace_id=w.id AND m.user_id=${userId} AND m.role='owner' WHERE w.id=${workspaceId} LIMIT 1 FOR UPDATE`
    )
  );
  if (!workspaceRows[0])
    throw new WorkspaceLifecycleError(
      404,
      "NOT_FOUND",
      "Workspace not found for this account."
    );
  return workspaceRows[0];
}

async function assertNoRunningWork(
  executor: WorkspaceLifecycleExecutor,
  workspaceId: number
): Promise<void> {
  const runningJobs = rows(
    await executor.execute(
      sql`SELECT id,kind,status FROM kote_jobs WHERE workspace_id=${workspaceId} AND status='running' FOR UPDATE`
    )
  );
  const runningScans = rows(
    await executor.execute(
      sql`SELECT id,status FROM kote_scans WHERE workspace_id=${workspaceId} AND status='running' FOR UPDATE`
    )
  );
  if (runningJobs.length || runningScans.length)
    throw new WorkspaceLifecycleError(
      409,
      "WORKSPACE_JOBS_RUNNING",
      "Wait for active workspace jobs to finish before resetting or deleting this workspace."
    );
}

async function cancelQueuedWork(
  executor: WorkspaceLifecycleExecutor,
  workspaceId: number
): Promise<void> {
  // The queue claim lock is held by this transaction, so no worker can claim a queued row
  // between the running-job check and this fence.
  await executor.execute(
    sql`UPDATE kote_jobs SET status='cancelled',finished_at=CURRENT_TIMESTAMP,locked_by=NULL,lease_until=NULL,heartbeat_at=NULL,error='WORKSPACE_LIFECYCLE' WHERE workspace_id=${workspaceId} AND status='queued'`
  );
  await executor.execute(
    sql`UPDATE kote_scans SET status='cancelled',finished_at=COALESCE(finished_at,CURRENT_TIMESTAMP),error=COALESCE(error,'WORKSPACE_LIFECYCLE') WHERE workspace_id=${workspaceId} AND status='queued'`
  );
}

async function deleteWorkspaceChildren(
  executor: WorkspaceLifecycleExecutor,
  workspaceId: number,
  includeIdentity: boolean
): Promise<void> {
  // Delete in dependency order. Reports are derived from scans/findings and therefore
  // have no table of their own; deleting these rows removes all persisted report state.
  await executor.execute(
    sql`DELETE FROM kote_test_accounts WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_policy_exports WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`UPDATE kote_share_links SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP) WHERE workspace_id=${workspaceId} AND revoked_at IS NULL`
  );
  await executor.execute(
    sql`DELETE FROM kote_share_links WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_badges WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_outbox WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_job_runs WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_jobs WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_fixes WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_findings WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_scan_requests WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_scans WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_monitors WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_alerts WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_verifications WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_integrations WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_apps WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_clients WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_audit_log WHERE workspace_id=${workspaceId}`
  );
  await executor.execute(
    sql`DELETE FROM kote_password_tokens WHERE workspace_id=${workspaceId}`
  );
  // A session with a NULL workspace_id is shared/legacy and may be the user's session
  // for another workspace; only explicitly selected workspace sessions are invalidated.
  await executor.execute(
    sql`DELETE FROM kote_sessions WHERE workspace_id=${workspaceId}`
  );
  if (includeIdentity) {
    await executor.execute(
      sql`DELETE FROM kote_workspace_settings WHERE workspace_id=${workspaceId}`
    );
    await executor.execute(
      sql`DELETE FROM kote_memberships WHERE workspace_id=${workspaceId}`
    );
  }
}

function demoOrigin(port: number): string {
  return `http://127.0.0.1:${port}`;
}

function expectedDemoApps(port: number): DemoApp[] {
  const origin = demoOrigin(port);
  return [
    {
      id: 1,
      workspaceId: 1,
      clientId: 1,
      name: "Chai Corner Orders",
      origin,
      scopePath: "/demo-apps/chai-corner",
      platform: "lovable",
      confidence: 96,
      riskLevel: "Critical",
      demoKey: "chai-corner",
    },
    {
      id: 2,
      workspaceId: 1,
      clientId: 2,
      name: "Tutorly",
      origin,
      scopePath: "/demo-apps/tutorly",
      platform: "bolt",
      confidence: 88,
      riskLevel: "Medium",
      demoKey: "tutorly",
    },
    {
      id: 3,
      workspaceId: 1,
      clientId: 3,
      name: "Vastra Rentals",
      origin: "https://vastra-rentals.demo",
      scopePath: "/",
      platform: "replit",
      confidence: 70,
      riskLevel: "Clear",
      demoKey: null,
    },
    {
      id: 4,
      workspaceId: 1,
      clientId: 4,
      name: "Hubli Hardware",
      origin: "https://hubli-hardware.demo",
      scopePath: "/",
      platform: "v0",
      confidence: 70,
      riskLevel: "High",
      demoKey: null,
    },
    {
      id: 5,
      workspaceId: 1,
      clientId: null,
      name: "Agency Portal",
      origin: "https://agency-portal.demo",
      scopePath: "/",
      platform: "lovable",
      confidence: 70,
      riskLevel: "Low",
      demoKey: null,
    },
    {
      id: 6,
      workspaceId: 1,
      clientId: null,
      name: "Invoice Desk",
      origin: "https://invoice-desk.demo",
      scopePath: "/",
      platform: "other",
      confidence: 60,
      riskLevel: "Clear",
      demoKey: null,
    },
    {
      id: 7,
      workspaceId: 1,
      clientId: null,
      name: "Workshop Booking",
      origin: "https://workshop-booking.demo",
      scopePath: "/",
      platform: "bolt",
      confidence: 60,
      riskLevel: "Info",
      demoKey: null,
    },
    {
      id: 8,
      workspaceId: 1,
      clientId: null,
      name: "Portfolio CMS",
      origin: "https://portfolio-cms.demo",
      scopePath: "/",
      platform: "v0",
      confidence: 60,
      riskLevel: "Clear",
      demoKey: null,
    },
    {
      id: 9,
      workspaceId: 2,
      clientId: null,
      name: "Solo App",
      origin: "https://solo-app.demo",
      scopePath: "/",
      platform: "other",
      confidence: 55,
      riskLevel: "Clear",
      demoKey: null,
    },
  ];
}

async function assertDemoMapping(
  executor: WorkspaceLifecycleExecutor,
  workspaceId: number
): Promise<void> {
  const port = Number(process.env.PORT || "3000");
  const expectedApps = expectedDemoApps(port).filter(
    app => app.workspaceId === workspaceId
  );
  const appRows = rows(
    await executor.execute(
      sql`SELECT id,workspace_id,client_id,name FROM kote_apps WHERE id IN (1,2,3,4,5,6,7,8,9) ORDER BY id FOR UPDATE`
    )
  );
  const appById = new Map(appRows.map(row => [numberValue(row.id), row]));
  for (const expected of expectedApps) {
    const actual = appById.get(expected.id);
    const actualClientId =
      actual?.client_id == null ? null : numberValue(actual.client_id);
    if (
      !actual ||
      numberValue(actual.workspace_id) !== expected.workspaceId ||
      actualClientId !== expected.clientId ||
      String(actual.name) !== expected.name
    )
      throw new WorkspaceLifecycleError(
        409,
        "DEMO_MAPPING_MISMATCH",
        "The built-in demo mapping is not intact; no workspace data was changed."
      );
  }
  if (expectedApps.length === 0)
    throw new WorkspaceLifecycleError(
      409,
      "DEMO_MAPPING_MISMATCH",
      "The selected demo workspace mapping is invalid."
    );
  const clientRows = rows(
    await executor.execute(
      sql`SELECT id,workspace_id,name,contact FROM kote_clients WHERE id IN (1,2,3,4) ORDER BY id FOR UPDATE`
    )
  );
  for (const expected of DEMO_CLIENTS.filter(
    client => client.workspaceId === workspaceId
  )) {
    const actual = clientRows.find(row => numberValue(row.id) === expected.id);
    if (
      !actual ||
      numberValue(actual.workspace_id) !== expected.workspaceId ||
      String(actual.name) !== expected.name ||
      String(actual.contact) !== expected.contact
    )
      throw new WorkspaceLifecycleError(
        409,
        "DEMO_MAPPING_MISMATCH",
        "The built-in demo client mapping is not intact; no workspace data was changed."
      );
  }
}

async function restoreDemoBase(
  executor: WorkspaceLifecycleExecutor,
  workspaceId: number
): Promise<void> {
  const port = Number(process.env.PORT || "3000");
  const apps = expectedDemoApps(port).filter(
    app => app.workspaceId === workspaceId
  );
  if (workspaceId === 1) {
    for (const client of DEMO_CLIENTS)
      await executor.execute(
        sql`INSERT INTO kote_clients (id,workspace_id,name,contact) VALUES (${client.id},${client.workspaceId},${client.name},${client.contact})`
      );
  }
  for (const app of apps)
    await executor.execute(
      sql`INSERT INTO kote_apps (id,workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,risk_level,verified,demo_key,last_scan_id) VALUES (${app.id},${app.workspaceId},${app.clientId},${app.name},${app.origin},${app.scopePath},${app.platform},${app.confidence},${app.riskLevel},${app.demoKey ? true : false},${app.demoKey},NULL)`
    );
  const verificationApps = apps.filter(app => app.id === 1 || app.id === 2);
  for (const app of verificationApps) {
    const token = app.id === 1 ? "kote-demo-chai-corner" : "kote-demo-tutorly";
    await executor.execute(
      sql`INSERT INTO kote_verifications (workspace_id,app_id,method,token_hash,token_hint,status,last_checked_at,expires_at,evidence) VALUES (${workspaceId},${app.id},'file',${hashToken(token)},${app.id === 1 ? "kote…orner" : "kote…torly"},'verified',CURRENT_TIMESTAMP,DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 DAY),JSON_OBJECT('demo',true))`
    );
  }
}

export type WorkspaceLifecycleResult = {
  workspaceId: number;
  invalidated: { jobs: number; shares: number; sessions: number };
  seed?: Awaited<ReturnType<typeof seedDemoHistoryInTransaction>>;
};

async function runLifecycle<T>(
  callback: (executor: WorkspaceLifecycleExecutor) => Promise<T>
): Promise<T> {
  const db = await getDb();
  if (!db)
    throw new WorkspaceLifecycleError(
      503,
      "DATABASE_UNAVAILABLE",
      "The database is temporarily unavailable."
    );
  return db.transaction(async tx => {
    await acquireQueueClaimLock(tx);
    try {
      await acquireQueueMutex(tx);
      return await callback(tx);
    } finally {
      await releaseQueueClaimLock(tx);
    }
  });
}

export async function resetDemoWorkspace(input: {
  workspaceId: number;
  userId: number;
}): Promise<WorkspaceLifecycleResult> {
  const demo = DEMO_WORKSPACES.get(input.workspaceId);
  if (!demo)
    throw new WorkspaceLifecycleError(
      403,
      "DEMO_ONLY",
      "Only the selected built-in demo workspace can be reset."
    );
  return runLifecycle(async executor => {
    const workspace = await assertWorkspaceOwner(
      executor,
      input.workspaceId,
      input.userId
    );
    if (
      String(workspace.plan) !== demo.plan ||
      String(workspace.name) !== demo.name
    )
      throw new WorkspaceLifecycleError(
        403,
        "DEMO_ONLY",
        "Only the selected built-in demo workspace can be reset."
      );
    await assertDemoMapping(executor, input.workspaceId);
    await assertNoRunningWork(executor, input.workspaceId);
    const queued = rows(
      await executor.execute(
        sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE workspace_id=${input.workspaceId} AND status='queued'`
      )
    );
    const shares = rows(
      await executor.execute(
        sql`SELECT COUNT(*) AS count FROM kote_share_links WHERE workspace_id=${input.workspaceId}`
      )
    );
    const sessions = rows(
      await executor.execute(
        sql`SELECT COUNT(*) AS count FROM kote_sessions WHERE workspace_id=${input.workspaceId}`
      )
    );
    await cancelQueuedWork(executor, input.workspaceId);
    await deleteWorkspaceChildren(executor, input.workspaceId, false);
    await executor.execute(
      sql`DELETE FROM kote_demo_issues WHERE demo_key='kote-demo-history' AND issue_key=${`seeded-history-v1-workspace-${input.workspaceId}`}`
    );
    await restoreDemoBase(executor, input.workspaceId);
    const seed = await seedDemoHistoryInTransaction(executor, {
      workspaceId: input.workspaceId,
    });
    return {
      workspaceId: input.workspaceId,
      invalidated: {
        jobs: numberValue(queued[0]?.count),
        shares: numberValue(shares[0]?.count),
        sessions: numberValue(sessions[0]?.count),
      },
      seed,
    };
  });
}

export async function deleteWorkspace(input: {
  workspaceId: number;
  userId: number;
}): Promise<WorkspaceLifecycleResult> {
  return runLifecycle(async executor => {
    await assertWorkspaceOwner(executor, input.workspaceId, input.userId);
    await assertNoRunningWork(executor, input.workspaceId);
    const queued = rows(
      await executor.execute(
        sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE workspace_id=${input.workspaceId} AND status='queued'`
      )
    );
    const shares = rows(
      await executor.execute(
        sql`SELECT COUNT(*) AS count FROM kote_share_links WHERE workspace_id=${input.workspaceId}`
      )
    );
    const sessions = rows(
      await executor.execute(
        sql`SELECT COUNT(*) AS count FROM kote_sessions WHERE workspace_id=${input.workspaceId}`
      )
    );
    await cancelQueuedWork(executor, input.workspaceId);
    await deleteWorkspaceChildren(executor, input.workspaceId, true);
    await executor.execute(
      sql`DELETE FROM kote_workspaces WHERE id=${input.workspaceId}`
    );
    return {
      workspaceId: input.workspaceId,
      invalidated: {
        jobs: numberValue(queued[0]?.count),
        shares: numberValue(shares[0]?.count),
        sessions: numberValue(sessions[0]?.count),
      },
    };
  });
}
