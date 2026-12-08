/*! Kote ownership verification accounting tests · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getDb: vi.fn(),
  query: vi.fn(),
  execute: vi.fn(),
  safeGet: vi.fn(),
}));

vi.mock("../db", () => ({ getDb: state.getDb }));
vi.mock("./db", () => ({
  execute: state.execute,
  hashToken: (value: string) =>
    createHash("sha256").update(value).digest("hex"),
  query: state.query,
}));
vi.mock("../../scanner/safe-scan", async () => {
  const actual = await vi.importActual<
    typeof import("../../scanner/safe-scan")
  >("../../scanner/safe-scan");
  return { ...actual, safeGet: state.safeGet };
});

import { checkOwnership } from "./verification";
import { ScanBudget } from "../../scanner/safe-scan";

beforeEach(() => {
  state.getDb.mockResolvedValue(undefined);
  state.execute.mockResolvedValue(undefined);
  state.safeGet.mockResolvedValue({
    status: 200,
    headers: new Headers(),
    body: "verify-token",
  });
  state.query.mockResolvedValue([
    {
      id: 7,
      method: "file",
      token_hash: createHash("sha256").update("verify-token").digest("hex"),
      status: "pending",
      failed_attempts: 0,
      next_check_at: null,
    },
  ]);
});

describe("ownership verification request accounting", () => {
  it("passes the scan budget to the ownership transport", async () => {
    const budget = new ScanBudget();
    const result = await checkOwnership(
      { id: 42, origin: "http://example.com", scopePath: "/" },
      9,
      async () => undefined,
      { budget }
    );

    expect(result.verified).toBe(true);
    expect(state.safeGet).toHaveBeenCalledWith(
      "http://example.com/.well-known/kote-verify.txt",
      "http://example.com",
      "/",
      "verify ownership file",
      expect.any(Function),
      false,
      { budget }
    );
  });
});
