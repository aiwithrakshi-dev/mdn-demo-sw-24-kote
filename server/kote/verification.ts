/*!
 * Kote ownership verification · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import dns from "node:dns/promises";
import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { execute, hashToken, query } from "./db";
import {
  safeGet,
  ScanBudget,
  type RequestLogEntry,
} from "../../scanner/safe-scan";
import { isDuplicateColumnError } from "./schema-errors";

export type VerificationMethod = "dns" | "meta" | "file";

export type VerificationApp = {
  id?: number;
  app_id?: number;
  workspaceId?: number;
  origin: string;
  scopePath?: string;
  scope_path?: string;
  demoKey?: string | null;
  demo_key?: string | null;
};

export type VerificationResult = {
  verified: boolean;
  method: VerificationMethod | null;
  reason: string;
  appId: number;
  workspaceId: number;
  lastCheckedAt: string | Date | null;
  expiresAt: string | Date | null;
  evidence?: Record<string, unknown>;
};

const DEMO_KEYS = new Set(["chai-corner", "tutorly"]);
const VERIFY_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BASE_RATE_LIMIT_MS = 15_000;
let verificationSchemaReady: Promise<void> | undefined;

function rows<T extends Record<string, unknown>>(result: unknown): T[] {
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

function number(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function dateValue(value: unknown): string | Date | null {
  return value == null || typeof value === "string" || value instanceof Date
    ? (value as string | Date | null)
    : String(value);
}

function value(app: VerificationApp, key: keyof VerificationApp): unknown {
  return app[key];
}

function appIdOf(app: VerificationApp): number {
  return number(value(app, "app_id") ?? value(app, "id"));
}

function scopeOf(app: VerificationApp): string {
  const raw = String(
    value(app, "scope_path") ?? value(app, "scopePath") ?? "/"
  );
  if (
    !raw.startsWith("/") ||
    raw.includes("\\") ||
    raw.split("/").some(part => part === "." || part === "..")
  )
    return "/";
  return raw.length > 1 ? raw.replace(/\/+$/, "") : "/";
}

function demoKeyOf(app: VerificationApp): string {
  return String(value(app, "demo_key") ?? value(app, "demoKey") ?? "");
}

function scopedUrl(origin: string, scope: string, suffix = ""): string {
  const base = origin.replace(/\/$/, "");
  const path = scope === "/" ? "" : scope;
  return `${base}${path}${suffix}`;
}

function maskedTokenHint(token: string): string {
  if (token.length <= 8) return "[REDACTED]";
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

function hashMatches(candidate: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashToken(candidate), "utf8");
  const expected = Buffer.from(expectedHash, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function safeFailure(error: unknown): string {
  const message =
    error instanceof Error ? error.message : String(error ?? "CHECK_FAILED");
  if (
    /ORIGIN_PRIVATE_ADDRESS|ORIGIN_DNS_EMPTY|REQUEST_HOST_MISMATCH|REQUEST_OUT_OF_SCOPE/.test(
      message
    )
  )
    return message;
  if (/ENOTFOUND|EAI_AGAIN|ENODATA|ENOTFOUND/i.test(message))
    return "DNS_LOOKUP_FAILED";
  if (/timeout/i.test(message)) return "REQUEST_TIMEOUT";
  return "CHECK_FAILED";
}

function expectedDemoTarget(app: VerificationApp): boolean {
  const demoKey = demoKeyOf(app);
  if (!DEMO_KEYS.has(demoKey)) return false;
  try {
    const parsed = new URL(String(app.origin));
    const port = String(Number(process.env.PORT || "3000"));
    const host = parsed.hostname.toLowerCase();
    const expectedPath = `/demo-apps/${demoKey}`;
    return (
      parsed.protocol === "http:" &&
      (host === "localhost" || host === "127.0.0.1") &&
      parsed.port === port &&
      parsed.pathname === "/" &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash &&
      scopeOf(app) === expectedPath
    );
  } catch {
    return false;
  }
}

export async function ensureVerificationSchema(): Promise<void> {
  if (verificationSchemaReady) return verificationSchemaReady;
  verificationSchemaReady = (async () => {
    const db = await getDb();
    if (!db) return;
    for (const statement of [
      "ALTER TABLE kote_verifications ADD COLUMN failed_attempts INT NOT NULL DEFAULT 0",
      "ALTER TABLE kote_verifications ADD COLUMN next_check_at TIMESTAMP NULL",
    ]) {
      try {
        await db.execute(sql.raw(statement));
      } catch (error) {
        if (!isDuplicateColumnError(error)) throw error;
      }
    }
  })();
  try {
    await verificationSchemaReady;
  } catch (error) {
    verificationSchemaReady = undefined;
    throw error;
  }
}

async function verifyDns(
  hostname: string,
  expectedHash: string
): Promise<{ matched: boolean; evidence: Record<string, unknown> }> {
  const records = await dns.resolveTxt(`_kote.${hostname}`);
  const values = records.map(record => record.join("").trim()).filter(Boolean);
  const proof = values.find(entry => /^kote-verify=/i.test(entry));
  const token = proof?.replace(/^kote-verify=/i, "").trim() ?? "";
  return {
    matched: Boolean(token) && hashMatches(token, expectedHash),
    evidence: {
      record: `_kote.${hostname}`,
      matched: Boolean(token) && hashMatches(token, expectedHash),
      tokenHint: token ? maskedTokenHint(token) : null,
    },
  };
}

function findMetaToken(html: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const attributes: Record<string, string> = {};
    const attrPattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let match: RegExpExecArray | null;
    while ((match = attrPattern.exec(tag)) !== null)
      attributes[match[1].toLowerCase()] =
        match[2] ?? match[3] ?? match[4] ?? "";
    if (attributes.name?.toLowerCase() === "kote-verify")
      return attributes.content ?? "";
  }
  return "";
}

async function verifyHttp(
  method: "meta" | "file",
  origin: string,
  scope: string,
  expectedHash: string,
  allowBuiltInDemo: boolean,
  onRequest: (entry: RequestLogEntry) => Promise<void>,
  budget?: ScanBudget
): Promise<{ matched: boolean; evidence: Record<string, unknown> }> {
  const url =
    method === "meta"
      ? scopedUrl(origin, scope) || `${origin}/`
      : scopedUrl(origin, scope, "/.well-known/kote-verify.txt");
  const response = await safeGet(
    url,
    origin,
    scope,
    method === "meta" ? "verify ownership meta tag" : "verify ownership file",
    onRequest,
    allowBuiltInDemo,
    { budget }
  );
  const token =
    method === "meta" ? findMetaToken(response.body) : response.body.trim();
  const matched =
    response.status === 200 &&
    Boolean(token) &&
    hashMatches(token, expectedHash);
  return {
    matched,
    evidence: {
      url,
      status: response.status,
      matched,
      tokenHint: token ? maskedTokenHint(token) : null,
    },
  };
}

/**
 * Check ownership and persist only the token hash, masked hint, status and non-sensitive evidence.
 * The result object is suitable for admin/UI diagnostics; `verifyOwnership` below returns only a boolean.
 */
