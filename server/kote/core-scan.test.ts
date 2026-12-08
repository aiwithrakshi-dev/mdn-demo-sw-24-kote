/*!
 * Kote core scan lifecycle tests · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  query: vi.fn(),
  getDb: vi.fn(),
  ensureQueueSchema: vi.fn(),
  enqueueScanWithExecutor: vi.fn(),
}));

vi.mock("./db", () => ({ query: state.query }));
vi.mock("../db", () => ({ getDb: state.getDb }));
vi.mock("./queue", () => ({
  ensureQueueSchema: state.ensureQueueSchema,
  enqueueScanWithExecutor: state.enqueueScanWithExecutor,
}));

import {
  checkTargetedRecheckInputs,
  createQueuedScan,
  sourceScanPolicy,
} from "./core-scan";

describe("core scan policy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("copies only source profile and boolean consent policy", () => {
    expect(
      sourceScanPolicy({
        source_profile: "full",
        source_consents: JSON.stringify({
          ownership: true,
          supabase: true,
          twoAccount: true,
          keepTestAccounts: true,
          password: "must-not-copy",
        }),
      })
    ).toEqual({
      profile: "full",
      consents: {
        ownership: true,
        supabase: true,
        twoAccount: true,
        keepTestAccounts: true,
      },
    });
  });

  it("returns a safe needs-input result when two-account credentials expired", async () => {
    state.query.mockResolvedValueOnce([{ count: 1 }]);
    await expect(
      checkTargetedRecheckInputs(7, 11, "two-account", "KT-AC-002")
    ).resolves.toEqual({
      ready: false,
      code: "NEEDS_INPUT",
      reason:
        "Add two current test accounts before rechecking this optional finding.",
    });
    expect(state.query).toHaveBeenCalledOnce();
  });
});

describe("atomic queued scan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const tx = {
      execute: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([[{ id: 42 }]])
        .mockResolvedValueOnce([
          [
            {
              id: 42,
              workspace_id: 7,
              app_id: 11,
              profile: "standard",
              status: "queued",
            },
          ],
        ]),
    };
    state.getDb.mockResolvedValue({
      transaction: vi.fn(
        async (callback: (executor: typeof tx) => Promise<unknown>) =>
          callback(tx)
      ),
    });
    state.enqueueScanWithExecutor.mockResolvedValue({
      id: 99,
      workspaceId: 7,
      kind: "scan",
      payload: { scanId: 42 },
      status: "queued",
      attempts: 0,
      maxAttempts: 3,
      runAfter: null,
      lockedBy: null,
      leaseUntil: null,
      jobKey: "scan:7:42",
    });
  });

  it("uses the transaction-local inserted id and returns the exact scan", async () => {
    const result = await createQueuedScan({
      workspaceId: 7,
      appId: 11,
      profile: "standard",
      consents: { ownership: true },
    });
    expect(result.scan.id).toBe(42);
    expect(result.job.id).toBe(99);
    expect(state.enqueueScanWithExecutor).toHaveBeenCalledWith(
      expect.anything(),
      7,
      42,
      undefined
    );
  });
});
