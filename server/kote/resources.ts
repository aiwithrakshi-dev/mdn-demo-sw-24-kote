/*!
 * Kote resource routes · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import type { Express, NextFunction, Request, Response } from "express";
import { Router } from "express";
import { sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getDb } from "../db";
import { execute, hashToken, newToken, query } from "./db";
import { CREDIT } from "../../shared/credits";
import { buildScanEvidence } from "./scan-evidence";
import { sameRequestOrigin } from "./request-security";
import {
  createQueuedScan,
  sourceScanPolicy,
  checkTargetedRecheckInputs,
} from "./core-scan";
import {
  boundedBcryptCompare,
  encryptCapabilityPayload,
  isPlatformAdminExceptionPath,
  isSharePasswordLocked,
  nextSharePasswordState,
} from "./privacy";

declare global {
  namespace Express {
    interface Request {
      cookies?: Record<string, string>;
    }
  }
}

type Row = Record<string, unknown>;
export type ResourceAuth = {
  user: { id: number; email: string; name: string; platformRole: string };
  workspace: {
    id: number;
    name: string;
    plan: string;
    agency: boolean;
    watermarkOn: boolean;
  };
  membership: { role: string; clientId: number | null };
};
type ResourceRequest = Request & { koteResource?: ResourceAuth };

const idSchema = (value: unknown): number | null => {
  const parsed = z.coerce.number().int().positive().safeParse(value);
  return parsed.success ? parsed.data : null;
};
const settingsSchema = z
  .object({
    workspaceName: z.string().trim().min(1).max(200).optional(),
    retentionDays: z.number().int().min(1).max(3650).optional(),
    notifications: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
const inviteAcceptSchema = z
  .object({
    token: z.string().regex(/^[a-f0-9]{32,256}$/i),
    password: z
      .string()
      .min(10)
      .max(200)
      .regex(/[A-Za-z]/)
      .regex(/\d/),
    name: z.string().trim().min(1).max(160).optional(),
  })
  .strict();
const inviteIssueSchema = z
  .object({
    email: z.string().email().max(320),
    role: z.literal("clientViewer").optional(),
  })
  .strict();
const monitorPatchSchema = z
  .object({
    cadence: z.enum(["daily", "weekly"]).optional(),
    enabled: z.boolean().optional(),
    checks: z.record(z.string(), z.boolean()).optional(),
  })
  .strict();
const compareQuerySchema = z
  .object({
    appId: z.coerce.number().int().positive().optional(),
    fromScanId: z.coerce.number().int().positive(),
    toScanId: z.coerce.number().int().positive(),
  })
  .strict();
const abuseReportSchema = z
  .object({
    origin: z.string().url().max(2048),
    email: z.string().email().max(320).optional(),
    reason: z.string().trim().min(1).max(120),
    details: z.string().trim().max(5000).optional(),
  })
  .strict();
const rulePatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    severity: z.enum(["Critical", "High", "Medium", "Low", "Info"]).optional(),
    title: z.string().max(200).optional(),
    explanationMd: z.string().max(10000).optional(),
  })
  .strict();
const watermarkSchema = z
  .object({
    workspaceId: z.coerce.number().int().positive(),
    watermarkOn: z.boolean(),
  })
  .strict();
const shareSchema = z
  .object({
    scope: z.enum(["app", "scan", "report"]),
    appId: z.coerce.number().int().positive().optional(),
    scanId: z.coerce.number().int().positive().optional(),
    expiresInDays: z.coerce.number().int().min(1).max(30),
    password: z.string().min(10).max(200).optional(),
  })
  .strict();
const testAccountSchema = z
  .object({
    label: z.string().trim().min(1).max(120),
    username: z.string().trim().min(1).max(320),
    password: z.string().min(1).max(500),
    deleteAfter: z.string().datetime().optional(),
  })
  .strict();
const policyExportSchema = z
  .object({
    policy: z.record(z.string(), z.unknown()),
    deleteAfter: z.string().datetime().optional(),
  })
  .strict();
const parseJson = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};
const rowsOf = <T extends Row = Row>(result: unknown): T[] => {
  if (Array.isArray(result))
    return (Array.isArray(result[0]) ? result[0] : result) as T[];
  if (
    result &&
    typeof result === "object" &&
    Array.isArray((result as { rows?: unknown[] }).rows)
  )
    return (result as { rows: T[] }).rows;
  return [];
};
const sendError = (
  res: Response,
  status: number,
  code: string,
  message: string,
  fields?: unknown
): void => {
  res
    .status(status)
    .json({ error: { code, message, ...(fields ? { fields } : {}) } });
};
const jsonValue = (value: unknown): unknown => parseJson(value) ?? null;
const numberValue = (value: unknown, fallback = 0): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const boolValue = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "true";
const iso = (value: unknown): string | null =>
  value == null ? null : new Date(String(value)).toISOString();
const escapeHtml = (value: unknown): string =>
  String(value ?? "").replace(
    /[&<>\"']/g,
    char =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char
  );
const escapeCsv = (value: unknown): string =>
  `"${String(value ?? "").replace(/\"/g, '""')}"`;
const sha256 = (value: string): string =>
  createHash("sha256").update(value).digest("hex");
function masterKey(): Buffer {
  const configured = process.env.MASTER_KEY ?? "";
  if (!configured && process.env.MANUS_JWT_SECRET) {
    return Buffer.from(
      hkdfSync(
        "sha256",
        Buffer.from(process.env.MANUS_JWT_SECRET),
        Buffer.from("Kote managed AES-GCM v1"),
        Buffer.from("owner-supplied scan inputs"),
        32
      )
    );
  }
  const key = /^[a-f0-9]{64}$/i.test(configured)
    ? Buffer.from(configured, "hex")
    : Buffer.from(configured, "base64");
  if (key.length !== 32)
    throw new Error("MASTER_KEY must be a 32-byte hex or base64 value");
  return key;
}
export function encryptSecret(
  value: string,
  workspaceId: number,
  appId: number
): { ciphertext: Buffer; iv: Buffer; authTag: Buffer } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  cipher.setAAD(Buffer.from(`${workspaceId}:${appId}`, "utf8"));
  return {
    ciphertext: Buffer.concat([cipher.update(value, "utf8"), cipher.final()]),
    iv,
    authTag: cipher.getAuthTag(),
  };
}
function decryptSecret(
  ciphertext: Buffer,
  iv: Buffer,
  authTag: Buffer,
  workspaceId: number,
  appId: number
): string {
  const decipher = createDecipheriv("aes-256-gcm", masterKey(), iv);
  decipher.setAAD(Buffer.from(`${workspaceId}:${appId}`, "utf8"));
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}
function asBuffer(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  return Buffer.from(String(value ?? ""), "binary");
}
export async function purgeScanInputs(
  workspaceId: number,
  appId: number,
  keep = false
): Promise<void> {
  await execute(
    sql`DELETE FROM kote_test_accounts WHERE workspace_id=${workspaceId} AND app_id=${appId} AND delete_after<=CURRENT_TIMESTAMP`
  );
  await execute(
    sql`DELETE FROM kote_policy_exports WHERE workspace_id=${workspaceId} AND app_id=${appId} AND delete_after<=CURRENT_TIMESTAMP`
  );
  if (!keep) {
    await execute(
      sql`DELETE FROM kote_test_accounts WHERE workspace_id=${workspaceId} AND app_id=${appId}`
    );
    await execute(
      sql`DELETE FROM kote_policy_exports WHERE workspace_id=${workspaceId} AND app_id=${appId}`
    );
  }
}
export async function loadScanInputs(
  workspaceId: number,
  appId: number
): Promise<{
  testAccounts: Array<{
    id: number;
    label: string;
    username: string;
    password: string;
  }>;
  policyExport: Record<string, unknown> | null;
}> {
  await purgeScanInputs(workspaceId, appId, true);
  const accounts = await query(
    sql`SELECT id,label,username,password_ciphertext,password_iv,password_auth_tag FROM kote_test_accounts WHERE workspace_id=${workspaceId} AND app_id=${appId} AND delete_after>CURRENT_TIMESTAMP ORDER BY id`
  );
  const policy = (
    await query(
      sql`SELECT policy_ciphertext,policy_iv,policy_auth_tag FROM kote_policy_exports WHERE workspace_id=${workspaceId} AND app_id=${appId} AND delete_after>CURRENT_TIMESTAMP ORDER BY id DESC LIMIT 1`
    )
  )[0];
  return {
    testAccounts: accounts.map(row => ({
      id: numberValue(row.id),
      label: String(row.label),
      username: String(row.username),
      password: decryptSecret(
        asBuffer(row.password_ciphertext),
        asBuffer(row.password_iv),
        asBuffer(row.password_auth_tag),
        workspaceId,
        appId
      ),
    })),
    policyExport: policy
      ? (JSON.parse(
          decryptSecret(
            asBuffer(policy.policy_ciphertext),
            asBuffer(policy.policy_iv),
            asBuffer(policy.policy_auth_tag),
            workspaceId,
            appId
          )
        ) as Record<string, unknown>)
      : null,
  };
}

/** Additive schema preparation for routes owned by this module. The parent calls this once before mounting. */
export async function ensureResourceSchema(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS kote_workspace_settings (workspace_id INT PRIMARY KEY, retention_days INT NOT NULL DEFAULT 90, notifications JSON NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_badges (id INT AUTO_INCREMENT PRIMARY KEY, workspace_id INT NOT NULL, app_id INT NOT NULL UNIQUE, slug VARCHAR(120) NOT NULL UNIQUE, state VARCHAR(24) NOT NULL DEFAULT 'unknown', last_rendered_at TIMESTAMP NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, KEY kote_badges_workspace_idx (workspace_id))`,
    `CREATE TABLE IF NOT EXISTS kote_platform_fingerprints (id INT AUTO_INCREMENT PRIMARY KEY, platform VARCHAR(40) NOT NULL, host_suffixes JSON NOT NULL, bundle_markers JSON NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, UNIQUE KEY kote_platform_fingerprint_uq (platform))`,
    `CREATE TABLE IF NOT EXISTS kote_vuln_data (id INT AUTO_INCREMENT PRIMARY KEY, library VARCHAR(160) NOT NULL, ranges VARCHAR(512) NOT NULL, advisory_id VARCHAR(160) NOT NULL, severity VARCHAR(20) NOT NULL, source VARCHAR(512) NOT NULL, fetched_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY kote_vuln_uq (library,advisory_id))`,
    `CREATE TABLE IF NOT EXISTS kote_abuse_reports (id INT AUTO_INCREMENT PRIMARY KEY, origin VARCHAR(2048) NOT NULL, reporter_email VARCHAR(320) NULL, reason VARCHAR(120) NOT NULL, details TEXT NULL, status VARCHAR(30) NOT NULL DEFAULT 'open', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_outbox (id INT AUTO_INCREMENT PRIMARY KEY, workspace_id INT NULL, user_id INT NULL, kind VARCHAR(40) NOT NULL, recipient VARCHAR(320) NOT NULL, payload JSON NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'queued', sent_at TIMESTAMP NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY kote_outbox_status_idx (status,created_at))`,
    `CREATE TABLE IF NOT EXISTS kote_job_runs (id INT AUTO_INCREMENT PRIMARY KEY, job_id INT NULL, workspace_id INT NULL, kind VARCHAR(40) NOT NULL, status VARCHAR(20) NOT NULL, started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, finished_at TIMESTAMP NULL, duration_ms INT NULL, error TEXT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_videos (id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(40) NOT NULL UNIQUE, chapter VARCHAR(120) NULL, file_path VARCHAR(2048) NULL, mp4 VARCHAR(2048) NULL, mp4720 VARCHAR(2048) NULL, webm VARCHAR(2048) NULL, captions VARCHAR(2048) NULL, chapter_track VARCHAR(2048) NULL, chapters JSON NULL, poster VARCHAR(2048) NULL, duration_s DECIMAL(10,3) NOT NULL DEFAULT 0, app_version VARCHAR(80) NULL, sync_passed BOOLEAN NOT NULL DEFAULT false, metadata JSON NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_integrations (id INT AUTO_INCREMENT PRIMARY KEY, workspace_id INT NOT NULL, kind VARCHAR(40) NOT NULL, status VARCHAR(24) NOT NULL DEFAULT 'disconnected', simulated BOOLEAN NOT NULL DEFAULT true, config JSON NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, UNIQUE KEY kote_integrations_workspace_kind_uq (workspace_id,kind))`,
    `CREATE TABLE IF NOT EXISTS kote_test_accounts (id INT AUTO_INCREMENT PRIMARY KEY, workspace_id INT NOT NULL, app_id INT NOT NULL, label VARCHAR(120) NOT NULL, username VARCHAR(320) NOT NULL, password_ciphertext VARBINARY(1024) NOT NULL, password_iv VARBINARY(12) NOT NULL, password_auth_tag VARBINARY(16) NOT NULL, delete_after TIMESTAMP NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY kote_test_accounts_app_idx (workspace_id,app_id))`,
    `CREATE TABLE IF NOT EXISTS kote_policy_exports (id INT AUTO_INCREMENT PRIMARY KEY, workspace_id INT NOT NULL, app_id INT NOT NULL, uploaded_by INT NOT NULL, policy_ciphertext MEDIUMBLOB NOT NULL, policy_iv VARBINARY(12) NOT NULL, policy_auth_tag VARBINARY(16) NOT NULL, delete_after TIMESTAMP NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY kote_policy_exports_app_idx (workspace_id,app_id))`,
  ];
  for (const statement of statements) await db.execute(sql.raw(statement));
  const alters = [
    "ALTER TABLE kote_sessions ADD COLUMN workspace_id INT NULL",
    "ALTER TABLE kote_videos ADD COLUMN mp4 VARCHAR(2048) NULL",
    "ALTER TABLE kote_videos ADD COLUMN mp4720 VARCHAR(2048) NULL",
    "ALTER TABLE kote_videos ADD COLUMN webm VARCHAR(2048) NULL",
    "ALTER TABLE kote_videos ADD COLUMN chapter_track VARCHAR(2048) NULL",
    "ALTER TABLE kote_password_tokens ADD COLUMN invite_role VARCHAR(20) NULL",
    "ALTER TABLE kote_password_tokens ADD COLUMN invite_client_id INT NULL",
    "ALTER TABLE kote_share_links ADD COLUMN password_hash VARCHAR(255) NULL",
    "ALTER TABLE kote_share_links ADD COLUMN password_failed_attempts INT NOT NULL DEFAULT 0",
    "ALTER TABLE kote_share_links ADD COLUMN password_window_started_at TIMESTAMP NULL",
    "ALTER TABLE kote_share_links ADD COLUMN password_locked_until TIMESTAMP NULL",
  ];
  for (const statement of alters) {
    try {
      await db.execute(sql.raw(statement));
    } catch (error) {
      let current: unknown = error;
      let duplicate = false;
      const visited = new Set<unknown>();
      while (current && typeof current === "object" && !visited.has(current)) {
        visited.add(current);
        const detail = current as {
          code?: string;
          errno?: number;
          cause?: unknown;
          message?: string;
        };
        if (
          detail.code === "ER_DUP_FIELDNAME" ||
          detail.errno === 1060 ||
          /duplicate column name/i.test(detail.message || "")
        )
          duplicate = true;
        current = detail.cause;
      }
      if (!duplicate) throw error;
    }
  }
  try {
    const countRows = rowsOf(
      await db.execute(sql`SELECT COUNT(*) AS count FROM kote_videos`)
    );
    if (numberValue(countRows[0]?.count) === 0) {
      const mediaPath = path.resolve(process.cwd(), "film/media.json");
      const media = JSON.parse(await readFile(mediaPath, "utf8")) as Record<
        string,
        unknown
      >;
      const videos = Array.isArray(media.videos) ? media.videos : [];
      for (const entry of videos) {
        if (!entry || typeof entry !== "object") continue;
        const video = entry as Record<string, unknown>;
        await db.execute(
          sql`INSERT INTO kote_videos (kind,chapter,file_path,mp4,mp4720,webm,captions,chapter_track,chapters,poster,duration_s,app_version,sync_passed,metadata) VALUES (${String(video.kind ?? "product")},${null},${typeof video.mp4 === "string" ? video.mp4 : null},${typeof video.mp4 === "string" ? video.mp4 : null},${typeof video.mp4720 === "string" ? video.mp4720 : null},${typeof video.webm === "string" ? video.webm : null},${typeof video.captions === "string" ? video.captions : null},${typeof video.chapterTrack === "string" ? video.chapterTrack : null},${JSON.stringify(video.chapters ?? [])},${typeof video.poster === "string" ? video.poster : null},${numberValue(video.duration)},${null},${false},${JSON.stringify({ ...video, manifestStatus: media.status ?? null })})`
        );
      }
    }
  } catch (error) {
    // A missing media manifest must not prevent the API from serving database-backed resources.
    if (!(error instanceof Error && /ENOENT|JSON/.test(error.message)))
      throw error;
  }
}

export async function authFromRequest(
  req: Request
): Promise<ResourceAuth | null> {
  const token = req.cookies?.kt_session;
  if (!token) return null;
  const session = (
    await query(
      sql`SELECT s.id AS session_id,s.user_id,s.workspace_id,s.expires_at,u.email,u.name,u.platform_role FROM kote_sessions s JOIN kote_users u ON u.id=s.user_id WHERE s.token_hash=${hashToken(token)} AND s.expires_at>CURRENT_TIMESTAMP LIMIT 1`
    )
  )[0];
  if (!session) return null;
  const requestedWorkspaceId = idSchema(
    req.get("x-workspace-id") ?? req.query.workspaceId
  );
  const sessionWorkspaceId = idSchema(session.workspace_id);
  const selectedWorkspaceId = requestedWorkspaceId ?? sessionWorkspaceId;
  const membership = (
    await query(
      selectedWorkspaceId
        ? sql`SELECT m.workspace_id,m.role,m.client_id,w.name,w.plan,w.agency,w.watermark_on FROM kote_memberships m JOIN kote_workspaces w ON w.id=m.workspace_id WHERE m.user_id=${numberValue(session.user_id)} AND m.workspace_id=${selectedWorkspaceId} LIMIT 1`
        : sql`SELECT m.workspace_id,m.role,m.client_id,w.name,w.plan,w.agency,w.watermark_on FROM kote_memberships m JOIN kote_workspaces w ON w.id=m.workspace_id WHERE m.user_id=${numberValue(session.user_id)} ORDER BY m.workspace_id LIMIT 1`
    )
  )[0];
  if (!membership) return null;
  await execute(
    sql`UPDATE kote_sessions SET expires_at=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR) WHERE id=${numberValue(session.session_id)} AND token_hash=${hashToken(token)}`
  );
  return {
    user: {
      id: numberValue(session.user_id),
      email: String(session.email),
      name: String(session.name),
      platformRole: String(session.platform_role ?? "user"),
    },
    workspace: {
      id: numberValue(membership.workspace_id),
      name: String(membership.name),
      plan: String(membership.plan),
      agency: boolValue(membership.agency),
      watermarkOn: boolValue(membership.watermark_on),
    },
    membership: {
      role: String(membership.role),
      clientId:
        membership.client_id == null ? null : numberValue(membership.client_id),
    },
  };
}

async function requireAuth(
  req: ResourceRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = await authFromRequest(req);
    if (!auth)
      return sendError(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    const path = req.path;
    if (
      auth.user.platformRole === "platformAdmin" &&
      !isPlatformAdminExceptionPath(path)
    )
      return sendError(
        res,
        403,
        "FORBIDDEN",
        "Platform administrators may use admin resources only."
      );
    req.koteResource = auth;
    next();
  } catch {
    sendError(
      res,
      503,
      "DATABASE_UNAVAILABLE",
      "Authentication is temporarily unavailable."
    );
  }
}
function requireRoles(...roles: string[]) {
  return (req: ResourceRequest, res: Response, next: NextFunction): void => {
    const auth = req.koteResource;
    if (
      !auth ||
      (auth.user.platformRole === "platformAdmin" &&
        !roles.includes("platformAdmin")) ||
      (!roles.includes(auth.membership.role) &&
        !(
          roles.includes("platformAdmin") &&
          auth.user.platformRole === "platformAdmin"
        ))
    )
      return sendError(
        res,
        403,
        "FORBIDDEN",
        "Your role cannot perform this action."
      );
    next();
  };
}
function requirePlatformAdmin(
  req: ResourceRequest,
  res: Response,
  next: NextFunction
): void {
  if (req.koteResource?.user.platformRole !== "platformAdmin")
    return sendError(
      res,
      403,
      "FORBIDDEN",
      "Platform administrator access is required."
    );
  next();
}
function isWrite(req: Request): boolean {
  return ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
}
function sameOrigin(req: Request): boolean {
  if (!isWrite(req) || !req.cookies?.kt_session) return true;
  return sameRequestOrigin(req);
}
function csrf(req: Request, res: Response, next: NextFunction): void {
  if (!sameOrigin(req))
    return sendError(
      res,
      403,
      "CSRF_REJECTED",
      "The request origin could not be verified."
    );
  next();
}
async function recentStepUp(req: ResourceRequest): Promise<boolean> {
  const token = req.cookies?.kt_session;
  if (!token) return false;
  const row = (
    await query(
      sql`SELECT id FROM kote_sessions WHERE token_hash=${hashToken(token)} AND step_up_until>CURRENT_TIMESTAMP LIMIT 1`
    )
  )[0];
  return Boolean(row);
}
async function scopedApp(
  auth: ResourceAuth,
  appId: number
): Promise<Row | undefined> {
  const rows =
    auth.membership.role === "clientViewer"
      ? await query(
          sql`SELECT * FROM kote_apps WHERE id=${appId} AND workspace_id=${auth.workspace.id} AND client_id=${auth.membership.clientId} LIMIT 1`
        )
      : await query(
          sql`SELECT * FROM kote_apps WHERE id=${appId} AND workspace_id=${auth.workspace.id} LIMIT 1`
        );
  return rows[0];
}
async function scopedScan(
  auth: ResourceAuth,
  scanId: number
): Promise<Row | undefined> {
  const rows = await query(
    sql`SELECT s.*,a.client_id FROM kote_scans s JOIN kote_apps a ON a.id=s.app_id WHERE s.id=${scanId} AND s.workspace_id=${auth.workspace.id} LIMIT 1`
  );
  if (
    !rows[0] ||
    (auth.membership.role === "clientViewer" &&
      numberValue(rows[0].client_id) !== auth.membership.clientId)
  )
    return undefined;
  return rows[0];
}
function appShape(row: Row): Row {
  return {
    id: numberValue(row.id),
    workspaceId: numberValue(row.workspace_id),
    clientId: row.client_id == null ? null : numberValue(row.client_id),
    name: row.name,
    origin: row.origin,
    scopePath: row.scope_path,
    platform: row.platform,
    platformConfidence: numberValue(row.platform_confidence),
    repoUrl: row.repo_url,
    tags: jsonValue(row.tags) ?? [],
    riskLevel: row.risk_level,
    lastScanId: row.last_scan_id == null ? null : numberValue(row.last_scan_id),
    verified: boolValue(row.verified),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function scanShape(row: Row): Row {
  return {
    id: numberValue(row.id),
    appId: numberValue(row.app_id),
    profile: row.profile,
    consents: jsonValue(row.consents),
    status: row.status,
    phase: row.phase,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    pages: numberValue(row.pages),
    requests: numberValue(row.requests),
    bytes: numberValue(row.bytes),
    error: row.error,
    createdAt: row.created_at,
    checkedRules: buildScanEvidence(row, jsonValue(row.checked_rules))
      .checkedRules,
    evidence: buildScanEvidence(row, jsonValue(row.checked_rules)),
  };
}
function redactForExport(value: unknown, key = ""): unknown {
  if (value == null) return value;
  const sensitive =
    /(password|token|secret|private.?key|authorization|api.?key|credential)/i.test(
      key
    );
  if (
    sensitive &&
    typeof value === "string" &&
    !value.includes("…") &&
    value.length > 8
  )
    return `${value.slice(0, 4)}…${value.slice(-4)}`;
  if (Array.isArray(value))
    return value.map(item => redactForExport(item, key));
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        redactForExport(v, k),
      ])
    );
  return value;
}
function findingShape(row: Row): Row {
  return {
    id: numberValue(row.id),
    appId: numberValue(row.app_id),
    scanId: numberValue(row.scan_id),
    ruleId: row.rule_id,
    title: row.title ?? row.rule_id,
    category: row.category,
    explanation: row.explanation_md,
    severity: row.severity,
    confidence: numberValue(row.confidence),
    fingerprint: row.fingerprint,
    location: redactForExport(jsonValue(row.location)),
    evidenceRedacted: redactForExport(jsonValue(row.evidence_redacted)),
    status: row.status,
    statusReason: row.status_reason,
    acceptedUntil: row.accepted_until,
    firstSeenScanId: numberValue(row.first_seen_scan_id),
    lastSeenScanId: numberValue(row.last_seen_scan_id),
    fixedScanId:
      row.fixed_scan_id == null ? null : numberValue(row.fixed_scan_id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
async function loadReport(
  auth: ResourceAuth,
  scanId: number
): Promise<{ scan: Row; app: Row; findings: Row[] } | null> {
  const scan = await scopedScan(auth, scanId);
  if (!scan) return null;
  const app = await scopedApp(auth, numberValue(scan.app_id));
  if (!app) return null;
  const findings = await query(
    sql`SELECT f.*,r.title,r.category,r.explanation_md FROM kote_findings f LEFT JOIN kote_rules r ON r.id=f.rule_id WHERE f.workspace_id=${auth.workspace.id} AND f.scan_id=${scanId} ORDER BY FIELD(f.severity,'Critical','High','Medium','Low','Info'),f.id`
  );
  return { scan, app, findings };
}
function reportPayload(report: { scan: Row; app: Row; findings: Row[] }): Row {
  return {
    scan: scanShape(report.scan),
    app: appShape(report.app),
    findings: report.findings.map(findingShape),
    whatWeChecked: buildScanEvidence(
      report.scan,
      jsonValue(report.scan.checked_rules)
    ).checkedRules,
    limitations: [
      "Automated checks cannot prove business logic or app safety.",
    ],
  };
}
async function findPublicReport(
  token: string,
  password?: string
): Promise<{
  report: { scan: Row; app: Row; findings: Row[] };
  link: Row;
} | null> {
  if (!/^[a-f0-9]{32,256}$/i.test(token)) return null;
  const link = (
    await query(
      sql`SELECT * FROM kote_share_links WHERE token_hash=${hashToken(token)} AND revoked_at IS NULL AND expires_at>CURRENT_TIMESTAMP LIMIT 1`
    )
  )[0];
  if (!link) return null;
  const passwordHash = link.password_hash;
  if (passwordHash) {
    if (typeof password !== "string" || password.length === 0) return null;
    const db = await getDb();
    if (!db) throw new Error("DATABASE_UNAVAILABLE");
    if (
      isSharePasswordLocked({
        lockedUntil: link.password_locked_until as Date | string | null,
      })
    )
      return null;
    const candidate = typeof password === "string" ? password : "";
    const matches = candidate
      ? await boundedBcryptCompare(candidate, String(passwordHash))
      : false;
    const accepted = await db.transaction(async tx => {
      const current = rowsOf(
        await tx.execute(
          sql`SELECT password_hash,password_failed_attempts,password_window_started_at,password_locked_until FROM kote_share_links WHERE id=${numberValue(link.id)} AND revoked_at IS NULL AND expires_at>CURRENT_TIMESTAMP LIMIT 1 FOR UPDATE`
        )
      )[0];
      if (
        !current ||
        !current.password_hash ||
        isSharePasswordLocked({
          lockedUntil: current.password_locked_until as Date | string | null,
        })
      )
        return false;
      if (matches) {
        await tx.execute(
          sql`UPDATE kote_share_links SET password_failed_attempts=0,password_window_started_at=NULL,password_locked_until=NULL WHERE id=${numberValue(link.id)}`
        );
        return true;
      }
      const next = nextSharePasswordState({
        failedAttempts: numberValue(current.password_failed_attempts),
        windowStartedAt: current.password_window_started_at as
          | Date
          | string
          | null,
        lockedUntil: current.password_locked_until as Date | string | null,
      });
      await tx.execute(
        sql`UPDATE kote_share_links SET password_failed_attempts=${next.failedAttempts},password_window_started_at=${next.windowStartedAt},password_locked_until=${next.lockedUntil} WHERE id=${numberValue(link.id)}`
      );
      return false;
    });
    if (!accepted) return null;
  }
  let scanId = link.scan_id == null ? null : numberValue(link.scan_id);
  if (!scanId && link.app_id != null) {
    const scan = (
      await query(
        sql`SELECT id FROM kote_scans WHERE workspace_id=${numberValue(link.workspace_id)} AND app_id=${numberValue(link.app_id)} ORDER BY created_at DESC LIMIT 1`
      )
    )[0];
    scanId = scan ? numberValue(scan.id) : null;
  }
  if (!scanId) return null;
  const auth: ResourceAuth = {
    user: { id: 0, email: "", name: "", platformRole: "user" },
    workspace: {
      id: numberValue(link.workspace_id),
      name: "",
      plan: "",
      agency: false,
      watermarkOn: true,
    },
    membership: { role: "owner", clientId: null },
  };
  const report = await loadReport(auth, scanId);
  return report ? { report, link } : null;
}
async function reportByPublicToken(req: Request, res: Response): Promise<void> {
  const token = String(req.params.token ?? "");
  const password = req.get("x-share-password");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  let result: Awaited<ReturnType<typeof findPublicReport>>;
  try {
    result = await findPublicReport(token, password);
  } catch {
    return sendError(
      res,
      503,
      "UNAVAILABLE",
      "This report is temporarily unavailable."
    );
  }
  if (!result)
    return sendError(
      res,
      404,
      "NOT_FOUND",
      "This report link is invalid, expired, revoked, or password protected."
    );
  res.json({
    shared: true,
    expiresAt: result.link.expires_at,
    scope: result.link.scope,
    ...reportPayload(result.report),
  });
}

function publicResourceRouter(): Router {
  const router = Router();
  router.get("/badge/:slug.svg", async (req, res) => {
    await sendBadgeSvg(req, res);
  });
  return router;
}
export function registerPublicResourceRoutes(app: Express): void {
  app.use(publicResourceRouter());
}

async function badgeRow(slug: string): Promise<Row | undefined> {
  const rows = await query(
    sql`SELECT b.*,a.name AS app_name,a.risk_level,a.last_scan_id,a.workspace_id FROM kote_badges b JOIN kote_apps a ON a.id=b.app_id AND a.workspace_id=b.workspace_id WHERE b.slug=${slug} LIMIT 1`
  );
  return rows[0];
}
async function badgeSummary(slug: string): Promise<Row | null> {
  const badge = await badgeRow(slug);
  if (!badge) return null;
  const scan =
    badge.last_scan_id == null
      ? undefined
      : (
          await query(
            sql`SELECT * FROM kote_scans WHERE id=${numberValue(badge.last_scan_id)} AND workspace_id=${numberValue(badge.workspace_id)} LIMIT 1`
          )
        )[0];
  const counts = await query(
    sql`SELECT severity,COUNT(*) AS count FROM kote_findings WHERE workspace_id=${numberValue(badge.workspace_id)} AND app_id=${numberValue(badge.app_id)} AND status IN ('open','reopened') AND id=(SELECT MAX(latest.id) FROM kote_findings latest WHERE latest.workspace_id=kote_findings.workspace_id AND latest.app_id=kote_findings.app_id AND latest.fingerprint=kote_findings.fingerprint) AND NOT EXISTS (SELECT 1 FROM kote_scans ss WHERE ss.id=kote_findings.scan_id AND JSON_EXTRACT(ss.consents,'$.seededHistory')=true AND JSON_EXTRACT(ss.consents,'$.demo')=true AND JSON_UNQUOTE(JSON_EXTRACT(ss.consents,'$.seedMarker')) REGEXP '^seeded-history-v1(-workspace-[12])?$') GROUP BY severity`
  );
  const highRisk = counts.some(
    row =>
      ["Critical", "High"].includes(String(row.severity)) &&
      numberValue(row.count) > 0
  );
  const scanEvidence = buildScanEvidence(scan, jsonValue(scan?.checked_rules));
  const lastCheckedAt = scanEvidence.executed
    ? (scan?.finished_at ?? null)
    : null;
  const checkedTime = lastCheckedAt
    ? new Date(String(lastCheckedAt)).getTime()
    : NaN;
  const stale =
    !Number.isFinite(checkedTime) ||
    Date.now() - checkedTime > 30 * 24 * 60 * 60 * 1000;
  const state = stale ? "stale" : highRisk ? "issues" : "checked";
  const statement = !lastCheckedAt
    ? "No scan recorded"
    : stale
      ? "Check older than 30 days"
      : highRisk
        ? "High-risk issues open"
        : "No high-risk issues open";
  await execute(
    sql`UPDATE kote_badges SET state=${state},last_rendered_at=CURRENT_TIMESTAMP WHERE id=${numberValue(badge.id)}`
  );
  return {
    slug,
    appId: numberValue(badge.app_id),
    appName: badge.app_name,
    state,
    lastCheckedAt,
    openFindings: Object.fromEntries(
      counts.map(row => [String(row.severity), numberValue(row.count)])
    ),
    statement,
  };
}
async function sendBadgeSvg(req: Request, res: Response): Promise<void> {
  const summary = await badgeSummary(String(req.params.slug));
  if (!summary) {
    res.status(404).type("text/plain").send("Badge not found");
    return;
  }
  const date = summary.lastCheckedAt
    ? new Date(String(summary.lastCheckedAt)).toISOString().slice(0, 10)
    : "not dated";
  const label = escapeHtml(`Checked by Kote · ${summary.statement} · ${date}`);
  const width = Math.max(260, label.length * 7.1 + 24);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(width)}" height="32" role="img" aria-label="${label}"><rect width="100%" height="32" rx="6" fill="#15171A"/><text x="12" y="21" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="12">${label}</text></svg>`;
  res
    .set("Cache-Control", "public, max-age=300")
    .type("image/svg+xml")
    .send(svg);
}
async function sendCheckedPage(req: Request, res: Response): Promise<void> {
  const summary = await badgeSummary(String(req.params.slug));
  if (!summary) {
    res.status(404).type("text/plain").send("Badge not found");
    return;
  }
  res
    .type("html")
    .send(
      `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(summary.appName)} · Checked with Kote</title></head><body style="max-width:680px;margin:48px auto;padding:0 20px;color:#15171A"><h1>${escapeHtml(summary.appName)}</h1><p>${escapeHtml(summary.statement)}</p><p>Last checked: ${escapeHtml(summary.lastCheckedAt ? new Date(String(summary.lastCheckedAt)).toISOString() : "Not yet")}</p><p>Open findings: ${escapeHtml(JSON.stringify(summary.openFindings))}</p><footer style="margin-top:48px;color:#5E6166;font-size:13px">Checked with Kote · ${escapeHtml(CREDIT.line)}</footer></body></html>`
    );
}

async function inviteAccept(
  req: ResourceRequest,
  res: Response
): Promise<void> {
  const parsed = inviteAcceptSchema.safeParse(req.body);
  if (
    !parsed.success ||
    [
      "password123",
      "demo@12345",
      "demo123456",
      "qwerty1234",
      "1234567890",
    ].includes(parsed.data?.password.toLowerCase() ?? "")
  )
    return sendError(
      res,
      400,
      "VALIDATION_ERROR",
      "Use a unique password with at least 10 characters, a letter, and a digit."
    );
  const { token, password, name = "" } = parsed.data;
  const db = await getDb();
  if (!db)
    return sendError(
      res,
      503,
      "DATABASE_UNAVAILABLE",
      "The database is temporarily unavailable."
    );
  type AcceptedInvite = {
    userId: number;
    workspaceId: number;
    role: string;
    clientId: number | null;
    email: string;
    name: string;
  };
  const acceptedBox: { value: AcceptedInvite | null } = { value: null };
  await db.transaction(async tx => {
    const tokenRows = rowsOf(
      await tx.execute(
        sql`SELECT * FROM kote_password_tokens WHERE token_hash=${hashToken(token)} AND kind='invite' AND used_at IS NULL AND expires_at>CURRENT_TIMESTAMP LIMIT 1 FOR UPDATE`
      )
    );
    const invite = tokenRows[0];
    if (!invite) return;
    const email = String(invite.email ?? "").toLowerCase();
    const existing = rowsOf(
      await tx.execute(
        sql`SELECT id FROM kote_users WHERE email=${email} LIMIT 1`
      )
    )[0];
    if (existing) return;
    const accountName = name || email.split("@")[0];
    const passwordHash = await bcrypt.hash(password, 12);
    await tx.execute(
      sql`INSERT INTO kote_users (email,name,password_hash,platform_role) VALUES (${email},${accountName},${passwordHash},'user')`
    );
    const userRows = rowsOf(
      await tx.execute(
        sql`SELECT id FROM kote_users WHERE email=${email} LIMIT 1`
      )
    );
    const userId = numberValue(userRows[0]?.id);
    const workspaceId = numberValue(invite.workspace_id);
    const role = String(invite.invite_role ?? "clientViewer");
    const clientId =
      invite.invite_client_id == null
        ? null
        : numberValue(invite.invite_client_id);
    await tx.execute(
      sql`INSERT INTO kote_memberships (workspace_id,user_id,role,client_id) VALUES (${workspaceId},${userId},${role},${clientId})`
    );
    await tx.execute(
      sql`UPDATE kote_password_tokens SET used_at=CURRENT_TIMESTAMP WHERE id=${numberValue(invite.id)} AND used_at IS NULL`
    );
    acceptedBox.value = {
      userId,
      workspaceId,
      role,
      clientId,
      email,
      name: accountName,
    };
  });
  const accepted = acceptedBox.value;
  if (!accepted)
    return sendError(
      res,
      400,
      "TOKEN_INVALID",
      "This invitation is invalid, expired, already used, or the email already has an account."
    );
  const sessionToken = newToken();
  await execute(
    sql`INSERT INTO kote_sessions (user_id,token_hash,expires_at) VALUES (${accepted.userId},${hashToken(sessionToken)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR))`
  );
  res.cookie("kt_session", sessionToken, {
    httpOnly: true,
    secure: req.get("x-forwarded-proto") === "https" || req.secure,
    sameSite:
      req.get("x-forwarded-proto") === "https" || req.secure ? "none" : "lax",
    maxAge: 12 * 60 * 60 * 1000,
    path: "/",
  });
  const workspace = (
    await query(
      sql`SELECT * FROM kote_workspaces WHERE id=${accepted.workspaceId} LIMIT 1`
    )
  )[0];
  res.status(201).json({
    user: {
      id: accepted.userId,
      email: accepted.email,
      name: accepted.name,
      role: accepted.role,
      theme: "light",
    },
    workspace: {
      id: accepted.workspaceId,
      name: workspace?.name,
      plan: workspace?.plan,
      agency: boolValue(workspace?.agency),
      watermarkOn: boolValue(workspace?.watermark_on),
    },
  });
}

async function issueClientInvite(
  req: ResourceRequest,
  res: Response
): Promise<void> {
  const clientId = idSchema(req.params.id);
  const parsed = inviteIssueSchema.safeParse(req.body);
  if (!clientId || !parsed.success)
    return sendError(
      res,
      400,
      "VALIDATION_ERROR",
      "Enter a valid client viewer email."
    );
  const email = parsed.data.email.toLowerCase();
  const auth = req.koteResource!;
  const client = (
    await query(
      sql`SELECT id,name FROM kote_clients WHERE id=${clientId} AND workspace_id=${auth.workspace.id} LIMIT 1`
    )
  )[0];
  if (!client) return sendError(res, 404, "NOT_FOUND", "Client not found.");
  const token = newToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  let outboxPayload: ReturnType<typeof encryptCapabilityPayload>;
  try {
    outboxPayload = encryptCapabilityPayload(
      {
        email,
        role: "clientViewer",
        clientId,
        clientName: client.name,
        invitePath: `/invite/${token}`,
        credit: CREDIT.line,
        delivery: "simulated",
      },
      {
        kind: "workspace.invite",
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
      }
    );
  } catch {
    return sendError(
      res,
      503,
      "OUTBOX_UNAVAILABLE",
      "Invitation delivery is temporarily unavailable."
    );
  }
  await execute(
    sql`INSERT INTO kote_password_tokens (user_id,kind,token_hash,expires_at,workspace_id,email,invite_role,invite_client_id) VALUES (${auth.user.id},'invite',${hashToken(token)},${expiresAt},${auth.workspace.id},${email},'clientViewer',${clientId})`
  );
  await execute(
    sql`INSERT INTO kote_outbox (workspace_id,user_id,kind,recipient,payload,status) VALUES (${auth.workspace.id},${auth.user.id},'workspace.invite',${email},${JSON.stringify(outboxPayload)},'queued')`
  );
  res.status(201).json({
    invite: {
      email,
      clientId,
      role: "clientViewer",
      expiresAt: expiresAt.toISOString(),
    },
    ...(process.env.DEMO_MODE === "true"
      ? {
          demoLink: `/invite/${token}`,
          demoLinkLabel: "Demo mode: this link would be emailed.",
        }
      : {}),
  });
}

async function renderPdf(report: {
  scan: Row;
  app: Row;
  findings: Row[];
}): Promise<Buffer> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    const tokenCss = (
      await readFile(
        path.resolve(process.cwd(), "client/src/styles/tokens.css"),
        "utf8"
      )
    ).replace(/<\/style/gi, "<\\/style");
    const findings = report.findings
      .map(
        finding =>
          `<article style="break-inside:avoid;border-top:1px solid var(--line);padding:var(--s12) 0"><h2 style="font-size:var(--h3);margin:0 0 var(--s4)">${escapeHtml(finding.title ?? finding.rule_id)}</h2><p style="margin:0 0 var(--s4)"><strong>${escapeHtml(finding.severity)}</strong> · ${escapeHtml(finding.rule_id)}</p><p style="margin:0">${escapeHtml(finding.explanation_md ?? "")}</p></article>`
      )
      .join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${tokenCss}@page{size:A4;margin:20mm}body{font-family:var(--font-sans);color:var(--ink);background:var(--surface);font-size:var(--body-sm)}h1{font-size:var(--h1);margin:0 0 var(--s4)}h2{font-size:var(--h3)}header{border-bottom:2px solid var(--primary);margin-bottom:var(--s20);padding-bottom:var(--s12)}.muted{color:var(--ink-2)}.footer{margin-top:var(--s24);padding-top:var(--s8);border-top:1px solid var(--line);color:var(--ink-2);font-size:var(--label)}</style></head><body><header><h1>${escapeHtml(report.app.name)} security report</h1><div class="muted">Scan ${numberValue(report.scan.id)} · ${escapeHtml(report.scan.finished_at ? new Date(String(report.scan.finished_at)).toISOString() : "In progress")}</div></header><p>Risk level: <strong>${escapeHtml(report.app.risk_level)}</strong></p><h2>Findings</h2>${findings || "<p>No findings were recorded for this scan.</p>"}<p class="footer">Checked with Kote · ${escapeHtml(CREDIT.line)}</p></body></html>`;
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    return await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "20mm", right: "20mm", bottom: "20mm", left: "20mm" },
    });
  } finally {
    await browser.close();
  }
}

export function mountResourceRoutes(router: Router): Router {
  router.use(csrf);
  router.get(
    "/apps/:appId/demo-test-accounts",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      const appId = idSchema(req.params.appId);
      if (!appId)
        return sendError(res, 400, "VALIDATION_ERROR", "Choose a valid app.");
      const app = await scopedApp(req.koteResource!, appId);
      if (!app || app.demo_key !== "chai-corner")
        return sendError(
          res,
          404,
          "NOT_FOUND",
          "No fictional account pair is available for this app."
        );
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before loading demo test accounts."
        );
      res.json({
        fictional: true,
        accounts: [
          {
            label: "Account A",
            username: "asha@chai.demo",
            password: "Test@12345",
          },
          {
            label: "Account B",
            username: "ravi@chai.demo",
            password: "Test@12345",
          },
        ],
      });
    }
  );

  router.get("/r/:token", async (req, res) => {
    await reportByPublicToken(req, res);
  });
  router.get("/badge/:slug.svg", async (req, res) => {
    await sendBadgeSvg(req, res);
  });
  router.get("/checked/:slug", async (req, res) => {
    await sendCheckedPage(req, res);
  });
  router.get("/settings", requireAuth, async (req: ResourceRequest, res) => {
    const auth = req.koteResource!;
    const workspace = (
      await query(
        sql`SELECT * FROM kote_workspaces WHERE id=${auth.workspace.id} LIMIT 1`
      )
    )[0];
    const setting = (
      await query(
        sql`SELECT * FROM kote_workspace_settings WHERE workspace_id=${auth.workspace.id} LIMIT 1`
      )
    )[0];
    res.json({
      workspace: {
        id: numberValue(workspace?.id),
        name: workspace?.name,
        plan: workspace?.plan,
        agency: boolValue(workspace?.agency),
        watermarkOn: boolValue(workspace?.watermark_on),
      },
      retentionDays: numberValue(setting?.retention_days, 90),
      notifications: jsonValue(setting?.notifications) ?? {},
    });
  });
  router.patch(
    "/settings",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res: Response) => {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Check workspace settings."
        );
      const {
        workspaceName: name,
        retentionDays: retention,
        notifications,
      } = parsed.data;
      if (name !== undefined)
        await execute(
          sql`UPDATE kote_workspaces SET name=${name} WHERE id=${req.koteResource!.workspace.id}`
        );
      if (retention !== undefined || notifications !== undefined)
        await execute(
          sql`INSERT INTO kote_workspace_settings (workspace_id,retention_days,notifications) VALUES (${req.koteResource!.workspace.id},${retention ?? 90},${notifications === undefined ? JSON.stringify({}) : JSON.stringify(notifications)}) ON DUPLICATE KEY UPDATE retention_days=COALESCE(${retention ?? null},retention_days),notifications=COALESCE(${notifications === undefined ? null : JSON.stringify(notifications)},notifications)`
        );
      const workspace = (
        await query(
          sql`SELECT * FROM kote_workspaces WHERE id=${req.koteResource!.workspace.id} LIMIT 1`
        )
      )[0];
      const setting = (
        await query(
          sql`SELECT * FROM kote_workspace_settings WHERE workspace_id=${req.koteResource!.workspace.id} LIMIT 1`
        )
      )[0];
      res.json({
        workspace: {
          id: numberValue(workspace?.id),
          name: workspace?.name,
          plan: workspace?.plan,
          agency: boolValue(workspace?.agency),
          watermarkOn: boolValue(workspace?.watermark_on),
        },
        retentionDays: numberValue(setting?.retention_days, 90),
        notifications: jsonValue(setting?.notifications) ?? {},
      });
    }
  );
  router.get("/activity", requireAuth, async (req: ResourceRequest, res) => {
    const auth = req.koteResource!;
    const rows =
      auth.membership.role === "clientViewer"
        ? await query(
            sql`SELECT al.* FROM kote_audit_log al LEFT JOIN kote_apps aa ON al.resource='app' AND al.resource_id=aa.id LEFT JOIN kote_scans ss ON al.resource='scan' AND al.resource_id=ss.id LEFT JOIN kote_apps sa ON sa.id=ss.app_id WHERE al.workspace_id=${auth.workspace.id} AND ((aa.client_id=${auth.membership.clientId}) OR (sa.client_id=${auth.membership.clientId})) ORDER BY al.created_at DESC LIMIT 100`
          )
        : await query(
            sql`SELECT * FROM kote_audit_log WHERE workspace_id=${auth.workspace.id} ORDER BY created_at DESC LIMIT 100`
          );
    res.json({
      activity: rows.map(row => ({
        id: numberValue(row.id),
        action: row.action,
        resource: row.resource,
        resourceId:
          row.resource_id == null ? null : numberValue(row.resource_id),
        meta: redactForExport(jsonValue(row.meta)),
        userId: row.user_id == null ? null : numberValue(row.user_id),
        createdAt: row.created_at,
      })),
      nextCursor: null,
    });
  });
  router.get("/fixes", requireAuth, async (req: ResourceRequest, res) => {
    const auth = req.koteResource!;
    const rows =
      auth.membership.role === "clientViewer"
        ? await query(
            sql`SELECT f.* FROM kote_fixes f JOIN kote_findings fi ON fi.id=f.finding_id JOIN kote_apps a ON a.id=fi.app_id WHERE f.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} ORDER BY f.created_at DESC LIMIT 100`
          )
        : await query(
            sql`SELECT * FROM kote_fixes WHERE workspace_id=${auth.workspace.id} ORDER BY created_at DESC LIMIT 100`
          );
    res.json({
      fixes: rows.map(row => ({
        ...row,
        id: numberValue(row.id),
        findingId: numberValue(row.finding_id),
        workspaceId: numberValue(row.workspace_id),
        createdBy: numberValue(row.created_by),
        simulated: boolValue(row.simulated),
        content: String(row.content),
      })),
      nextCursor: null,
    });
  });
  router.post(
    "/apps/:appId/test-accounts",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before adding test credentials."
        );
      const appId = idSchema(req.params.appId);
      const parsed = testAccountSchema.safeParse(req.body);
      if (!appId || !parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Check the test account fields."
        );
      if (!(await scopedApp(req.koteResource!, appId)))
        return sendError(res, 404, "NOT_FOUND", "App not found.");
      try {
        const encrypted = encryptSecret(
          parsed.data.password,
          req.koteResource!.workspace.id,
          appId
        );
        const deleteAfter = parsed.data.deleteAfter
          ? new Date(parsed.data.deleteAfter)
          : new Date(Date.now() + 24 * 60 * 60 * 1000);
        await execute(
          sql`INSERT INTO kote_test_accounts (workspace_id,app_id,label,username,password_ciphertext,password_iv,password_auth_tag,delete_after) VALUES (${req.koteResource!.workspace.id},${appId},${parsed.data.label},${parsed.data.username},${encrypted.ciphertext},${encrypted.iv},${encrypted.authTag},${deleteAfter})`
        );
        const row = (
          await query(
            sql`SELECT id,label,username,delete_after,created_at FROM kote_test_accounts WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} ORDER BY id DESC LIMIT 1`
          )
        )[0];
        res.status(201).json({
          testAccount: {
            id: numberValue(row?.id),
            appId,
            label: row?.label,
            username: row?.username,
            deleteAfter: row?.delete_after,
            createdAt: row?.created_at,
          },
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("MASTER_KEY"))
          return sendError(
            res,
            503,
            "ENCRYPTION_UNAVAILABLE",
            "Encrypted credential storage is not configured."
          );
        throw error;
      }
    }
  );
  router.get(
    "/apps/:appId/test-accounts",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      const appId = idSchema(req.params.appId);
      if (!appId)
        return sendError(res, 400, "VALIDATION_ERROR", "App id is invalid.");
      if (!(await scopedApp(req.koteResource!, appId)))
        return sendError(res, 404, "NOT_FOUND", "App not found.");
      await purgeScanInputs(req.koteResource!.workspace.id, appId, true);
      const rows = await query(
        sql`SELECT id,label,username,delete_after,created_at FROM kote_test_accounts WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} ORDER BY id`
      );
      res.json({
        testAccounts: rows.map(row => ({
          id: numberValue(row.id),
          appId,
          label: row.label,
          username: row.username,
          deleteAfter: row.delete_after,
          createdAt: row.created_at,
        })),
      });
    }
  );
  router.delete(
    "/apps/:appId/test-accounts",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before deleting test credentials."
        );
      const appId = idSchema(req.params.appId);
      if (!appId)
        return sendError(res, 400, "VALIDATION_ERROR", "App id is invalid.");
      if (!(await scopedApp(req.koteResource!, appId)))
        return sendError(res, 404, "NOT_FOUND", "App not found.");

      // Count-only inspection keeps this reset endpoint from reading back any
      // credential material while making repeated clears safely idempotent.
      const countRows = await query(
        sql`SELECT COUNT(*) AS count FROM kote_test_accounts WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId}`
      );
      const deletedCount = numberValue(countRows[0]?.count);
      await execute(
        sql`DELETE FROM kote_test_accounts WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId}`
      );
      await execute(
        sql`INSERT INTO kote_audit_log (workspace_id,user_id,action,resource,resource_id,meta) VALUES (${req.koteResource!.workspace.id},${req.koteResource!.user.id},'test_accounts.cleared','app',${appId},JSON_OBJECT('deletedCount',${deletedCount}))`
      );
      res.json({ success: true });
    }
  );
  router.delete(
    "/apps/:appId/test-accounts/:id",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before deleting test credentials."
        );
      const appId = idSchema(req.params.appId);
      const accountId = idSchema(req.params.id);
      if (!appId || !accountId)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Account id is invalid."
        );
      const result = await query(
        sql`SELECT id FROM kote_test_accounts WHERE id=${accountId} AND workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} LIMIT 1`
      );
      if (!result[0])
        return sendError(res, 404, "NOT_FOUND", "Test account not found.");
      await execute(
        sql`DELETE FROM kote_test_accounts WHERE id=${accountId} AND workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId}`
      );
      res.json({ success: true });
    }
  );
  router.post(
    "/apps/:appId/policy-exports",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before adding a policy export."
        );
      const appId = idSchema(req.params.appId);
      const parsed = policyExportSchema.safeParse(req.body);
      if (!appId || !parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Check the policy export fields."
        );
      if (!(await scopedApp(req.koteResource!, appId)))
        return sendError(res, 404, "NOT_FOUND", "App not found.");
      try {
        const encrypted = encryptSecret(
          JSON.stringify(parsed.data.policy),
          req.koteResource!.workspace.id,
          appId
        );
        const deleteAfter = parsed.data.deleteAfter
          ? new Date(parsed.data.deleteAfter)
          : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        await execute(
          sql`INSERT INTO kote_policy_exports (workspace_id,app_id,uploaded_by,policy_ciphertext,policy_iv,policy_auth_tag,delete_after) VALUES (${req.koteResource!.workspace.id},${appId},${req.koteResource!.user.id},${encrypted.ciphertext},${encrypted.iv},${encrypted.authTag},${deleteAfter})`
        );
        const row = (
          await query(
            sql`SELECT id,delete_after,created_at FROM kote_policy_exports WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} ORDER BY id DESC LIMIT 1`
          )
        )[0];
        res.status(201).json({
          policyExport: {
            id: numberValue(row?.id),
            appId,
            deleteAfter: row?.delete_after,
            createdAt: row?.created_at,
          },
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("MASTER_KEY"))
          return sendError(
            res,
            503,
            "ENCRYPTION_UNAVAILABLE",
            "Encrypted policy storage is not configured."
          );
        throw error;
      }
    }
  );
  router.get(
    "/apps/:appId/policy-exports",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      const appId = idSchema(req.params.appId);
      if (!appId)
        return sendError(res, 400, "VALIDATION_ERROR", "App id is invalid.");
      if (!(await scopedApp(req.koteResource!, appId)))
        return sendError(res, 404, "NOT_FOUND", "App not found.");
      await purgeScanInputs(req.koteResource!.workspace.id, appId, true);
      const rows = await query(
        sql`SELECT id,delete_after,created_at FROM kote_policy_exports WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} ORDER BY id DESC`
      );
      res.json({
        policyExports: rows.map(row => ({
          id: numberValue(row.id),
          appId,
          deleteAfter: row.delete_after,
          createdAt: row.created_at,
        })),
      });
    }
  );
  router.delete(
    "/apps/:appId/policy-exports/:id",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before deleting policy exports."
        );
      const appId = idSchema(req.params.appId);
      const exportId = idSchema(req.params.id);
      if (!appId || !exportId)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Policy export id is invalid."
        );
      const result = await query(
        sql`SELECT id FROM kote_policy_exports WHERE id=${exportId} AND workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} LIMIT 1`
      );
      if (!result[0])
        return sendError(res, 404, "NOT_FOUND", "Policy export not found.");
      await execute(
        sql`DELETE FROM kote_policy_exports WHERE id=${exportId} AND workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId}`
      );
      res.json({ success: true });
    }
  );
  router.post(
    "/clients/:id/invites",
    requireAuth,
    requireRoles("owner", "admin"),
    issueClientInvite
  );
  router.post("/auth/inviteaccept", inviteAccept);
  router.post("/auth/invite-accept", inviteAccept);
  router.get(
    "/outbox",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT id,workspace_id,user_id,kind,recipient,status,sent_at,created_at FROM kote_outbox ORDER BY created_at DESC LIMIT 200`
      );
      res.json({
        outbox: rows.map(row => ({
          ...row,
          id: numberValue(row.id),
          workspaceId:
            row.workspace_id == null ? null : numberValue(row.workspace_id),
          userId: row.user_id == null ? null : numberValue(row.user_id),
        })),
      });
    }
  );

  router.patch(
    "/monitors/:id",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      const monitorId = idSchema(req.params.id);
      if (!monitorId)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Monitor id is invalid."
        );
      const monitor = (
        await query(
          sql`SELECT m.* FROM kote_monitors m JOIN kote_apps a ON a.id=m.app_id WHERE m.id=${monitorId} AND m.workspace_id=${req.koteResource!.workspace.id} ${req.koteResource!.membership.role === "clientViewer" ? sql`AND a.client_id=${req.koteResource!.membership.clientId}` : sql``} LIMIT 1`
        )
      )[0];
      if (!monitor)
        return sendError(res, 404, "NOT_FOUND", "Monitor not found.");
      const parsed = monitorPatchSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(res, 400, "VALIDATION_ERROR", "Check monitor fields.");
      const { cadence, enabled, checks } = parsed.data;
      await execute(
        sql`UPDATE kote_monitors SET cadence=COALESCE(${cadence ?? null},cadence),enabled=COALESCE(${enabled ?? null},enabled),checks=COALESCE(${checks === undefined ? null : JSON.stringify(checks)},checks),next_run_at=CASE WHEN ${enabled === false} THEN NULL ELSE next_run_at END WHERE id=${monitorId} AND workspace_id=${req.koteResource!.workspace.id}`
      );
      res.json({
        monitor: (
          await query(
            sql`SELECT * FROM kote_monitors WHERE id=${monitorId} LIMIT 1`
          )
        )[0],
      });
    }
  );
  router.post(
    "/monitors/:id/run",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      const monitorId = idSchema(req.params.id);
      if (!monitorId)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Monitor id is invalid."
        );
      const monitor = (
        await query(
          sql`SELECT * FROM kote_monitors WHERE id=${monitorId} AND workspace_id=${req.koteResource!.workspace.id} AND enabled=true LIMIT 1`
        )
      )[0];
      if (!monitor)
        return sendError(res, 404, "NOT_FOUND", "Monitor not found.");
      const app = await scopedApp(
        req.koteResource!,
        numberValue(monitor.app_id)
      );
      if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
      const last = (
        await query(
          sql`SELECT profile,consents FROM kote_scans WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${numberValue(monitor.app_id)} AND status='completed' ORDER BY id DESC LIMIT 1`
        )
      )[0];
      const policy = sourceScanPolicy(last ?? {});
      const allowed =
        (policy.profile !== "full" ||
          (policy.consents.supabase === true &&
            policy.consents.twoAccount === true)) &&
        (policy.profile !== "supabase" || policy.consents.supabase === true) &&
        (policy.profile !== "two-account" ||
          policy.consents.twoAccount === true);
      if (!allowed)
        return sendError(
          res,
          409,
          "CONSENT_REQUIRED",
          "Restore the optional scan consent before running this monitor."
        );
      const inputs = await checkTargetedRecheckInputs(
        req.koteResource!.workspace.id,
        numberValue(monitor.app_id),
        policy.profile,
        ""
      );
      if (!inputs.ready) return sendError(res, 409, inputs.code, inputs.reason);
      const queued = await createQueuedScan({
        workspaceId: req.koteResource!.workspace.id,
        appId: numberValue(monitor.app_id),
        profile: policy.profile,
        consents: policy.consents,
      });
      res.status(202).json({
        monitor,
        scan: scanShape(queued.scan),
        scanId: numberValue(queued.scan.id),
        job: {
          id: queued.job.id,
          kind: queued.job.kind,
          status: queued.job.status,
          payload: queued.job.payload,
        },
      });
    }
  );
  router.post(
    "/alerts/:id/read",
    requireAuth,
    async (req: ResourceRequest, res) => {
      const alertId = idSchema(req.params.id);
      if (!alertId)
        return sendError(res, 400, "VALIDATION_ERROR", "Alert id is invalid.");
      const row = (
        await query(
          sql`SELECT al.* FROM kote_alerts al JOIN kote_apps a ON a.id=al.app_id WHERE al.id=${alertId} AND al.workspace_id=${req.koteResource!.workspace.id} ${req.koteResource!.membership.role === "clientViewer" ? sql`AND a.client_id=${req.koteResource!.membership.clientId}` : sql``} LIMIT 1`
        )
      )[0];
      if (!row) return sendError(res, 404, "NOT_FOUND", "Alert not found.");
      await execute(
        sql`UPDATE kote_alerts SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP) WHERE id=${alertId} AND workspace_id=${req.koteResource!.workspace.id}`
      );
      res.json({
        alert: {
          ...row,
          id: numberValue(row.id),
          appId: numberValue(row.app_id),
          payload: jsonValue(row.payload),
          readAt: row.read_at ?? new Date().toISOString(),
        },
      });
    }
  );

  const compareHandler = async (
    req: ResourceRequest,
    res: Response
  ): Promise<void> => {
    const parsed = compareQuerySchema.safeParse({
      appId: req.params.appId ?? req.query.appId,
      fromScanId: req.query.fromScanId,
      toScanId: req.query.toScanId,
    });
    if (!parsed.success)
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "appId, fromScanId, and toScanId are required."
      );
    const {
      appId: queryAppId,
      fromScanId: fromId,
      toScanId: toId,
    } = parsed.data;
    const appId = queryAppId;
    if (!appId)
      return sendError(res, 400, "VALIDATION_ERROR", "appId is required.");
    const app = await scopedApp(req.koteResource!, appId);
    if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
    const scans = await query(
      sql`SELECT * FROM kote_scans WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} AND id IN (${fromId},${toId})`
    );
    if (scans.length !== 2)
      return sendError(
        res,
        404,
        "NOT_FOUND",
        "Both scans must belong to this app."
      );
    const [before, after] = await Promise.all([
      query(
        sql`SELECT fingerprint,rule_id,severity,status,location FROM kote_findings WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} AND scan_id=${fromId}`
      ),
      query(
        sql`SELECT fingerprint,rule_id,severity,status,location FROM kote_findings WHERE workspace_id=${req.koteResource!.workspace.id} AND app_id=${appId} AND scan_id=${toId}`
      ),
    ]);
    const beforeMap = new Map(
      before.map(row => [String(row.fingerprint), row])
    );
    const afterMap = new Map(after.map(row => [String(row.fingerprint), row]));
    const changes = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].map(
      fingerprint => {
        const oldRow = beforeMap.get(fingerprint);
        const newRow = afterMap.get(fingerprint);
        const change = !oldRow
          ? "new"
          : !newRow
            ? "fixed"
            : String(newRow.status) === "reopened"
              ? "reopened"
              : "unchanged";
        return {
          fingerprint,
          change,
          before: oldRow
            ? {
                ruleId: oldRow.rule_id,
                severity: oldRow.severity,
                status: oldRow.status,
                location: redactForExport(jsonValue(oldRow.location)),
              }
            : null,
          after: newRow
            ? {
                ruleId: newRow.rule_id,
                severity: newRow.severity,
                status: newRow.status,
                location: redactForExport(jsonValue(newRow.location)),
              }
            : null,
        };
      }
    );
    res.json({
      app: appShape(app),
      from: scanShape(scans.find(row => numberValue(row.id) === fromId)!),
      to: scanShape(scans.find(row => numberValue(row.id) === toId)!),
      changes,
    });
  };
  router.get("/apps/:appId/compare", requireAuth, compareHandler);
  router.get("/compare", requireAuth, compareHandler);

  const reportJson = async (
    req: ResourceRequest,
    res: Response
  ): Promise<void> => {
    const scanId = idSchema(req.params.scanId ?? req.params.id);
    if (!scanId)
      return sendError(res, 400, "VALIDATION_ERROR", "Scan id is invalid.");
    const report = await loadReport(req.koteResource!, scanId);
    if (!report) return sendError(res, 404, "NOT_FOUND", "Report not found.");
    res.json(reportPayload(report));
  };
  router.get("/reports/:scanId.json", requireAuth, reportJson);
  router.get(
    "/reports/:scanId.csv",
    requireAuth,
    async (req: ResourceRequest, res) => {
      const scanId = idSchema(req.params.scanId);
      if (!scanId)
        return sendError(res, 400, "VALIDATION_ERROR", "Scan id is invalid.");
      const report = await loadReport(req.koteResource!, scanId);
      if (!report) return sendError(res, 404, "NOT_FOUND", "Report not found.");
      const header = [
        "findingId",
        "ruleId",
        "title",
        "severity",
        "confidence",
        "status",
        "location",
        "explanation",
      ];
      const lines = [
        header.map(escapeCsv).join(","),
        ...report.findings.map(row =>
          [
            row.id,
            row.rule_id,
            row.title,
            row.severity,
            row.confidence,
            row.status,
            JSON.stringify(redactForExport(jsonValue(row.location))),
            row.explanation_md,
          ]
            .map(escapeCsv)
            .join(",")
        ),
      ];
      res
        .type("text/csv")
        .attachment(`kote-scan-${scanId}.csv`)
        .send(lines.join("\n"));
    }
  );
  router.get(
    "/reports/:scanId.sarif",
    requireAuth,
    async (req: ResourceRequest, res) => {
      const scanId = idSchema(req.params.scanId);
      if (!scanId)
        return sendError(res, 400, "VALIDATION_ERROR", "Scan id is invalid.");
      const report = await loadReport(req.koteResource!, scanId);
      if (!report) return sendError(res, 404, "NOT_FOUND", "Report not found.");
      const sarif = {
        version: "2.1.0",
        $schema: "https://json.schemastore.org/sarif-2.1.0.json",
        runs: [
          {
            tool: {
              driver: {
                name: "Kote",
                version: "1.0",
                rules: report.findings.map(row => ({
                  id: String(row.rule_id),
                  name: String(row.title ?? row.rule_id),
                  shortDescription: { text: String(row.explanation_md ?? "") },
                })),
              },
            },
            results: report.findings.map(row => ({
              ruleId: String(row.rule_id),
              level:
                String(row.severity).toLowerCase() === "critical" ||
                String(row.severity).toLowerCase() === "high"
                  ? "error"
                  : "warning",
              message: {
                text: String(row.explanation_md ?? row.title ?? row.rule_id),
              },
              locations: [
                {
                  physicalLocation: {
                    artifactLocation: {
                      uri: String(
                        (jsonValue(row.location) as Row | null)?.path ??
                          "unknown"
                      ),
                    },
                    region: {
                      startLine: numberValue(
                        (jsonValue(row.location) as Row | null)?.line,
                        1
                      ),
                    },
                  },
                },
              ],
            })),
          },
        ],
      };
      res
        .type("application/sarif+json")
        .attachment(`kote-scan-${scanId}.sarif`)
        .send(JSON.stringify(sarif));
    }
  );
  router.get(
    "/reports/:scanId.pdf",
    requireAuth,
    async (req: ResourceRequest, res) => {
      const scanId = idSchema(req.params.scanId);
      if (!scanId)
        return sendError(res, 400, "VALIDATION_ERROR", "Scan id is invalid.");
      const report = await loadReport(req.koteResource!, scanId);
      if (!report) return sendError(res, 404, "NOT_FOUND", "Report not found.");
      try {
        const pdf = await renderPdf(report);
        res
          .type("application/pdf")
          .attachment(`kote-scan-${scanId}.pdf`)
          .send(pdf);
      } catch {
        sendError(
          res,
          501,
          "PDF_UNAVAILABLE",
          "PDF rendering is unavailable on this server."
        );
      }
    }
  );

  router.get("/share-links", requireAuth, async (req: ResourceRequest, res) => {
    const auth = req.koteResource!;
    const rows =
      auth.membership.role === "clientViewer"
        ? []
        : await query(
            sql`SELECT id,scope,app_id,scan_id,expires_at,revoked_at,created_at FROM kote_share_links WHERE workspace_id=${auth.workspace.id} ORDER BY created_at DESC LIMIT 100`
          );
    res.json({
      shareLinks: rows.map(row => ({
        id: numberValue(row.id),
        scope: row.scope,
        appId: row.app_id == null ? null : numberValue(row.app_id),
        scanId: row.scan_id == null ? null : numberValue(row.scan_id),
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
        createdAt: row.created_at,
      })),
    });
  });
  router.post(
    "/share-links",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before creating a share link."
        );
      const parsed = shareSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Choose a scope, an expiry from 1 to 30 days, and an optional strong password."
        );
      const {
        scope,
        appId = null,
        scanId = null,
        expiresInDays: days,
        password = null,
      } = parsed.data;
      if (scope === "scan" || scope === "report") {
        if (!scanId || !(await scopedScan(req.koteResource!, scanId)))
          return sendError(res, 404, "NOT_FOUND", "Scan not found.");
      }
      if (
        scope === "app" &&
        (!appId || !(await scopedApp(req.koteResource!, appId)))
      )
        return sendError(res, 404, "NOT_FOUND", "App not found.");
      if (appId && !(await scopedApp(req.koteResource!, appId)))
        return sendError(res, 404, "NOT_FOUND", "App not found.");
      const token = newToken();
      const passwordHash = password ? await bcrypt.hash(password, 12) : null;
      await execute(
        sql`INSERT INTO kote_share_links (workspace_id,token_hash,scope,app_id,scan_id,expires_at,password_hash) VALUES (${req.koteResource!.workspace.id},${hashToken(token)},${scope},${appId},${scanId},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL ${days} DAY),${passwordHash})`
      );
      const row = (
        await query(
          sql`SELECT id,scope,app_id,scan_id,expires_at,created_at FROM kote_share_links WHERE token_hash=${hashToken(token)} LIMIT 1`
        )
      )[0];
      res.status(201).json({
        shareLink: {
          id: numberValue(row?.id),
          token,
          scope: row?.scope,
          appId: row?.app_id == null ? null : numberValue(row.app_id),
          scanId: row?.scan_id == null ? null : numberValue(row.scan_id),
          expiresAt: row?.expires_at,
          createdAt: row?.created_at,
          passwordProtected: Boolean(passwordHash),
          url: `/r/${token}`,
        },
      });
    }
  );
  router.delete(
    "/share-links/:id",
    requireAuth,
    requireRoles("owner", "admin"),
    async (req: ResourceRequest, res) => {
      if (!(await recentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before revoking a share link."
        );
      const shareId = idSchema(req.params.id);
      if (!shareId)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Share link id is invalid."
        );
      const row = (
        await query(
          sql`SELECT id FROM kote_share_links WHERE id=${shareId} AND workspace_id=${req.koteResource!.workspace.id} LIMIT 1`
        )
      )[0];
      if (!row)
        return sendError(res, 404, "NOT_FOUND", "Share link not found.");
      await execute(
        sql`UPDATE kote_share_links SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP) WHERE id=${shareId} AND workspace_id=${req.koteResource!.workspace.id}`
      );
      res.json({ success: true, id: shareId });
    }
  );

  router.get(
    "/apps/:appId/badge",
    requireAuth,
    async (req: ResourceRequest, res) => {
      const appId = idSchema(req.params.appId);
      if (!appId)
        return sendError(res, 400, "VALIDATION_ERROR", "App id is invalid.");
      const auth = req.koteResource!;
      const app = await scopedApp(auth, appId);
      if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
      let row = (
        await query(
          sql`SELECT slug FROM kote_badges WHERE app_id=${appId} AND workspace_id=${auth.workspace.id} LIMIT 1`
        )
      )[0];
      if (!row && ["owner", "admin"].includes(auth.membership.role)) {
        const slug = `checked-${randomBytes(16).toString("hex")}`;
        await execute(
          sql`INSERT IGNORE INTO kote_badges (workspace_id,app_id,slug,state) VALUES (${auth.workspace.id},${appId},${slug},'unknown')`
        );
        row = (
          await query(
            sql`SELECT slug FROM kote_badges WHERE app_id=${appId} AND workspace_id=${auth.workspace.id} LIMIT 1`
          )
        )[0];
      }
      const badge = row ? await badgeSummary(String(row.slug)) : null;
      res.json({ badge });
    }
  );
  router.get(
    "/badges/:slug",
    requireAuth,
    async (req: ResourceRequest, res) => {
      const badge = await badgeSummary(String(req.params.slug));
      if (!badge) return sendError(res, 404, "NOT_FOUND", "Badge not found.");
      const app = await scopedApp(req.koteResource!, numberValue(badge.appId));
      if (!app) return sendError(res, 404, "NOT_FOUND", "Badge not found.");
      res.json({ badge });
    }
  );
  router.get("/videos", async (_req, res) => {
    const videos = await query(
      sql`SELECT id,kind,chapter,file_path,mp4,mp4720,webm,captions,chapter_track,chapters,poster,duration_s,app_version,sync_passed,metadata,created_at,updated_at FROM kote_videos ORDER BY id`
    );
    res.json({
      videos: videos.map(row => ({
        id: numberValue(row.id),
        kind: row.kind,
        chapter: row.chapter,
        filePath: row.file_path,
        mp4: row.mp4 ?? (jsonValue(row.metadata) as Row | null)?.mp4 ?? null,
        mp4720:
          row.mp4720 ?? (jsonValue(row.metadata) as Row | null)?.mp4720 ?? null,
        webm: row.webm ?? (jsonValue(row.metadata) as Row | null)?.webm ?? null,
        captions: row.captions,
        chapterTrack:
          row.chapter_track ??
          (jsonValue(row.metadata) as Row | null)?.chapterTrack ??
          null,
        chapters: jsonValue(row.chapters),
        poster: row.poster,
        durationS: numberValue(row.duration_s),
        appVersion: row.app_version,
        syncPassed: boolValue(row.sync_passed),
        metadata: jsonValue(row.metadata),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
    });
  });
  router.post("/abuse-reports", async (req, res) => {
    const parsed = abuseReportSchema.safeParse(req.body);
    if (!parsed.success)
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Check the abuse report fields."
      );
    const { origin, reason, details = null, email = null } = parsed.data;
    await execute(
      sql`INSERT INTO kote_abuse_reports (origin,reporter_email,reason,details) VALUES (${origin},${email},${reason},${details})`
    );
    res.status(201).json({ success: true });
  });

  router.get(
    "/admin/rules",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rules = await query(
        sql`SELECT * FROM kote_rules ORDER BY category,id`
      );
      res.json({
        rules: rules.map(row => ({
          ...row,
          confidence: numberValue(row.confidence),
          enabled: boolValue(row.enabled),
          references: jsonValue(row.references_json),
          fixTemplates: jsonValue(row.fix_templates),
        })),
      });
    }
  );
  router.patch(
    "/admin/rules/:id",
    requireAuth,
    requirePlatformAdmin,
    async (req, res) => {
      const id = String(req.params.id);
      if (!/^[A-Za-z0-9-]{1,40}$/.test(id))
        return sendError(res, 400, "VALIDATION_ERROR", "Rule id is invalid.");
      const parsed = rulePatchSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(res, 400, "VALIDATION_ERROR", "Check rule fields.");
      const {
        enabled,
        severity,
        title,
        explanationMd: explanation,
      } = parsed.data;
      await execute(
        sql`UPDATE kote_rules SET enabled=COALESCE(${enabled ?? null},enabled),severity=COALESCE(${severity ?? null},severity),title=COALESCE(${title ?? null},title),explanation_md=COALESCE(${explanation ?? null},explanation_md) WHERE id=${id}`
      );
      const rule = (
        await query(sql`SELECT * FROM kote_rules WHERE id=${id} LIMIT 1`)
      )[0];
      if (!rule) return sendError(res, 404, "NOT_FOUND", "Rule not found.");
      res.json({ rule });
    }
  );
  router.get(
    "/admin/platforms",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT * FROM kote_platform_fingerprints ORDER BY platform`
      );
      res.json({
        platforms: rows.map(row => ({
          ...row,
          id: numberValue(row.id),
          hostSuffixes: jsonValue(row.host_suffixes),
          bundleMarkers: jsonValue(row.bundle_markers),
        })),
      });
    }
  );
  router.get(
    "/admin/vuln-data",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT * FROM kote_vuln_data ORDER BY fetched_at DESC,library`
      );
      res.json({
        vulnerabilities: rows.map(row => ({
          ...row,
          id: numberValue(row.id),
          fetchedAt: row.fetched_at,
        })),
      });
    }
  );
  router.get(
    "/admin/vuln",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT * FROM kote_vuln_data ORDER BY fetched_at DESC,library`
      );
      res.json({
        vulnerabilities: rows.map(row => ({
          ...row,
          id: numberValue(row.id),
          fetchedAt: row.fetched_at,
        })),
      });
    }
  );
  router.get(
    "/admin/abuse",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT * FROM kote_abuse_reports ORDER BY created_at DESC LIMIT 200`
      );
      res.json({
        reports: rows.map(row => ({
          ...row,
          id: numberValue(row.id),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
      });
    }
  );
  router.get(
    "/admin/workspaces",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT w.*,COUNT(DISTINCT m.user_id) AS member_count,COUNT(DISTINCT a.id) AS app_count FROM kote_workspaces w LEFT JOIN kote_memberships m ON m.workspace_id=w.id LEFT JOIN kote_apps a ON a.workspace_id=w.id GROUP BY w.id ORDER BY w.id`
      );
      res.json({
        workspaces: rows.map(row => ({
          id: numberValue(row.id),
          name: row.name,
          plan: row.plan,
          agency: boolValue(row.agency),
          watermarkOn: boolValue(row.watermark_on),
          memberCount: numberValue(row.member_count),
          appCount: numberValue(row.app_count),
          createdAt: row.created_at,
        })),
      });
    }
  );
  router.get(
    "/admin/watermark",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT id,name,watermark_on,updated_at FROM kote_workspaces ORDER BY id`
      );
      res.json({
        workspaces: rows.map(row => ({
          workspaceId: numberValue(row.id),
          name: row.name,
          watermarkOn: boolValue(row.watermark_on),
          updatedAt: row.updated_at,
        })),
      });
    }
  );
  router.patch(
    "/admin/watermark",
    requireAuth,
    requirePlatformAdmin,
    async (req: ResourceRequest, res) => {
      const parsed = watermarkSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "workspaceId and watermarkOn are required."
        );
      const { workspaceId, watermarkOn } = parsed.data;
      await execute(
        sql`UPDATE kote_workspaces SET watermark_on=${watermarkOn} WHERE id=${workspaceId}`
      );
      const row = (
        await query(
          sql`SELECT id,name,watermark_on,updated_at FROM kote_workspaces WHERE id=${workspaceId} LIMIT 1`
        )
      )[0];
      if (!row) return sendError(res, 404, "NOT_FOUND", "Workspace not found.");
      res.json({
        workspaceId,
        name: row.name,
        watermarkOn: boolValue(row.watermark_on),
        updatedAt: row.updated_at,
      });
    }
  );
  router.get(
    "/admin/system",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const queued = (
        await query(
          sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE status='queued'`
        )
      )[0];
      const jobs = await query(
        sql`SELECT id,workspace_id,kind,status,attempts,run_after,locked_at,finished_at,error,created_at FROM kote_jobs ORDER BY created_at DESC LIMIT 100`
      );
      const runs = await query(
        sql`SELECT id,job_id,workspace_id,kind,status,started_at,finished_at,duration_ms,error,created_at FROM kote_job_runs ORDER BY created_at DESC LIMIT 100`
      );
      const outbox = (
        await query(
          sql`SELECT COUNT(*) AS count FROM kote_outbox WHERE status='queued'`
        )
      )[0];
      const videos = await query(
        sql`SELECT kind,duration_s,sync_passed,updated_at FROM kote_videos ORDER BY id`
      );
      res.json({
        queueDepth: numberValue(queued?.count),
        outboxDepth: numberValue(outbox?.count),
        jobs,
        jobRuns: runs,
        videos: videos.map(row => ({
          kind: row.kind,
          durationS: numberValue(row.duration_s),
          syncPassed: boolValue(row.sync_passed),
          updatedAt: row.updated_at,
        })),
        scanner: "read-only",
        simulatedPullRequests: true,
      });
    }
  );
  router.get(
    "/admin/outbox",
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      const rows = await query(
        sql`SELECT id,workspace_id,user_id,kind,recipient,status,sent_at,created_at FROM kote_outbox ORDER BY created_at DESC LIMIT 200`
      );
      res.json({ outbox: rows });
    }
  );
  return router;
}

export const resourcePublicRouter = publicResourceRouter;