export async function checkOwnership(
  app: VerificationApp,
  workspaceId: number,
  onRequest?: (entry: RequestLogEntry) => Promise<void>,
  options: { budget?: ScanBudget } = {}
): Promise<VerificationResult> {
  await ensureVerificationSchema();
  const appId = appIdOf(app);
  const methodRows = await query(
    sql`SELECT * FROM kote_verifications WHERE workspace_id=${workspaceId} AND app_id=${appId} LIMIT 1`
  );
  const verification = methodRows[0];
  const baseResult = {
    appId,
    workspaceId,
    method: (verification?.method as VerificationMethod | null) ?? null,
    lastCheckedAt: dateValue(verification?.last_checked_at),
    expiresAt: dateValue(verification?.expires_at),
  };
  if (
    !verification ||
    !["dns", "meta", "file"].includes(String(verification.method))
  )
    return { ...baseResult, verified: false, reason: "NO_VERIFICATION_TOKEN" };
  if (!app.origin || (demoKeyOf(app) && !expectedDemoTarget(app))) {
    await execute(
      sql`UPDATE kote_verifications SET status='failed',last_checked_at=CURRENT_TIMESTAMP,evidence=${JSON.stringify({ reason: "DEMO_TARGET_NOT_ALLOWED" })} WHERE id=${number(verification.id)} AND workspace_id=${workspaceId}`
    );
    await execute(
      sql`UPDATE kote_apps SET verified=false WHERE id=${appId} AND workspace_id=${workspaceId}`
    );
    return {
      ...baseResult,
      verified: false,
      reason: "DEMO_TARGET_NOT_ALLOWED",
      evidence: { reason: "DEMO_TARGET_NOT_ALLOWED" },
    };
  }
  const nextCheck =
    verification.next_check_at == null
      ? 0
      : new Date(String(verification.next_check_at)).getTime();
  if (String(verification.status) === "failed" && nextCheck > Date.now())
    return { ...baseResult, verified: false, reason: "RATE_LIMITED" };

  const method = String(verification.method) as VerificationMethod;
  const expectedHash = String(verification.token_hash);
  let evidence: Record<string, unknown> = { method };
  let matched = false;
  let reason = "TOKEN_NOT_FOUND";
  try {
    const parsed = new URL(String(app.origin));
    if (method === "dns") {
      const dnsResult = await verifyDns(parsed.hostname, expectedHash);
      matched = dnsResult.matched;
      evidence = { method, ...dnsResult.evidence };
    } else {
      const result = await verifyHttp(
        method,
        String(app.origin),
        scopeOf(app),
        expectedHash,
        Boolean(demoKeyOf(app)),
        onRequest ?? (async () => undefined),
        options.budget
      );
      matched = result.matched;
      evidence = { method, ...result.evidence };
    }
    reason = matched ? "VERIFIED" : "TOKEN_MISMATCH";
  } catch (error) {
    reason = safeFailure(error);
    evidence = { method, reason };
  }

  const now = new Date();
  if (matched) {
    await execute(
      sql`UPDATE kote_verifications SET status='verified',last_checked_at=${now},expires_at=${new Date(Date.now() + VERIFY_TTL_MS)},failed_attempts=0,next_check_at=NULL,evidence=${JSON.stringify(evidence)} WHERE id=${number(verification.id)} AND workspace_id=${workspaceId}`
    );
    await execute(
      sql`UPDATE kote_apps SET verified=true WHERE id=${appId} AND workspace_id=${workspaceId}`
    );
  } else {
    const failures = number(verification.failed_attempts) + 1;
    const delay = Math.min(
      15 * 60_000,
      BASE_RATE_LIMIT_MS * 2 ** Math.min(5, failures - 1)
    );
    await execute(
      sql`UPDATE kote_verifications SET status='failed',last_checked_at=${now},expires_at=NULL,failed_attempts=${failures},next_check_at=${new Date(Date.now() + delay)},evidence=${JSON.stringify(evidence)} WHERE id=${number(verification.id)} AND workspace_id=${workspaceId}`
    );
    await execute(
      sql`UPDATE kote_apps SET verified=false WHERE id=${appId} AND workspace_id=${workspaceId}`
    );
  }
  return {
    appId,
    workspaceId,
    method,
    verified: matched,
    reason,
    lastCheckedAt: now,
    expiresAt: matched ? new Date(Date.now() + VERIFY_TTL_MS) : null,
    evidence,
  };
}

/** Boolean-compatible helper for scan code. It never trusts kote_apps.verified as a fallback. */
export async function verifyOwnership(
  app: VerificationApp,
  workspaceId: number,
  onRequest?: (entry: RequestLogEntry) => Promise<void>,
  options: { budget?: ScanBudget } = {}
): Promise<boolean> {
  return (await checkOwnership(app, workspaceId, onRequest, options)).verified;
}
