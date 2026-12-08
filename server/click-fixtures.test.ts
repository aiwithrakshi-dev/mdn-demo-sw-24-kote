/*! Kote click-fixture safety tests · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getDb: vi.fn(),
  ensureKoteSchema: vi.fn(),
  ensureResourceSchema: vi.fn(),
  encryptSecret: vi.fn(),
  hashToken: vi.fn((value: string) => `hash:${value}`),
  newToken: vi.fn(() => "session-token"),
}));

vi.mock("../server/db", () => ({ getDb: state.getDb }));
vi.mock("../server/kote/db", () => ({
  ensureKoteSchema: state.ensureKoteSchema,
  hashToken: state.hashToken,
  newToken: state.newToken,
}));
vi.mock("../server/kote/resources", () => ({
  ensureResourceSchema: state.ensureResourceSchema,
  encryptSecret: state.encryptSecret,
}));

import {
  cleanupClickFixtures,
  createClickFixtures,
} from "../scripts/click-fixtures";

function sqlText(statement: unknown): string {
  const render = (value: unknown): string => {
    if (typeof value === "string" || typeof value === "number")
      return String(value);
    if (!value || typeof value !== "object") return "";
    const candidate = value as {
      queryChunks?: unknown[];
      value?: unknown;
    };
    if (Array.isArray(candidate.queryChunks))
      return candidate.queryChunks.map(render).join("");
    if (Array.isArray(candidate.value))
      return candidate.value.map(render).join("");
    return "";
  };
  return render(statement);
}

function encrypted() {
  return {
    ciphertext: Buffer.from("ciphertext"),
    iv: Buffer.alloc(12, 1),
    authTag: Buffer.alloc(16, 2),
  };
}

function makeDb(options: { failAt?: number } = {}) {
  const calls: unknown[] = [];
  let nextId = 10;
  let callNumber = 0;
  const tx = {
    execute: vi.fn(async (statement: unknown) => {
      calls.push(statement);
      callNumber += 1;
      if (options.failAt === callNumber)
        throw new Error("FIXTURE_WRITE_FAILED");
      const text = sqlText(statement);
      if (text.includes("LAST_INSERT_ID")) return [[{ id: nextId++ }]];
      if (text.includes("SELECT id FROM kote_workspaces")) return [];
      if (text.includes("SELECT id FROM kote_users")) return [];
      return [];
    }),
  };
  let rolledBack = false;
  const db = {
    transaction: vi.fn(
      async (callback: (executor: typeof tx) => Promise<unknown>) => {
        try {
          return await callback(tx);
        } catch (error) {
          rolledBack = true;
          throw error;
        }
      }
    ),
  };
  return {
    db,
    tx,
    calls,
    get rolledBack() {
      return rolledBack;
    },
  };
}

describe("click fixture safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.encryptSecret.mockImplementation(() => encrypted());
    state.hashToken.mockImplementation((value: string) => `hash:${value}`);
    state.newToken.mockImplementation(() => "session-token");
  });

  it("fails encryption preflight before database/schema work", async () => {
    state.encryptSecret.mockImplementation(() => {
      throw new Error("MASTER_KEY must be a 32-byte hex or base64 value");
    });
    await expect(createClickFixtures()).rejects.toThrow("MASTER_KEY");
    expect(state.getDb).not.toHaveBeenCalled();
    expect(state.ensureKoteSchema).not.toHaveBeenCalled();
    expect(state.ensureResourceSchema).not.toHaveBeenCalled();
  });

  it("uses one transaction and transaction-local LAST_INSERT_ID for every generated ID", async () => {
    const harness = makeDb();
    state.getDb.mockResolvedValue(harness.db);

    const fixture = await createClickFixtures({
      baseUrl: "http://127.0.0.1:3000",
    });

    expect(harness.db.transaction).toHaveBeenCalledOnce();
    expect(harness.rolledBack).toBe(false);
    expect(fixture.workspaceId).toBe(10);
    expect(fixture.isolationWorkspaceId).toBe(11);
    expect(fixture.clientIds).toEqual({ chai: 18, tutorly: 19 });
    expect(fixture.appIds).toEqual({ chai: 20, tutorly: 21 });
    expect(fixture.scanIds).toEqual({ chai: 22, tutorly: 24 });
    expect(fixture.findingIds).toEqual({ chai: 23, tutorly: 25 });
    expect(
      harness.calls.filter(call =>
        sqlText(call).includes("SELECT LAST_INSERT_ID()")
      ).length
    ).toBe(16);
    expect(
      harness.calls.some(call => sqlText(call).includes("ORDER BY id DESC"))
    ).toBe(false);
    expect(state.encryptSecret).toHaveBeenCalledWith("Test@12345", 1, 1);
    expect(state.encryptSecret).toHaveBeenCalledWith("Test@12345", 10, 20);
    expect(state.encryptSecret).toHaveBeenCalledWith("Test@12345", 10, 20);

    const allSql = harness.calls.map(sqlText).join(" ");
    expect(allSql).toContain("seeded-history-v1");
    expect(allSql).toContain("asha@chai.demo");
    expect(allSql).toContain("ravi@chai.demo");
    expect(allSql).toContain("'A'");
    expect(allSql).toContain("'B'");
  });

  it("propagates a partial-write failure through the transaction for rollback", async () => {
    const harness = makeDb({ failAt: 7 });
    state.getDb.mockResolvedValue(harness.db);

    await expect(createClickFixtures()).rejects.toThrow("FIXTURE_WRITE_FAILED");
    expect(harness.db.transaction).toHaveBeenCalledOnce();
    expect(harness.rolledBack).toBe(true);
  });

  it("cleans an already browser-deleted fixture twice without touching seeded IDs", async () => {
    const harness = makeDb();
    state.getDb.mockResolvedValue(harness.db);
    const fixture = {
      prefix: "qa-click-20261204153134-0123456789",
      workspaceId: 77,
      isolationWorkspaceId: 78,
    };

    await cleanupClickFixtures(fixture);
    await cleanupClickFixtures(fixture);

    expect(harness.db.transaction).toHaveBeenCalledTimes(2);
    const allSql = harness.calls.map(sqlText).join(" ");
    expect(allSql).toContain("77");
    expect(allSql).toContain("78");
    expect(allSql).not.toContain("workspace_id IN (1)");
    expect(allSql).not.toContain("workspace_id IN (2)");
  });
});
