/*!
 * Kote core scan lifecycle helpers · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 */
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { query } from "./db";
import {
  ensureQueueSchema,
  enqueueScanWithExecutor,
  type QueueJob,
  type ScanJobExtra,
} from "./queue";

type Row = Record<string, unknown>;
type Executor = {
  execute(statement: ReturnType<typeof sql>): Promise<unknown>;
};

export type ScanProfile = "standard" | "supabase" | "two-account" | "full";
export type ScanConsents = {
  ownership: true;
  supabase?: boolean;
  twoAccount?: boolean;
  keepTestAccounts?: boolean;
};

export type QueuedScan = {
  scan: Row;
  job: QueueJob;
};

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

function numberValue(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function jsonObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  if (typeof value !== "string" || !value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function includesTwoAccount(profile: ScanProfile): boolean {
  return profile === "two-account" || profile === "full";
}

export function includesSupabase(profile: ScanProfile): boolean {
  return profile === "supabase" || profile === "full";
}

/** Keep only scan consent policy; never copy credentials or policy contents. */
export function sourceScanPolicy(row: Row): {
  profile: ScanProfile;
  consents: ScanConsents;
} {
  const rawProfile = String(row.source_profile ?? row.profile ?? "standard");
  const profile: ScanProfile = [
    "standard",
    "supabase",
    "two-account",
    "full",
  ].includes(rawProfile)
    ? (rawProfile as ScanProfile)
    : "standard";
  const source = jsonObject(row.source_consents ?? row.consents);
  const consents: ScanConsents = {
    ownership: true,
    ...(source.supabase === true ? { supabase: true } : {}),
    ...(source.twoAccount === true ? { twoAccount: true } : {}),
    ...(source.keepTestAccounts === true ? { keepTestAccounts: true } : {}),
  };
  return { profile, consents };
}

/**
 * A targeted optional check is only safe to enqueue when its current input
 * contract is still available. This checks counts/expiry only; it never reads
 * or logs encrypted credentials or policy contents.
 */
export async function checkTargetedRecheckInputs(
  workspaceId: number,
  appId: number,
  profile: ScanProfile,
  ruleId: string
): Promise<
  { ready: true } | { ready: false; code: "NEEDS_INPUT"; reason: string }
> {
  const needsAccounts = includesTwoAccount(profile) || ruleId === "KT-AC-002";
  if (!needsAccounts) return { ready: true };
  const accountRows = await query(
    sql`SELECT COUNT(*) AS count FROM kote_test_accounts WHERE workspace_id=${workspaceId} AND app_id=${appId} AND delete_after>CURRENT_TIMESTAMP`
  );
  if (numberValue(accountRows[0]?.count) < 2)
    return {
      ready: false,
      code: "NEEDS_INPUT",
      reason:
        "Add two current test accounts before rechecking this optional finding.",
    };
  return { ready: true };
}

/**
 * Insert a scan and its durable queue job in one Drizzle transaction. The
 * scan id is read from this transaction's LAST_INSERT_ID connection state and
 * the job is addressed by its stable key, so concurrent workspace scans cannot
 * be crossed.
 */
export async function createQueuedScan(input: {
  workspaceId: number;
  appId: number;
  profile: ScanProfile;
  consents: ScanConsents;
  extra?: ScanJobExtra;
  beforeEnqueue?: (executor: Executor, scanId: number) => Promise<void>;
}): Promise<QueuedScan> {
  await ensureQueueSchema();
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return db.transaction(async tx => {
    await tx.execute(
      sql`INSERT INTO kote_scans (workspace_id,app_id,profile,consents,status) VALUES (${input.workspaceId},${input.appId},${input.profile},${JSON.stringify(input.consents)},'queued')`
    );
    const idRows = rows<Record<string, unknown>>(
      await tx.execute(sql`SELECT LAST_INSERT_ID() AS id`)
    );
    const scanId = numberValue(idRows[0]?.id);
    if (!scanId) throw new Error("SCAN_CREATE_FAILED");
    await input.beforeEnqueue?.(tx, scanId);
    const job = await enqueueScanWithExecutor(
      tx,
      input.workspaceId,
      scanId,
      input.extra
    );
    const scanRows = rows<Row>(
      await tx.execute(
        sql`SELECT * FROM kote_scans WHERE id=${scanId} AND workspace_id=${input.workspaceId} LIMIT 1`
      )
    );
    if (!scanRows[0]) throw new Error("SCAN_CREATE_FAILED");
    return { scan: scanRows[0], job };
  });
}
