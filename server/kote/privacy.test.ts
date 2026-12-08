/*!
 * Kote privacy repair fixtures · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it } from "vitest";
import {
  boundedBcryptCompare,
  capabilityEnvelopeHasNoPlaintextToken,
  decryptCapabilityPayload,
  encryptCapabilityPayload,
  isPlatformAdminExceptionPath,
  nextSharePasswordState,
  sharePasswordPolicy,
} from "./privacy";

const scope = { kind: "workspace.invite", workspaceId: 7, userId: 11 };

const originalMasterKey = process.env.MASTER_KEY;
const originalManagedSecret = process.env.MANUS_JWT_SECRET;

afterEach(() => {
  if (originalMasterKey === undefined) delete process.env.MASTER_KEY;
  else process.env.MASTER_KEY = originalMasterKey;
  if (originalManagedSecret === undefined) delete process.env.MANUS_JWT_SECRET;
  else process.env.MANUS_JWT_SECRET = originalManagedSecret;
});

describe("Kote privacy repair primitives", () => {
  it("encrypts an outbox capability and binds it to its scope", () => {
    process.env.MASTER_KEY = "11".repeat(32);
    const token = "a".repeat(64);
    const envelope = encryptCapabilityPayload(
      { email: "viewer@example.test", invitePath: `/invite/${token}` },
      scope
    );

    expect(envelope.format).toBe("kote-capability-v1");
    expect(capabilityEnvelopeHasNoPlaintextToken(envelope, token)).toBe(true);
    expect(decryptCapabilityPayload(envelope, scope)).toEqual({
      email: "viewer@example.test",
      invitePath: `/invite/${token}`,
    });
    expect(() =>
      decryptCapabilityPayload(envelope, { ...scope, workspaceId: 8 })
    ).toThrow("CAPABILITY_PAYLOAD_INVALID");
  });

  it("derives the same AES key family from the managed secret when MASTER_KEY is absent", () => {
    delete process.env.MASTER_KEY;
    process.env.MANUS_JWT_SECRET = "managed-secret-fixture";
    const envelope = encryptCapabilityPayload(
      { resetPath: "/reset/demo" },
      {
        kind: "auth.password-reset",
        workspaceId: null,
        userId: 19,
      }
    );
    expect(
      decryptCapabilityPayload(envelope, {
        kind: "auth.password-reset",
        workspaceId: null,
        userId: 19,
      })
    ).toEqual({ resetPath: "/reset/demo" });
  });

  it("enforces the documented five-failure, fifteen-minute window and lock", () => {
    const start = Date.UTC(2026, 11, 4, 10, 0, 0);
    let state = {
      failedAttempts: 0,
      windowStartedAt: null as Date | null,
      lockedUntil: null as Date | null,
    };
    for (
      let attempt = 0;
      attempt < sharePasswordPolicy.maxFailures;
      attempt += 1
    )
      state = nextSharePasswordState(state, start + attempt * 1000);
    expect(state.failedAttempts).toBe(5);
    expect(state.lockedUntil?.getTime()).toBe(
      start +
        (sharePasswordPolicy.maxFailures - 1) * 1000 +
        sharePasswordPolicy.lockMs
    );
    const afterWindow = nextSharePasswordState(
      state,
      start + sharePasswordPolicy.windowMs + 1
    );
    expect(afterWindow.failedAttempts).toBe(1);
    expect(afterWindow.lockedUntil).toBeNull();
  });

  it("keeps platform-admin exceptions narrow", () => {
    expect(isPlatformAdminExceptionPath("/admin/system")).toBe(true);
    expect(isPlatformAdminExceptionPath("/outbox")).toBe(true);
    expect(isPlatformAdminExceptionPath("/auth/change-password")).toBe(true);
    expect(isPlatformAdminExceptionPath("/team")).toBe(false);
    expect(isPlatformAdminExceptionPath("/apps/1")).toBe(false);
  });

  it("returns false for malformed/oversized bcrypt inputs and supports bounded concurrent checks", async () => {
    const hash = await bcrypt.hash("correct horse", 4);
    const checks = await Promise.all([
      ...Array.from({ length: 24 }, () =>
        boundedBcryptCompare("correct horse", hash)
      ),
      boundedBcryptCompare("x".repeat(201), hash),
      boundedBcryptCompare("correct horse", "not-a-bcrypt-hash"),
    ]);
    expect(checks.slice(0, 24).every(Boolean)).toBe(true);
    expect(checks.slice(24)).toEqual([false, false]);
  });
});
