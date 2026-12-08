/*!
 * Kote maintenance atomicity tests · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { describe, expect, it, beforeEach, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";

const state = vi.hoisted(() => ({
  getDb: vi.fn(),
  query: vi.fn(),
  verifyOwnership: vi.fn(),
  enqueueScanWithExecutor: vi.fn(),
}));

vi.mock("../db", () => ({ getDb: state.getDb }));
vi.mock("./db", () => ({ query: state.query }));
vi.mock("./verification", () => ({ verifyOwnership: state.verifyOwnership }));
vi.mock("./queue", () => ({
  enqueueScanWithExecutor: state.enqueueScanWithExecutor,
}));
vi.mock("./resources", () => ({ authFromRequest: vi.fn() }));
vi.mock("./request-security", () => ({ sameRequestOrigin: vi.fn(() => true) }));
vi.mock("../../scanner/safe-scan", () => ({
  assertSafeOriginForScan: vi.fn(async (value: string) => new URL(value)),
}));

import { runMaintenance } from "./maintenance";

type Executor = { execute: (statement: unknown) => Promise<unknown> };
const dialect = new MySqlDialect();
const textOf = (statement: unknown): string =>
  dialect
    .sqlToQuery(statement as Parameters<typeof dialect.sqlToQuery>[0])
    .sql.replace(/\s+/g, " ")
    .trim();

const candidate = {
  id: 9,
  workspace_id: 7,
  app_id: 11,
  cadence: "daily",
  next_run_at: new Date(0),
  origin: "https://chai.example",
  scope_path: "/",
  demo_key: null,
};

function makeDb(options: {
  source?: Record<string, unknown>;
  accountCount?: number;
  onStatement?: (text: string) => void;
  enqueueError?: Error;
}) {
  const statements: string[] = [];
  const tx: Executor = {
    execute: vi.fn(async statement => {
      const text = textOf(statement);
      statements.push(text);
      options.onStatement?.(text);
      if (text.includes("GET_LOCK")) return [[{ acquired: 1 }]];
      if (text.includes("SELECT name FROM kote_maintenance_locks"))
        return [[{ name: "minute" }]];
      if (text.includes("SELECT m.*,a.origin")) return [[candidate]];
      if (text.includes("SELECT s.profile,s.consents"))
        return [
          [
            options.source ?? {
              profile: "standard",
              consents: { ownership: true },
            },
          ],
        ];
      if (text.includes("SELECT COUNT(*) AS count FROM kote_test_accounts"))
        return [[{ count: options.accountCount ?? 0 }]];
      if (text.includes("SELECT LAST_INSERT_ID")) return [[{ id: 77 }]];
      if (text.includes("RELEASE_LOCK")) return [[{ released: 1 }]];
      return [];
    }),
  };
  const db = {
    execute: vi.fn(async () => []),
    transaction: vi.fn(
      async (callback: (executor: Executor) => Promise<unknown>) => callback(tx)
    ),
  };
  if (options.enqueueError)
    state.enqueueScanWithExecutor.mockRejectedValue(options.enqueueError);
  else
    state.enqueueScanWithExecutor.mockResolvedValue({
      id: 101,
      workspaceId: 7,
      kind: "scan",
      payload: { scanId: 77 },
      status: "queued",
      attempts: 0,
      maxAttempts: 3,
      runAfter: null,
      lockedBy: null,
      leaseUntil: null,
      jobKey: "scan:7:77",
    });
  state.getDb.mockResolvedValue(db);
  return { db, tx, statements };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.query.mockResolvedValue([candidate]);
  state.verifyOwnership.mockResolvedValue(true);
});

describe("monitor maintenance atomicity", () => {
  it("uses the tenant-correct row, transaction-local scan id, and one atomic cadence fence", async () => {
    const { statements, tx } = makeDb({
      source: {
        profile: "full",
        consents: {
          ownership: true,
          supabase: true,
          twoAccount: true,
          keepTestAccounts: true,
          ignored: "not copied",
        },
      },
      accountCount: 2,
    });

    const effects = await runMaintenance("fixture");

    expect(effects).toMatchObject({
      monitorCandidates: 1,
      queuedScans: 1,
      ownershipStopped: 0,
    });
    expect(state.verifyOwnership).toHaveBeenCalledOnce();
    expect(state.enqueueScanWithExecutor).toHaveBeenCalledWith(tx, 7, 77);
    expect(
      statements.some(statement =>
        statement.includes("SELECT LAST_INSERT_ID() AS id")
      )
    ).toBe(true);
    expect(
      statements.some(statement =>
        statement.includes(
          "JOIN kote_apps a ON a.id=m.app_id AND a.workspace_id=m.workspace_id"
        )
      )
    ).toBe(true);
    expect(
      statements.some(statement =>
        statement.includes("UPDATE kote_monitors SET next_run_at=DATE_ADD")
      )
    ).toBe(true);
    expect(
      statements.some(
        statement =>
          statement.includes("SELECT id FROM kote_scans WHERE") &&
          statement.includes("ORDER BY id DESC")
      )
    ).toBe(false);
  });

  it("disables and alerts on failed ownership without inserting a scan", async () => {
    const { statements } = makeDb({});
    state.verifyOwnership.mockResolvedValue(false);

    const effects = await runMaintenance("ownership-negative");

    expect(effects.ownershipStopped).toBe(1);
    expect(state.enqueueScanWithExecutor).not.toHaveBeenCalled();
    expect(
      statements.some(statement =>
        statement.includes("enabled=false,next_run_at=NULL")
      )
    ).toBe(true);
    expect(
      statements.some(statement =>
        statement.includes("INSERT INTO kote_alerts")
      )
    ).toBe(true);
  });

  it("disables and alerts when a consented two-account profile has no current accounts", async () => {
    const { statements } = makeDb({
      source: {
        profile: "full",
        consents: { ownership: true, twoAccount: true, keepTestAccounts: true },
      },
      accountCount: 1,
    });

    await runMaintenance("input-negative");

    expect(state.enqueueScanWithExecutor).not.toHaveBeenCalled();
    expect(
      statements.some(statement =>
        statement.includes("INSERT INTO kote_alerts")
      )
    ).toBe(true);
  });

  it("rolls back the scan and cadence when queue enqueue fails", async () => {
    const { db, tx, statements } = makeDb({
      source: { profile: "standard", consents: { ownership: true } },
      enqueueError: new Error("QUEUE_UNAVAILABLE"),
    });
    let rolledBack = false;
    db.transaction.mockImplementationOnce(
      async (callback: (executor: Executor) => Promise<unknown>) => {
        try {
          return await callback(tx);
        } catch (error) {
          rolledBack = true;
          throw error;
        }
      }
    );

    await expect(runMaintenance("rollback")).rejects.toThrow(
      "QUEUE_UNAVAILABLE"
    );
    expect(rolledBack).toBe(true);
    expect(
      statements.some(statement =>
        statement.includes("UPDATE kote_monitors SET next_run_at=DATE_ADD")
      )
    ).toBe(false);
  });

  it("does not enqueue twice when the first transaction advances the due cadence", async () => {
    let due = true;
    const { tx } = makeDb({
      source: { profile: "standard", consents: { ownership: true } },
      onStatement: text => {
        if (text.includes("UPDATE kote_monitors SET next_run_at=DATE_ADD"))
          due = false;
      },
    });
    state.query.mockImplementation(async () => (due ? [candidate] : []));

    await runMaintenance("idempotency-1");
    await runMaintenance("idempotency-2");

    expect(state.enqueueScanWithExecutor).toHaveBeenCalledOnce();
    expect(tx.execute).toHaveBeenCalled();
  });
});
