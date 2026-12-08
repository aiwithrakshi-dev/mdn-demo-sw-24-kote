/*!
 * Kote scan runner contract tests · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 */
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  enqueueScan: vi.fn(),
  recoverQueueLeases: vi.fn(),
  startQueue: vi.fn(),
  verifyOwnership: vi.fn(),
  loadScanInputs: vi.fn(),
  purgeScanInputs: vi.fn(),
}));

vi.mock("./db", () => ({ query: state.query, execute: state.execute }));
vi.mock("./queue", () => ({
  enqueueScan: state.enqueueScan,
  recoverQueueLeases: state.recoverQueueLeases,
  startQueue: state.startQueue,
}));
vi.mock("./verification", () => ({ verifyOwnership: state.verifyOwnership }));
vi.mock("./resources", () => ({
  loadScanInputs: state.loadScanInputs,
  purgeScanInputs: state.purgeScanInputs,
}));

import { runScanJob } from "./scan-runner";

describe("scan runner terminal replay fence", () => {
  it.each(["completed", "cancelled", "failed"])(
    "does not execute a %s queue replay",
    async status => {
      const context = {
        isCancelled: vi.fn(async () => false),
        isLeaseOwner: vi.fn(async () => true),
        heartbeat: vi.fn(async () => true),
      };
      await runScanJob(
        {
          id: 44,
          workspaceId: 1,
          kind: "scan",
          payload: { scanId: 99 },
          status,
          attempts: 2,
          maxAttempts: 3,
          runAfter: null,
          lockedBy: "worker",
          leaseUntil: null,
          jobKey: "scan:1:99",
        },
        context
      );
      expect(state.query).not.toHaveBeenCalled();
      expect(state.execute).not.toHaveBeenCalled();
      expect(state.verifyOwnership).not.toHaveBeenCalled();
    }
  );
});
