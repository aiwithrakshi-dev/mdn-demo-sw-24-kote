/*!
 * Kote privacy primitives · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import bcrypt from "bcryptjs";
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const CAPABILITY_FORMAT = "kote-capability-v1" as const;
const MAX_BCRYPT_COMPARISONS = 8;
const MAX_BCRYPT_WAITERS = 64;
const MAX_SECRET_LENGTH = 200;
const SHARE_PASSWORD_LIMIT = 5;
const SHARE_PASSWORD_WINDOW_MS = 15 * 60 * 1000;
const SHARE_PASSWORD_LOCK_MS = 15 * 60 * 1000;

export type CapabilityScope = {
  kind: string;
  workspaceId: number | null;
  userId: number | null;
};

export type EncryptedCapabilityPayload = {
  format: typeof CAPABILITY_FORMAT;
  algorithm: "aes-256-gcm";
  aad: string;
  iv: string;
  ciphertext: string;
  authTag: string;
};

type SharePasswordState = {
  failedAttempts: number;
  windowStartedAt: Date | string | number | null;
  lockedUntil: Date | string | number | null;
};

export type NextSharePasswordState = {
  failedAttempts: number;
  windowStartedAt: Date | null;
  lockedUntil: Date | null;
};

let activeBcryptComparisons = 0;
const bcryptWaiters: Array<() => void> = [];

function configuredKey(): Buffer {
  const configured = (process.env.MASTER_KEY ?? "").trim();
  if (!configured) {
    const managedSecret = (process.env.MANUS_JWT_SECRET ?? "").trim();
    if (!managedSecret) throw new Error("CAPABILITY_ENCRYPTION_UNAVAILABLE");
    return Buffer.from(
      hkdfSync(
        "sha256",
        Buffer.from(managedSecret, "utf8"),
        Buffer.from("Kote managed AES-GCM v1", "utf8"),
        Buffer.from("owner-supplied scan inputs", "utf8"),
        32
      )
    );
  }

  const key = /^[a-f0-9]{64}$/i.test(configured)
    ? Buffer.from(configured, "hex")
    : Buffer.from(configured, "base64");
  if (key.length !== 32) throw new Error("CAPABILITY_ENCRYPTION_UNAVAILABLE");
  return key;
}

function associatedData(scope: CapabilityScope): string {
  return [
    CAPABILITY_FORMAT,
    `kind=${scope.kind}`,
    `workspace=${scope.workspaceId == null ? "none" : scope.workspaceId}`,
    `user=${scope.userId == null ? "none" : scope.userId}`,
  ].join("|");
}

export function encryptCapabilityPayload(
  value: Record<string, unknown>,
  scope: CapabilityScope
): EncryptedCapabilityPayload {
  const iv = randomBytes(12);
  const aad = associatedData(scope);
  const cipher = createCipheriv("aes-256-gcm", configuredKey(), iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return {
    format: CAPABILITY_FORMAT,
    algorithm: "aes-256-gcm",
    aad,
    iv: iv.toString("base64url"),
    ciphertext: ciphertext.toString("base64url"),
    authTag: cipher.getAuthTag().toString("base64url"),
  };
}

export function decryptCapabilityPayload<T extends Record<string, unknown>>(
  envelope: EncryptedCapabilityPayload,
  scope: CapabilityScope
): T {
  if (
    envelope.format !== CAPABILITY_FORMAT ||
    envelope.algorithm !== "aes-256-gcm" ||
    envelope.aad !== associatedData(scope)
  )
    throw new Error("CAPABILITY_PAYLOAD_INVALID");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    configuredKey(),
    Buffer.from(envelope.iv, "base64url")
  );
  decipher.setAAD(Buffer.from(envelope.aad, "utf8"));
  decipher.setAuthTag(Buffer.from(envelope.authTag, "base64url"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  const parsed: unknown = JSON.parse(plaintext);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("CAPABILITY_PAYLOAD_INVALID");
  return parsed as T;
}

function timestampMs(value: Date | string | number | null): number | null {
  if (value == null) return null;
  const parsed =
    value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

export function isSharePasswordLocked(
  state: Pick<SharePasswordState, "lockedUntil">,
  now = Date.now()
): boolean {
  const lockedUntil = timestampMs(state.lockedUntil);
  return lockedUntil != null && lockedUntil > now;
}

export function nextSharePasswordState(
  state: SharePasswordState,
  now = Date.now()
): NextSharePasswordState {
  const windowStartedAt = timestampMs(state.windowStartedAt);
  const windowActive =
    windowStartedAt != null && now - windowStartedAt < SHARE_PASSWORD_WINDOW_MS;
  const failedAttempts = windowActive
    ? Math.min(SHARE_PASSWORD_LIMIT, Math.max(0, state.failedAttempts) + 1)
    : 1;
  return {
    failedAttempts,
    windowStartedAt: new Date(windowActive ? windowStartedAt : now),
    lockedUntil:
      failedAttempts >= SHARE_PASSWORD_LIMIT
        ? new Date(now + SHARE_PASSWORD_LOCK_MS)
        : null,
  };
}

export const sharePasswordPolicy = Object.freeze({
  maxFailures: SHARE_PASSWORD_LIMIT,
  windowMs: SHARE_PASSWORD_WINDOW_MS,
  lockMs: SHARE_PASSWORD_LOCK_MS,
});

export function isPlatformAdminExceptionPath(path: string): boolean {
  return (
    path === "/outbox" ||
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path.startsWith("/auth/")
  );
}

async function acquireBcryptSlot(): Promise<boolean> {
  if (activeBcryptComparisons < MAX_BCRYPT_COMPARISONS) {
    activeBcryptComparisons += 1;
    return true;
  }
  if (bcryptWaiters.length >= MAX_BCRYPT_WAITERS) return false;
  await new Promise<void>(resolve => bcryptWaiters.push(resolve));
  activeBcryptComparisons += 1;
  return true;
}

function releaseBcryptSlot(): void {
  activeBcryptComparisons = Math.max(0, activeBcryptComparisons - 1);
  const next = bcryptWaiters.shift();
  if (next) next();
}

/**
 * Compare only bounded input/hash sizes and cap concurrent bcrypt work. A full
 * queue fails closed without exposing queue state or driver details to callers.
 */
export async function boundedBcryptCompare(
  candidate: string,
  hash: string
): Promise<boolean> {
  if (
    candidate.length > MAX_SECRET_LENGTH ||
    hash.length > 255 ||
    !hash.startsWith("$2")
  )
    return false;
  const acquired = await acquireBcryptSlot();
  if (!acquired) return false;
  try {
    return await bcrypt.compare(candidate, hash);
  } catch {
    return false;
  } finally {
    releaseBcryptSlot();
  }
}

export function capabilityEnvelopeHasNoPlaintextToken(
  envelope: EncryptedCapabilityPayload,
  token: string
): boolean {
  const serialized = JSON.stringify(envelope);
  const tokenBytes = Buffer.from(token, "utf8");
  const serializedBytes = Buffer.from(serialized, "utf8");
  if (tokenBytes.length > serializedBytes.length) return true;
  for (
    let index = 0;
    index <= serializedBytes.length - tokenBytes.length;
    index += 1
  ) {
    const slice = serializedBytes.subarray(index, index + tokenBytes.length);
    if (
      slice.length === tokenBytes.length &&
      timingSafeEqual(slice, tokenBytes)
    )
      return false;
  }
  return true;
}
