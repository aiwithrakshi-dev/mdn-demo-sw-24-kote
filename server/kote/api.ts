/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import type { Express, Request, Response, NextFunction } from "express";
import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { query, execute, hashToken, newToken, redactSecret } from "./db";
import { assertSafeOriginForScan } from "../../scanner/safe-scan";
import { verifyOwnership } from "./verification";
import {
  checkTargetedRecheckInputs,
  createQueuedScan,
  includesSupabase,
  includesTwoAccount,
  sourceScanPolicy,
} from "./core-scan";
import { generateFix, ruleFixInput, type FixKind } from "./fix-templates";
import { buildScanEvidence } from "./scan-evidence";
import { encryptCapabilityPayload } from "./privacy";

declare global {
  namespace Express {
    interface Request {
      cookies?: Record<string, string>;
    }
  }
}

const roleSchema = z.enum(["owner", "admin", "member", "clientViewer"]);
const loginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(200),
});
const newPasswordSchema = z
  .string()
  .min(10)
  .max(200)
  .regex(/[A-Za-z]/)
  .regex(/\d/)
  .refine(
    value =>
      ![
        "password123",
        "demo@12345",
        "demo123456",
        "qwerty1234",
        "1234567890",
      ].includes(value.toLowerCase()),
    "Choose a less common password."
  );
const appSchema = z.object({
  name: z.string().trim().min(1).max(200),
  origin: z.string().url().max(2048),
  scopePath: z.string().startsWith("/").max(1024).optional(),
  platform: z.string().max(40).optional(),
  repoUrl: z.string().url().max(2048).optional(),
  clientId: z.number().int().positive().nullable().optional(),
  tags: z.array(z.string().max(40)).max(30).optional(),
});
const scanSchema = z.object({
  appId: z.number().int().positive(),
  profile: z.enum(["standard", "supabase", "two-account", "full"]),
  consents: z.object({
    ownership: z.literal(true),
    supabase: z.boolean().optional(),
    twoAccount: z.boolean().optional(),
    keepTestAccounts: z.boolean().optional(),
  }),
  password: z.string().optional(),
});
const statusSchema = z.object({
  status: z.enum(["open", "fixed", "acceptedRisk", "falsePositive"]),
  reason: z.string().max(1000).optional(),
  acceptedUntil: z.string().datetime().optional(),
});
const idParam = z.object({ id: z.coerce.number().int().positive() });

type Auth = {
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
type AuthedRequest = Request & { kote?: Auth };

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  fields?: unknown
): void {
  res
    .status(status)
    .json({ error: { code, message, ...(fields ? { fields } : {}) } });
}
function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
function resultRows<T extends Record<string, unknown>>(result: unknown): T[] {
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
function userShape(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: Number(row.id),
    email: row.email,
    name: row.name,
    role:
      row.platformRole === "platformAdmin" ||
      row.platform_role === "platformAdmin"
        ? "platformAdmin"
        : (row.role ?? row.platform_role),
    theme: row.theme ?? "light",
  };
}
function workspaceShape(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: Number(row.id),
    name: row.name,
    plan: row.plan,
    agency: Boolean(row.agency),
    watermarkOn: Boolean(row.watermarkOn ?? row.watermark_on),
  };
}
function appShape(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: Number(row.id),
    workspaceId: Number(row.workspace_id),
    clientId: row.client_id == null ? null : Number(row.client_id),
    name: row.name,
    origin: row.origin,
    scopePath: row.scope_path,
    platform: row.platform,
    platformConfidence: Number(row.platform_confidence ?? 0),
    repoUrl: row.repo_url,
    tags: parseJson(row.tags) ?? [],
    riskLevel: row.risk_level,
    lastScanId: row.last_scan_id == null ? null : Number(row.last_scan_id),
    verified: Boolean(row.verified),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function scanShape(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: Number(row.id),
    appId: Number(row.app_id),
    profile: row.profile,
    consents: parseJson(row.consents),
    status: row.status,
    phase: row.phase,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    pages: Number(row.pages ?? 0),
    requests: Number(row.requests ?? 0),
    bytes: Number(row.bytes ?? 0),
    error: row.error,
    createdAt: row.created_at,
    checkedRules:
      row.status === "completed"
        ? buildScanEvidence(row, parseJson(row.checked_rules)).checkedRules
        : [],
    evidence: {
      ...buildScanEvidence(row, parseJson(row.checked_rules)),
      executed:
        row.status === "completed" && !buildScanEvidence(row).seededHistory,
    },
  };
}
function findingShape(row: Record<string, unknown>): Record<string, unknown> {
  const titles: Record<string, string> = {
    "KT-SEC-001": "Public full-access key in browser bundle",
    "KT-SEC-002": "AI provider key in browser bundle",
    "KT-SB-001": "Personal data readable with public key",
    "KT-AC-001": "Admin endpoint answers without login",
    "KT-EX-001": "Public source map",
    "KT-HD-001": "Missing Content-Security-Policy",
    "KT-DEP-001": "Dependency advisory",
  };
  const explanations: Record<string, string> = {
    "KT-SEC-001":
      "A full-access service key was found in JavaScript that visitors can download.",
    "KT-SEC-002":
      "An AI provider key was found in browser code and should be rotated before moving server-side.",
    "KT-SB-001": "A public read endpoint exposed personal-looking columns.",
    "KT-AC-001":
      "An administrative endpoint returned data without an authenticated session.",
    "KT-EX-001": "A source map is reachable by visitors.",
    "KT-HD-001":
      "The response does not define a Content-Security-Policy header.",
    "KT-DEP-001": "A bundled dependency version matches a published advisory.",
  };
  return {
    id: Number(row.id),
    appId: Number(row.app_id),
    scanId: Number(row.scan_id),
    ruleId: row.rule_id,
    title: row.title ?? titles[String(row.rule_id)] ?? row.rule_id,
    category: row.category ?? "Security check",
    explanation:
      row.explanation_md ??
      explanations[String(row.rule_id)] ??
      "This automated check returned evidence for review.",
    severity: row.severity,
    confidence: Number(row.confidence),
    fingerprint: row.fingerprint,
    location: parseJson(row.location),
    evidenceRedacted: parseJson(row.evidence_redacted),
    status: row.status,
    statusReason: row.status_reason,
    acceptedUntil: row.accepted_until,
    firstSeenScanId: Number(row.first_seen_scan_id),
    lastSeenScanId: Number(row.last_seen_scan_id),
    fixedScanId: row.fixed_scan_id == null ? null : Number(row.fixed_scan_id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function can(auth: Auth, allowed: string[]): boolean {
  if (auth.user.platformRole === "platformAdmin")
    return allowed.includes("platformAdmin");
  return allowed.includes(auth.membership.role);
}
function isWrite(req: Request): boolean {
  return ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
}
function externalHttps(req: Request): boolean {
  return req.get("x-forwarded-proto")?.split(",")[0] === "https" || req.secure;
}
function normalizedOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value.trim());
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    )
      return null;
    return parsed.origin;
  } catch {
    return null;
  }
}
function trustedRequestOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();
  for (const value of [
    process.env.APP_URL,
    process.env.MANUS_ADDON_PREVIEW_PUBLIC_ORIGIN,
    process.env.MANUS_ADDON_RUNTIME_PUBLIC_ORIGIN,
  ]) {
    const origin = normalizedOrigin(value);
    if (origin) allowed.add(origin);
  }
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (
    forwardedHost &&
    (forwardedProto === "http" || forwardedProto === "https")
  ) {
    const origin = normalizedOrigin(`${forwardedProto}://${forwardedHost}`);
    if (origin) allowed.add(origin);
  } else {
    const origin = normalizedOrigin(
      `${req.protocol}://${req.get("host") ?? ""}`
    );
    if (origin) allowed.add(origin);
  }
  return allowed;
}
function setSessionCookie(res: Response, token: string, req: Request): void {
  res.cookie("kt_session", token, {
    httpOnly: true,
    secure: externalHttps(req),
    sameSite: externalHttps(req) ? "none" : "lax",
    maxAge: 12 * 60 * 60 * 1000,
    path: "/",
  });
}
function makeFingerprint(ruleId: string, location: string): string {
  return createHash("sha256").update(`${ruleId}|${location}`).digest("hex");
}

async function authFromRequest(req: Request): Promise<Auth | null> {
  const token = req.cookies?.kt_session as string | undefined;
  if (!token) return null;
  const sessions = await query(
    sql`SELECT s.user_id,s.workspace_id,u.email,u.name,u.platform_role,u.theme,s.expires_at FROM kote_sessions s JOIN kote_users u ON u.id=s.user_id WHERE s.token_hash=${hashToken(token)} AND s.expires_at > CURRENT_TIMESTAMP LIMIT 1`
  );
  const session = sessions[0];
  if (!session) return null;
  const hasExplicitWorkspace =
    session.workspace_id !== null && session.workspace_id !== undefined;
  const selectedWorkspaceId = hasExplicitWorkspace
    ? Number(session.workspace_id)
    : null;
  if (
    selectedWorkspaceId !== null &&
    (!Number.isSafeInteger(selectedWorkspaceId) || selectedWorkspaceId <= 0)
  )
    return null;
  const memberships = await query(
    selectedWorkspaceId === null
      ? sql`SELECT m.workspace_id,m.role,m.client_id,w.id,w.name,w.plan,w.agency,w.watermark_on FROM kote_memberships m JOIN kote_workspaces w ON w.id=m.workspace_id WHERE m.user_id=${Number(session.user_id)} ORDER BY m.workspace_id LIMIT 1`
      : sql`SELECT m.workspace_id,m.role,m.client_id,w.id,w.name,w.plan,w.agency,w.watermark_on FROM kote_memberships m JOIN kote_workspaces w ON w.id=m.workspace_id WHERE m.user_id=${Number(session.user_id)} AND m.workspace_id=${selectedWorkspaceId!} LIMIT 1`
  );
  const membership = memberships[0];
  if (!membership) return null;
  await execute(
    sql`UPDATE kote_sessions SET expires_at=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR) WHERE token_hash=${hashToken(token)}`
  );
  return {
    user: {
      id: Number(session.user_id),
      email: String(session.email),
      name: String(session.name),
      platformRole: String(session.platform_role),
    },
    workspace: {
      id: Number(membership.workspace_id),
      name: String(membership.name),
      plan: String(membership.plan),
      agency: Boolean(membership.agency),
      watermarkOn: Boolean(membership.watermark_on),
    },
    membership: {
      role: String(membership.role),
      clientId:
        membership.client_id == null ? null : Number(membership.client_id),
    },
  };
}

async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = await authFromRequest(req);
    if (!auth)
      return sendError(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    req.kote = auth;
    if (
      auth.user.platformRole === "platformAdmin" &&
      !req.path.startsWith("/admin/") &&
      !req.path.startsWith("/auth/")
    )
      return sendError(
        res,
        403,
        "FORBIDDEN",
        "Platform admins cannot change customer workspace resources."
      );
    next();
  } catch (error) {
    console.error("[Kote auth] database authentication unavailable");
    sendError(
      res,
      503,
      "DATABASE_UNAVAILABLE",
      "Authentication is temporarily unavailable."
    );
  }
}
async function hasRecentStepUp(req: AuthedRequest): Promise<boolean> {
  const token = req.cookies?.kt_session;
  if (!token) return false;
  const rows = await query(
    sql`SELECT id FROM kote_sessions WHERE token_hash=${hashToken(token)} AND step_up_until>CURRENT_TIMESTAMP LIMIT 1`
  );
  return rows.length > 0;
}

type TargetedPolicy =
  | {
      ok: true;
      profile: "standard" | "supabase" | "two-account" | "full";
      consents: {
        ownership: true;
        supabase?: boolean;
        twoAccount?: boolean;
        keepTestAccounts?: boolean;
      };
    }
  | { ok: false; status: number; code: string; message: string };

async function targetedPolicy(
  req: AuthedRequest,
  finding: Record<string, unknown>
): Promise<TargetedPolicy> {
  const policy = sourceScanPolicy(finding);
  const optional = policy.profile !== "standard";
  if (optional && !can(req.kote!, ["owner", "admin"]))
    return {
      ok: false,
      status: 403,
      code: "OPT_IN_CONSENT_REQUIRED",
      message: "Only an owner or admin can recheck an opt-in finding.",
    };
  if (
    (includesSupabase(policy.profile) && policy.consents.supabase !== true) ||
    (includesTwoAccount(policy.profile) && policy.consents.twoAccount !== true)
  )
    return {
      ok: false,
      status: 400,
      code: "OPT_IN_CONSENT_REQUIRED",
      message: "The source scan did not record consent for this opt-in check.",
    };
  if (optional && !(await hasRecentStepUp(req)))
    return {
      ok: false,
      status: 403,
      code: "STEP_UP_REQUIRED",
      message: "Confirm your password before an opt-in recheck.",
    };
  const inputs = await checkTargetedRecheckInputs(
    req.kote!.workspace.id,
    Number(finding.app_id),
    policy.profile,
    String(finding.rule_id)
  );
  if (!inputs.ready)
    return {
      ok: false,
      status: 409,
      code: inputs.code,
      message: inputs.reason,
    };
  return { ok: true, ...policy };
}
function requireRole(...roles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.kote || !can(req.kote, roles))
      return sendError(
        res,
        403,
        "FORBIDDEN",
        "Your role cannot perform this action."
      );
    next();
  };
}
async function csrf(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isWrite(req) || !req.cookies?.kt_session) return next();
  const origin = req.get("origin");
  const referer = req.get("referer");
  try {
    const source = origin ?? (referer ? new URL(referer).origin : "");
    const sourceOrigin = normalizedOrigin(source);
    if (!sourceOrigin || !trustedRequestOrigins(req).has(sourceOrigin))
      return sendError(
        res,
        403,
        "CSRF_REJECTED",
        "The request origin could not be verified."
      );
  } catch {
    return sendError(
      res,
      403,
      "CSRF_REJECTED",
      "The request origin could not be verified."
    );
  }
  next();
}

export function createKoteApi(): Router {
  const router = Router();
  router.use(csrf);
  router.get("/auth/me", async (req, res) => {
    const auth = await authFromRequest(req);
    if (!auth)
      return sendError(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    const user = userShape({
      ...auth.user,
      role:
        auth.user.platformRole === "platformAdmin"
          ? "platformAdmin"
          : auth.membership.role,
    });
    if (auth.user.platformRole === "platformAdmin") return res.json({ user });
    res.json({ user, workspace: workspaceShape(auth.workspace) });
  });
  router.post("/auth/login", async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success)
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Enter a valid email and password.",
        parsed.error.flatten().fieldErrors
      );
    const rows = await query(
      sql`SELECT * FROM kote_users WHERE email=${parsed.data.email.toLowerCase()} LIMIT 1`
    );
    const user = rows[0];
    if (!user)
      return sendError(
        res,
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect."
      );
    if (
      user.locked_until &&
      new Date(String(user.locked_until)).getTime() > Date.now()
    )
      return sendError(
        res,
        423,
        "ACCOUNT_LOCKED",
        "Too many attempts. Try again in 15 minutes."
      );
    const ok = await bcrypt.compare(
      parsed.data.password,
      String(user.password_hash)
    );
    if (!ok) {
      const failures = Number(user.failed_logins ?? 0) + 1;
      await execute(
        sql`UPDATE kote_users SET failed_logins=${failures >= 5 ? 0 : failures},locked_until=${failures >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null} WHERE id=${Number(user.id)}`
      );
      return sendError(
        res,
        failures >= 5 ? 423 : 401,
        failures >= 5 ? "ACCOUNT_LOCKED" : "INVALID_CREDENTIALS",
        failures >= 5
          ? "Too many attempts. Try again in 15 minutes."
          : "Email or password is incorrect."
      );
    }
    await execute(
      sql`UPDATE kote_users SET failed_logins=0,locked_until=NULL WHERE id=${Number(user.id)}`
    );
    const memberships = await query(
      sql`SELECT m.*,w.* FROM kote_memberships m JOIN kote_workspaces w ON w.id=m.workspace_id WHERE m.user_id=${Number(user.id)} ORDER BY m.workspace_id LIMIT 1`
    );
    if (!memberships[0])
      return sendError(
        res,
        403,
        "NO_WORKSPACE",
        "This account has no workspace."
      );
    const token = newToken();
    await execute(
      sql`INSERT INTO kote_sessions (user_id,token_hash,expires_at) VALUES (${Number(user.id)},${hashToken(token)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR))`
    );
    setSessionCookie(res, token, req);
    await execute(
      sql`INSERT INTO kote_audit_log (workspace_id,user_id,action,meta) VALUES (${Number(memberships[0].workspace_id)},${Number(user.id)},'auth.login',JSON_OBJECT('email',${parsed.data.email.toLowerCase()}))`
    );
    res.json({
      user: userShape({ ...user, role: memberships[0].role }),
      workspace: workspaceShape(memberships[0]),
    });
  });
  router.post("/auth/logout", async (req, res) => {
    if (req.cookies?.kt_session)
      await execute(
        sql`DELETE FROM kote_sessions WHERE token_hash=${hashToken(req.cookies.kt_session)}`
      );
    res.clearCookie("kt_session", {
      httpOnly: true,
      secure: externalHttps(req),
      sameSite: externalHttps(req) ? "none" : "lax",
      path: "/",
    });
    res.json({ success: true });
  });
  router.post("/auth/signup", async (req, res) => {
    const parsed = loginSchema
      .extend({
        name: z.string().trim().min(1).max(160),
        workspaceName: z.string().trim().min(1).max(200).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Check the sign-up fields."
      );
    if (!newPasswordSchema.safeParse(parsed.data.password).success)
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Use a unique password with at least 10 characters, a letter, and a digit."
      );
    const existing = await query(
      sql`SELECT id FROM kote_users WHERE email=${parsed.data.email.toLowerCase()} LIMIT 1`
    );
    if (existing[0])
      return sendError(
        res,
        409,
        "EMAIL_EXISTS",
        "An account already uses that email."
      );
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const db = await getDb();
    if (!db)
      return sendError(
        res,
        503,
        "DATABASE_UNAVAILABLE",
        "The database is temporarily unavailable."
      );
    let userId = 0;
    let workspaceId = 0;
    try {
      await db.transaction(async tx => {
        await tx.execute(
          sql`INSERT IGNORE INTO kote_users (email,name,password_hash) VALUES (${parsed.data.email.toLowerCase()},${parsed.data.name},${passwordHash})`
        );
        const affected = resultRows<Record<string, unknown>>(
          await tx.execute(sql`SELECT ROW_COUNT() AS count`)
        )[0];
        if (Number(affected?.count) !== 1) throw new Error("EMAIL_EXISTS");
        const userRows = resultRows<Record<string, unknown>>(
          await tx.execute(sql`SELECT LAST_INSERT_ID() AS id`)
        );
        userId = Number(userRows[0]?.id ?? 0);
        await tx.execute(
          sql`INSERT INTO kote_workspaces (name,plan,agency,watermark_on) VALUES (${parsed.data.workspaceName ?? `${parsed.data.name}'s workspace`},'demo',false,true)`
        );
        const workspaceRows = resultRows<Record<string, unknown>>(
          await tx.execute(sql`SELECT LAST_INSERT_ID() AS id`)
        );
        workspaceId = Number(workspaceRows[0]?.id ?? 0);
        await tx.execute(
          sql`INSERT INTO kote_memberships (workspace_id,user_id,role) VALUES (${workspaceId},${userId},'owner')`
        );
      });
    } catch (error) {
      if (error instanceof Error && error.message === "EMAIL_EXISTS")
        return sendError(
          res,
          409,
          "EMAIL_EXISTS",
          "An account already uses that email."
        );
      throw error;
    }
    const user = (
      await query(sql`SELECT * FROM kote_users WHERE id=${userId} LIMIT 1`)
    )[0];
    const workspace = (
      await query(
        sql`SELECT * FROM kote_workspaces WHERE id=${workspaceId} LIMIT 1`
      )
    )[0];
    const token = newToken();
    await execute(
      sql`INSERT INTO kote_sessions (user_id,token_hash,expires_at) VALUES (${Number(user.id)},${hashToken(token)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR))`
    );
    setSessionCookie(res, token, req);
    res.status(201).json({
      user: userShape({ ...user, role: "owner" }),
      workspace: workspaceShape(workspace),
    });
  });
  router.post("/auth/forgot-password", async (req, res) => {
    const parsed = z
      .object({ email: z.string().email().max(320) })
      .safeParse(req.body);
    if (!parsed.success)
      return sendError(res, 400, "VALIDATION_ERROR", "Enter a valid email.");
    const user = (
      await query(
        sql`SELECT id FROM kote_users WHERE email=${parsed.data.email.toLowerCase()} LIMIT 1`
      )
    )[0];
    const response: {
      success: true;
      demoLink?: string;
      demoLinkLabel?: string;
    } = { success: true };
    if (user) {
      const token = newToken();
      let encryptedPayload;
      try {
        encryptedPayload = encryptCapabilityPayload(
          { resetPath: `/reset-password/${token}`, delivery: "simulated" },
          {
            kind: "auth.password-reset",
            workspaceId: null,
            userId: Number(user.id),
          }
        );
      } catch {
        return sendError(
          res,
          503,
          "OUTBOX_UNAVAILABLE",
          "The reset request could not be queued."
        );
      }
      await execute(
        sql`INSERT INTO kote_password_tokens (user_id,kind,token_hash,expires_at,email) VALUES (${Number(user.id)},'reset',${hashToken(token)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 MINUTE),${parsed.data.email.toLowerCase()})`
      );
      await execute(
        sql`INSERT INTO kote_outbox (workspace_id,user_id,kind,recipient,payload,status) VALUES (NULL,${Number(user.id)},'auth.password-reset',${parsed.data.email.toLowerCase()},${JSON.stringify(encryptedPayload)},'queued')`
      );
      if (process.env.DEMO_MODE === "true") {
        response.demoLink = `/reset-password/${token}`;
        response.demoLinkLabel = "Demo mode: this link would be emailed.";
      }
    }
    res.json(response);
  });
  router.post("/auth/reset-password", async (req, res) => {
    const parsed = z
      .object({
        token: z.string().min(32),
        password: newPasswordSchema,
      })
      .safeParse(req.body);
    if (!parsed.success)
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Check the reset token and password."
      );
    const db = await getDb();
    if (!db)
      return sendError(
        res,
        503,
        "DATABASE_UNAVAILABLE",
        "The database is temporarily unavailable."
      );
    try {
      await db.transaction(async tx => {
        const tokenRows = resultRows<Record<string, unknown>>(
          await tx.execute(
            sql`SELECT * FROM kote_password_tokens WHERE token_hash=${hashToken(parsed.data.token)} AND kind='reset' AND used_at IS NULL AND expires_at>CURRENT_TIMESTAMP LIMIT 1 FOR UPDATE`
          )
        );
        const token = tokenRows[0];
        if (!token) throw new Error("TOKEN_INVALID");
        const passwordHash = await bcrypt.hash(parsed.data.password, 12);
        await tx.execute(
          sql`UPDATE kote_users SET password_hash=${passwordHash},failed_logins=0,locked_until=NULL WHERE id=${Number(token.user_id)}`
        );
        await tx.execute(
          sql`DELETE FROM kote_sessions WHERE user_id=${Number(token.user_id)}`
        );
        await tx.execute(
          sql`UPDATE kote_password_tokens SET used_at=CURRENT_TIMESTAMP WHERE id=${Number(token.id)} AND used_at IS NULL`
        );
      });
    } catch (error) {
      if (error instanceof Error && error.message === "TOKEN_INVALID")
        return sendError(
          res,
          400,
          "TOKEN_INVALID",
          "This reset link is invalid or expired."
        );
      throw error;
    }
    res.json({ success: true });
  });
  router.post("/auth/step-up", requireAuth, async (req: AuthedRequest, res) => {
    const parsed = z
      .object({ password: z.string().min(1) })
      .safeParse(req.body);
    if (!parsed.success)
      return sendError(res, 400, "VALIDATION_ERROR", "Password is required.");
    const user = (
      await query(
        sql`SELECT password_hash FROM kote_users WHERE id=${req.kote!.user.id} LIMIT 1`
      )
    )[0];
    if (
      !user ||
      !(await bcrypt.compare(parsed.data.password, String(user.password_hash)))
    )
      return sendError(
        res,
        401,
        "STEP_UP_REQUIRED",
        "Password confirmation failed."
      );
    await execute(
      sql`UPDATE kote_sessions SET step_up_until=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 10 MINUTE) WHERE token_hash=${hashToken(String(req.cookies.kt_session))}`
    );
    res.json({
      success: true,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
  });
  router.get("/dashboard", requireAuth, async (req: AuthedRequest, res) => {
    const auth = req.kote!;
    const apps = await listApps(auth);
    const clientOnly = auth.membership.role === "clientViewer";
    const findings = clientOnly
      ? await query(
          sql`SELECT f.*,r.title,r.category,r.explanation_md FROM kote_findings f JOIN kote_apps a ON a.id=f.app_id LEFT JOIN kote_rules r ON r.id=f.rule_id WHERE f.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} ORDER BY f.created_at DESC LIMIT 25`
        )
      : await query(
          sql`SELECT f.*,r.title,r.category,r.explanation_md FROM kote_findings f LEFT JOIN kote_rules r ON r.id=f.rule_id WHERE f.workspace_id=${auth.workspace.id} ORDER BY f.created_at DESC LIMIT 25`
        );
    const scans = clientOnly
      ? await query(
          sql`SELECT s.* FROM kote_scans s JOIN kote_apps a ON a.id=s.app_id WHERE s.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} ORDER BY s.created_at DESC LIMIT 25`
        )
      : await query(
          sql`SELECT * FROM kote_scans WHERE workspace_id=${auth.workspace.id} ORDER BY created_at DESC LIMIT 25`
        );
    const monitors = clientOnly
      ? await query(
          sql`SELECT m.* FROM kote_monitors m JOIN kote_apps a ON a.id=m.app_id WHERE m.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} ORDER BY m.created_at DESC LIMIT 25`
        )
      : await query(
          sql`SELECT * FROM kote_monitors WHERE workspace_id=${auth.workspace.id} ORDER BY created_at DESC LIMIT 25`
        );
    const alerts = clientOnly
      ? await query(
          sql`SELECT al.* FROM kote_alerts al JOIN kote_apps a ON a.id=al.app_id WHERE al.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} ORDER BY al.created_at DESC LIMIT 25`
        )
      : await query(
          sql`SELECT * FROM kote_alerts WHERE workspace_id=${auth.workspace.id} ORDER BY created_at DESC LIMIT 25`
        );
    const clients = clientOnly
      ? await query(
          sql`SELECT * FROM kote_clients WHERE workspace_id=${auth.workspace.id} AND id=${auth.membership.clientId}`
        )
      : await query(
          sql`SELECT * FROM kote_clients WHERE workspace_id=${auth.workspace.id} ORDER BY name`
        );
    const open = clientOnly
      ? await query<{ count: number }>(
          sql`SELECT COUNT(*) AS count FROM kote_findings f JOIN kote_apps a ON a.id=f.app_id WHERE f.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} AND f.status IN ('open','reopened')`
        )
      : await query<{ count: number }>(
          sql`SELECT COUNT(*) AS count FROM kote_findings f WHERE f.workspace_id=${auth.workspace.id} AND f.status IN ('open','reopened')`
        );
    const critical = clientOnly
      ? await query<{ count: number }>(
          sql`SELECT COUNT(*) AS count FROM kote_findings f JOIN kote_apps a ON a.id=f.app_id WHERE f.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} AND f.severity='Critical' AND f.status IN ('open','reopened')`
        )
      : await query<{ count: number }>(
          sql`SELECT COUNT(*) AS count FROM kote_findings f WHERE f.workspace_id=${auth.workspace.id} AND f.severity='Critical' AND f.status IN ('open','reopened')`
        );
    res.json({
      workspace: workspaceShape(auth.workspace),
      apps,
      findings: findings.map(findingShape),
      scans: scans.map(scanShape),
      monitors,
      alerts,
      clients,
      activity: [],
      stats: {
        totalApps: apps.length,
        openFindings: Number(open[0]?.count ?? 0),
        criticalFindings: Number(critical[0]?.count ?? 0),
        highFindings: 0,
        scansThisMonth: scans.length,
        monitoredApps: monitors.length,
      },
    });
  });
  router.get("/apps", requireAuth, async (req: AuthedRequest, res) => {
    const apps = await listApps(req.kote!);
    res.json({ apps, nextCursor: null });
  });
  router.post(
    "/apps",
    requireAuth,
    requireRole("owner", "admin", "member"),
    async (req: AuthedRequest, res) => {
      const parsed = appSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Check the app fields.",
          parsed.error.flatten().fieldErrors
        );
      try {
        const origin = new URL(parsed.data.origin);
        if (origin.search || origin.hash || origin.username || origin.password)
          throw new Error("ORIGIN_INVALID");
        await assertSafeOriginForScan(origin.origin, false);
        const scopePath = parsed.data.scopePath ?? (origin.pathname || "/");
        if (
          !scopePath.startsWith("/") ||
          scopePath.includes("\\") ||
          scopePath.split("/").some(part => part === "." || part === "..")
        )
          throw new Error("ORIGIN_INVALID");
        if (parsed.data.clientId != null) {
          const client = await query(
            sql`SELECT id FROM kote_clients WHERE id=${parsed.data.clientId} AND workspace_id=${req.kote!.workspace.id} LIMIT 1`
          );
          if (!client[0]) throw new Error("CLIENT_INVALID");
        }
        await execute(
          sql`INSERT INTO kote_apps (workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,repo_url,tags) VALUES (${req.kote!.workspace.id},${parsed.data.clientId ?? null},${parsed.data.name},${origin.origin},${scopePath},${parsed.data.platform ?? "other"},${parsed.data.platform ? 80 : 0},${parsed.data.repoUrl ?? null},${JSON.stringify(parsed.data.tags ?? [])})`
        );
        const app = (
          await query(
            sql`SELECT * FROM kote_apps WHERE workspace_id=${req.kote!.workspace.id} ORDER BY id DESC LIMIT 1`
          )
        )[0];
        res.status(201).json({ app: appShape(app) });
      } catch {
        sendError(
          res,
          400,
          "INVALID_ORIGIN",
          "Use a clean http or https origin."
        );
      }
    }
  );
  router.get("/apps/:id", requireAuth, async (req: AuthedRequest, res) => {
    const id = idParam.parse(req.params).id;
    const app = await scopedApp(req.kote!, id);
    if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
    const findings = await query(
      sql`SELECT * FROM kote_findings WHERE workspace_id=${req.kote!.workspace.id} AND app_id=${id} ORDER BY created_at DESC`
    );
    const scans = await query(
      sql`SELECT * FROM kote_scans WHERE workspace_id=${req.kote!.workspace.id} AND app_id=${id} ORDER BY created_at DESC LIMIT 50`
    );
    const monitors = await query(
      sql`SELECT * FROM kote_monitors WHERE workspace_id=${req.kote!.workspace.id} AND app_id=${id}`
    );
    res.json({
      app: appShape(app),
      findings: findings.map(findingShape),
      scans: scans.map(scanShape),
      monitors,
    });
  });
  router.post(
    "/apps/:id/verify",
    requireAuth,
    requireRole("owner", "admin", "member"),
    async (req: AuthedRequest, res) => {
      const id = idParam.parse(req.params).id;
      const app = await scopedApp(req.kote!, id);
      if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
      const parsed = z
        .object({ method: z.enum(["dns", "meta", "file"]) })
        .safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Choose a verification method."
        );
      const token = `kote-${newToken(16)}`;
      await execute(
        sql`INSERT INTO kote_verifications (workspace_id,app_id,method,token_hash,token_hint,status) VALUES (${req.kote!.workspace.id},${id},${parsed.data.method},${hashToken(token)},${redactSecret(token).display},'pending') ON DUPLICATE KEY UPDATE method=VALUES(method),token_hash=VALUES(token_hash),token_hint=VALUES(token_hint),status='pending'`
      );
      const verification = (
        await query(
          sql`SELECT * FROM kote_verifications WHERE app_id=${id} LIMIT 1`
        )
      )[0];
      res.json({
        verification: {
          id: Number(verification.id),
          appId: id,
          method: verification.method,
          tokenHint: verification.token_hint,
          status: verification.status,
          expiresAt: verification.expires_at,
        },
        instructions:
          parsed.data.method === "file"
            ? `Create ${new URL(String(app.origin)).pathname.replace(/\/$/, "") || ""}/.well-known/kote-verify.txt with token ${token}`
            : `Publish kote-verify=${token} using the selected method.`,
      });
    }
  );
  router.post(
    "/apps/:id/verification/check",
    requireAuth,
    requireRole("owner", "admin", "member"),
    async (req: AuthedRequest, res) => {
      const id = idParam.parse(req.params).id;
      const app = await scopedApp(req.kote!, id);
      if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
      const verified = await verifyOwnership(
        app as Parameters<typeof verifyOwnership>[0],
        req.kote!.workspace.id
      );
      const row = (
        await query(
          sql`SELECT * FROM kote_verifications WHERE workspace_id=${req.kote!.workspace.id} AND app_id=${id} LIMIT 1`
        )
      )[0];
      res.json({
        verification: {
          id: Number(row?.id ?? 0),
          appId: id,
          method: row?.method ?? null,
          tokenHint: row?.token_hint ?? null,
          status: verified ? "verified" : "failed",
          lastCheckedAt: row?.last_checked_at ?? new Date().toISOString(),
          expiresAt: row?.expires_at ?? null,
        },
        verified,
      });
    }
  );
  router.get(
    "/apps/:id/verification",
    requireAuth,
    async (req: AuthedRequest, res) => {
      const id = idParam.parse(req.params).id;
      const app = await scopedApp(req.kote!, id);
      if (!app)
        return sendError(res, 404, "NOT_FOUND", "Verification not found.");
      const row = (
        await query(
          sql`SELECT * FROM kote_verifications WHERE workspace_id=${req.kote!.workspace.id} AND app_id=${id} LIMIT 1`
        )
      )[0];
      if (!row)
        return sendError(res, 404, "NOT_FOUND", "Verification not found.");
      res.json({
        verification: {
          id: Number(row.id),
          appId: id,
          method: row.method,
          tokenHint: row.token_hint,
          status: row.status,
          lastCheckedAt: row.last_checked_at,
          expiresAt: row.expires_at,
        },
        instructions:
          "Place the token using the selected ownership method, then check again.",
      });
    }
  );
  router.post(
    "/scans",
    requireAuth,
    requireRole("owner", "admin", "member"),
    async (req: AuthedRequest, res) => {
      const parsed = scanSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Check the scan profile and consent.",
          parsed.error.flatten().fieldErrors
        );
      if (
        parsed.data.profile !== "standard" &&
        !can(req.kote!, ["owner", "admin"])
      )
        return sendError(
          res,
          403,
          "OPT_IN_CONSENT_REQUIRED",
          "Only an owner or admin can run opt-in checks."
        );
      const needsSupabase =
        parsed.data.profile === "supabase" || parsed.data.profile === "full";
      const needsTwoAccount =
        parsed.data.profile === "two-account" || parsed.data.profile === "full";
      if (
        (needsSupabase && parsed.data.consents.supabase !== true) ||
        (needsTwoAccount && parsed.data.consents.twoAccount !== true)
      )
        return sendError(
          res,
          400,
          "OPT_IN_CONSENT_REQUIRED",
          "Confirm each selected opt-in check before scanning."
        );
      if (parsed.data.profile !== "standard" && parsed.data.password) {
        const user = (
          await query(
            sql`SELECT password_hash FROM kote_users WHERE id=${req.kote!.user.id} LIMIT 1`
          )
        )[0];
        if (
          !user ||
          !(await bcrypt.compare(
            parsed.data.password,
            String(user.password_hash)
          ))
        )
          return sendError(
            res,
            401,
            "STEP_UP_REQUIRED",
            "Password confirmation failed."
          );
        await execute(
          sql`UPDATE kote_sessions SET step_up_until=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 10 MINUTE) WHERE token_hash=${hashToken(String(req.cookies?.kt_session))}`
        );
      }
      if (parsed.data.profile !== "standard" && !(await hasRecentStepUp(req)))
        return sendError(
          res,
          403,
          "STEP_UP_REQUIRED",
          "Confirm your password before an opt-in scan."
        );
      const app = await scopedApp(req.kote!, parsed.data.appId);
      if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
      const queued = await createQueuedScan({
        workspaceId: req.kote!.workspace.id,
        appId: parsed.data.appId,
        profile: parsed.data.profile,
        consents: parsed.data.consents,
      });
      res.status(202).json({ scan: scanShape(queued.scan) });
    }
  );
  router.get("/scans/:id", requireAuth, async (req: AuthedRequest, res) => {
    const scan = await scopedScan(req.kote!, idParam.parse(req.params).id);
    if (!scan) return sendError(res, 404, "NOT_FOUND", "Scan not found.");
    const findings = await query(
      sql`SELECT * FROM kote_findings WHERE workspace_id=${req.kote!.workspace.id} AND scan_id=${Number(scan.id)} ORDER BY created_at`
    );
    const app = await scopedApp(req.kote!, Number(scan.app_id));
    res.json({
      scan: scanShape(scan),
      findings: findings.map(findingShape),
      app: app ? appShape(app) : null,
    });
  });
  router.post(
    "/scans/:id/cancel",
    requireAuth,
    requireRole("owner", "admin", "member"),
    async (req: AuthedRequest, res) => {
      const scan = await scopedScan(req.kote!, idParam.parse(req.params).id);
      if (!scan) return sendError(res, 404, "NOT_FOUND", "Scan not found.");
      await execute(
        sql`UPDATE kote_scans SET status='cancelled',finished_at=CURRENT_TIMESTAMP WHERE id=${Number(scan.id)} AND status IN ('queued','running')`
      );
      res.json({ scan: scanShape({ ...scan, status: "cancelled" }) });
    }
  );
  router.get(
    "/scans/:id/requests",
    requireAuth,
    async (req: AuthedRequest, res) => {
      const id = idParam.parse(req.params).id;
      const scan = await scopedScan(req.kote!, id);
      if (!scan) return sendError(res, 404, "NOT_FOUND", "Scan not found.");
      const requests = await query(
        sql`SELECT id,method,url,purpose,status_code,bytes,duration_ms,created_at FROM kote_scan_requests WHERE workspace_id=${req.kote!.workspace.id} AND scan_id=${id} ORDER BY id`
      );
      res.json({
        requests: requests.map(r => ({
          id: Number(r.id),
          method: r.method,
          url: r.url,
          purpose: r.purpose,
          statusCode: r.status_code,
          bytes: Number(r.bytes),
          durationMs: Number(r.duration_ms),
          createdAt: r.created_at,
        })),
        nextCursor: null,
      });
    }
  );
  router.get(
    "/scans/:id/stream",
    requireAuth,
    async (req: AuthedRequest, res) => {
      const id = idParam.parse(req.params).id;
      const scan = await scopedScan(req.kote!, id);
      if (!scan) return sendError(res, 404, "NOT_FOUND", "Scan not found.");
      res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      const timer = setInterval(async () => {
        const current = await scopedScan(req.kote!, id);
        if (!current) {
          clearInterval(timer);
          res.end();
          return;
        }
        res.write(
          `event: scan.progress\ndata: ${JSON.stringify(scanShape(current))}\n\n`
        );
        if (
          ["completed", "failed", "cancelled"].includes(String(current.status))
        ) {
          clearInterval(timer);
          res.write(
            `event: scan.${current.status}\ndata: ${JSON.stringify(scanShape(current))}\n\n`
          );
          res.end();
        }
      }, 700);
      req.on("close", () => clearInterval(timer));
    }
  );
  router.get("/findings", requireAuth, async (req: AuthedRequest, res) => {
    const appId = req.query.appId ? Number(req.query.appId) : null;
    const rows =
      req.kote!.membership.role === "clientViewer"
        ? await query(
            sql`SELECT f.*,r.title,r.category,r.explanation_md FROM kote_findings f JOIN kote_apps a ON a.id=f.app_id LEFT JOIN kote_rules r ON r.id=f.rule_id WHERE f.workspace_id=${req.kote!.workspace.id} AND a.client_id=${req.kote!.membership.clientId} ${appId ? sql`AND f.app_id=${appId}` : sql``} ORDER BY f.created_at DESC LIMIT 100`
          )
        : await query(
            sql`SELECT f.*,r.title,r.category,r.explanation_md FROM kote_findings f LEFT JOIN kote_rules r ON r.id=f.rule_id WHERE f.workspace_id=${req.kote!.workspace.id} ${appId ? sql`AND f.app_id=${appId}` : sql``} ORDER BY f.created_at DESC LIMIT 100`
          );
    res.json({ findings: rows.map(findingShape), nextCursor: null });
  });
  router.get("/findings/:id", requireAuth, async (req: AuthedRequest, res) => {
    const id = idParam.parse(req.params).id;
    const row = (
      await query(
        sql`SELECT f.*,r.title,r.category,r.explanation_md,r.references_json,r.fix_templates FROM kote_findings f LEFT JOIN kote_rules r ON r.id=f.rule_id WHERE f.id=${id} AND f.workspace_id=${req.kote!.workspace.id} LIMIT 1`
      )
    )[0];
    if (!row) return sendError(res, 404, "NOT_FOUND", "Finding not found.");
    const visibleApp = await scopedApp(req.kote!, Number(row.app_id));
    if (!visibleApp)
      return sendError(res, 404, "NOT_FOUND", "Finding not found.");
    const fixes = await query(
      sql`SELECT * FROM kote_fixes WHERE finding_id=${id} AND workspace_id=${req.kote!.workspace.id} ORDER BY created_at DESC`
    );
    res.json({
      finding: findingShape(row),
      app: appShape(visibleApp),
      rule: {
        id: row.rule_id,
        title: row.title,
        category: row.category,
        explanation: row.explanation_md,
        references: parseJson(row.references_json),
      },
      fixes,
    });
  });
  router.post(
    "/findings/:id/status",
    requireAuth,
    async (req: AuthedRequest, res) => {
      if (req.kote!.membership.role === "clientViewer")
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Client viewers cannot change finding status."
        );
      const parsed = statusSchema.safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Check the finding status."
        );
      if (
        parsed.data.status === "acceptedRisk" &&
        !can(req.kote!, ["owner", "admin"])
      )
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Only owners and admins can accept risk."
        );
      if (
        req.kote!.membership.role === "member" &&
        !["fixed", "falsePositive"].includes(parsed.data.status)
      )
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Members may only mark findings fixed or false positive."
        );
      if (
        (parsed.data.status === "acceptedRisk" ||
          parsed.data.status === "falsePositive") &&
        !parsed.data.reason?.trim()
      )
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "A reason is required for this status."
        );
      if (parsed.data.status === "acceptedRisk" && !parsed.data.acceptedUntil)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Accepted risk requires an expiry date."
        );
      const id = idParam.parse(req.params).id;
      const row = (
        await query(
          sql`SELECT f.*,s.profile AS source_profile,s.consents AS source_consents FROM kote_findings f JOIN kote_scans s ON s.id=f.scan_id WHERE f.id=${id} AND f.workspace_id=${req.kote!.workspace.id} LIMIT 1`
        )
      )[0];
      if (!row) return sendError(res, 404, "NOT_FOUND", "Finding not found.");
      if (parsed.data.status === "fixed") {
        const target = await targetedPolicy(req, row);
        if (!target.ok)
          return sendError(res, target.status, target.code, target.message);
        const queued = await createQueuedScan({
          workspaceId: req.kote!.workspace.id,
          appId: Number(row.app_id),
          profile: target.profile,
          consents: target.consents,
          extra: { ruleId: String(row.rule_id), findingId: id },
          beforeEnqueue: async (tx, scanId) => {
            await tx.execute(
              sql`UPDATE kote_findings SET status='open',status_reason='Recheck queued; Fixed is confirmed only by a successful targeted recheck.',accepted_until=NULL WHERE id=${id} AND workspace_id=${req.kote!.workspace.id}`
            );
            await tx.execute(
              sql`INSERT INTO kote_audit_log (workspace_id,user_id,action,resource,resource_id,meta) VALUES (${req.kote!.workspace.id},${req.kote!.user.id},'finding.recheck_queued','finding',${id},JSON_OBJECT('scanId',${scanId},'ruleId',${String(row.rule_id)},'profile',${target.profile}))`
            );
          },
        });
        const updated = (
          await query(sql`SELECT * FROM kote_findings WHERE id=${id} LIMIT 1`)
        )[0];
        return res.json({
          finding: findingShape(updated),
          scan: scanShape(queued.scan),
          scanId: Number(queued.scan.id),
        });
      } else {
        await execute(
          sql`UPDATE kote_findings SET status=${parsed.data.status},status_reason=${parsed.data.reason ?? null},accepted_until=${parsed.data.acceptedUntil ? new Date(parsed.data.acceptedUntil) : null} WHERE id=${id} AND workspace_id=${req.kote!.workspace.id}`
        );
        await execute(
          sql`INSERT INTO kote_audit_log (workspace_id,user_id,action,resource,resource_id,meta) VALUES (${req.kote!.workspace.id},${req.kote!.user.id},'finding.status_changed','finding',${id},JSON_OBJECT('status',${parsed.data.status}))`
        );
      }
      const updated = (
        await query(sql`SELECT * FROM kote_findings WHERE id=${id} LIMIT 1`)
      )[0];
      res.json({ finding: findingShape(updated) });
    }
  );
  router.post(
    "/findings/:id/recheck",
    requireAuth,
    async (req: AuthedRequest, res) => {
      if (req.kote!.membership.role === "clientViewer")
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Client viewers cannot run rechecks."
        );
      const id = idParam.parse(req.params).id;
      const f = (
        await query(
          sql`SELECT f.*,s.profile AS source_profile,s.consents AS source_consents FROM kote_findings f JOIN kote_scans s ON s.id=f.scan_id WHERE f.id=${id} AND f.workspace_id=${req.kote!.workspace.id} LIMIT 1`
        )
      )[0];
      if (!f) return sendError(res, 404, "NOT_FOUND", "Finding not found.");
      const app = await scopedApp(req.kote!, Number(f.app_id));
      if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
      const target = await targetedPolicy(req, f);
      if (!target.ok)
        return sendError(res, target.status, target.code, target.message);
      const queued = await createQueuedScan({
        workspaceId: req.kote!.workspace.id,
        appId: Number(f.app_id),
        profile: target.profile,
        consents: target.consents,
        extra: { ruleId: String(f.rule_id), findingId: id },
      });
      res.status(202).json({
        scan: scanShape(queued.scan),
        scanId: Number(queued.scan.id),
      });
    }
  );
  router.post(
    "/findings/:id/fixes",
    requireAuth,
    async (req: AuthedRequest, res) => {
      if (req.kote!.membership.role === "clientViewer")
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Client viewers cannot create fixes."
        );
      const parsed = z
        .object({
          kind: z.enum(["prompt", "sql", "config", "patch", "pullRequest"]),
          builder: z.string().max(40).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return sendError(res, 400, "VALIDATION_ERROR", "Choose a fix type.");
      const id = idParam.parse(req.params).id;
      const f = (
        await query(
          sql`SELECT * FROM kote_findings WHERE id=${id} AND workspace_id=${req.kote!.workspace.id} LIMIT 1`
        )
      )[0];
      if (!f) return sendError(res, 404, "NOT_FOUND", "Finding not found.");
      const generated = await generateFix(
        {
          ruleId: String(f.rule_id),
          builder: parsed.data.builder,
          location: (parseJson(f.location) as Record<string, unknown>) ?? {},
          evidence:
            (parseJson(f.evidence_redacted) as Record<string, unknown>) ?? {},
        },
        parsed.data.kind as FixKind
      );
      await execute(
        sql`INSERT INTO kote_fixes (workspace_id,finding_id,kind,builder,content,created_by,simulated,result) VALUES (${req.kote!.workspace.id},${id},${parsed.data.kind},${parsed.data.builder ?? null},${generated.content},${req.kote!.user.id},${generated.simulated},${generated.result})`
      );
      const fix = (
        await query(
          sql`SELECT * FROM kote_fixes WHERE finding_id=${id} ORDER BY id DESC LIMIT 1`
        )
      )[0];
      res.status(201).json({
        fix: {
          ...fix,
          id: Number(fix.id),
          simulated: Boolean(fix.simulated),
        },
      });
    }
  );
  router.get("/monitors", requireAuth, async (req: AuthedRequest, res) => {
    const rows =
      req.kote!.membership.role === "clientViewer"
        ? await query(
            sql`SELECT m.* FROM kote_monitors m JOIN kote_apps a ON a.id=m.app_id WHERE m.workspace_id=${req.kote!.workspace.id} AND a.client_id=${req.kote!.membership.clientId} ORDER BY m.created_at DESC`
          )
        : await query(
            sql`SELECT * FROM kote_monitors WHERE workspace_id=${req.kote!.workspace.id} ORDER BY created_at DESC`
          );
    res.json({ monitors: rows });
  });
  router.post(
    "/monitors",
    requireAuth,
    requireRole("owner", "admin"),
    async (req: AuthedRequest, res) => {
      const p = z
        .object({
          appId: z.number().int().positive(),
          cadence: z.enum(["daily", "weekly"]),
          checks: z.record(z.string(), z.boolean()).optional(),
        })
        .safeParse(req.body);
      if (!p.success)
        return sendError(res, 400, "VALIDATION_ERROR", "Check monitor fields.");
      const app = await scopedApp(req.kote!, p.data.appId);
      if (!app) return sendError(res, 404, "NOT_FOUND", "App not found.");
      const intervalDays = p.data.cadence === "daily" ? 1 : 7;
      await execute(
        sql`INSERT INTO kote_monitors (workspace_id,app_id,cadence,next_run_at,checks) VALUES (${req.kote!.workspace.id},${p.data.appId},${p.data.cadence},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL ${intervalDays} DAY),${JSON.stringify(p.data.checks ?? {})})`
      );
      res.status(201).json({
        monitor: (
          await query(
            sql`SELECT * FROM kote_monitors WHERE workspace_id=${req.kote!.workspace.id} ORDER BY id DESC LIMIT 1`
          )
        )[0],
      });
    }
  );
  router.get("/clients", requireAuth, async (req: AuthedRequest, res) => {
    const rows =
      req.kote!.membership.role === "clientViewer"
        ? await query(
            sql`SELECT * FROM kote_clients WHERE workspace_id=${req.kote!.workspace.id} AND id=${req.kote!.membership.clientId}`
          )
        : await query(
            sql`SELECT * FROM kote_clients WHERE workspace_id=${req.kote!.workspace.id} ORDER BY name`
          );
    res.json({ clients: rows });
  });
  router.post(
    "/clients",
    requireAuth,
    requireRole("owner", "admin"),
    async (req: AuthedRequest, res) => {
      const p = z
        .object({
          name: z.string().trim().min(1).max(200),
          contact: z.string().max(320).optional(),
        })
        .safeParse(req.body);
      if (!p.success)
        return sendError(res, 400, "VALIDATION_ERROR", "Check client fields.");
      await execute(
        sql`INSERT INTO kote_clients (workspace_id,name,contact) VALUES (${req.kote!.workspace.id},${p.data.name},${p.data.contact ?? null})`
      );
      res.status(201).json({
        client: (
          await query(
            sql`SELECT * FROM kote_clients WHERE workspace_id=${req.kote!.workspace.id} ORDER BY id DESC LIMIT 1`
          )
        )[0],
      });
    }
  );
  router.post(
    "/clients/:id/invites",
    requireAuth,
    requireRole("owner", "admin"),
    async (req: AuthedRequest, res) => {
      const clientId = idParam.parse(req.params).id;
      const client = (
        await query(
          sql`SELECT id FROM kote_clients WHERE id=${clientId} AND workspace_id=${req.kote!.workspace.id} LIMIT 1`
        )
      )[0];
      if (!client) return sendError(res, 404, "NOT_FOUND", "Client not found.");
      const parsed = z
        .object({
          email: z.string().email().max(320),
          role: z.literal("clientViewer").optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Enter a valid client email."
        );
      const token = newToken();
      await execute(
        sql`INSERT INTO kote_password_tokens (user_id,kind,token_hash,expires_at,workspace_id,email) VALUES (${req.kote!.user.id},'invite',${hashToken(token)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 7 DAY),${req.kote!.workspace.id},${parsed.data.email.toLowerCase()})`
      );
      res.status(201).json({
        invite: {
          email: parsed.data.email.toLowerCase(),
          clientId,
          role: "clientViewer",
          expiresAt: new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000
          ).toISOString(),
        },
        ...(process.env.DEMO_MODE === "true"
          ? { demoLink: `/invite/${token}` }
          : {}),
      });
    }
  );
  router.get("/alerts", requireAuth, async (req: AuthedRequest, res) => {
    const rows =
      req.kote!.membership.role === "clientViewer"
        ? await query(
            sql`SELECT al.* FROM kote_alerts al JOIN kote_apps a ON a.id=al.app_id WHERE al.workspace_id=${req.kote!.workspace.id} AND a.client_id=${req.kote!.membership.clientId} ORDER BY al.created_at DESC LIMIT 100`
          )
        : await query(
            sql`SELECT * FROM kote_alerts WHERE workspace_id=${req.kote!.workspace.id} ORDER BY created_at DESC LIMIT 100`
          );
    res.json({ alerts: rows, nextCursor: null });
  });
  router.get("/rules", async (_req, res) => {
    const rows = await query(
      sql`SELECT * FROM kote_rules WHERE enabled=true ORDER BY category,id`
    );
    res.json({
      rules: rows.map(r => ({
        ...r,
        confidence: Number(r.confidence),
        references: parseJson(r.references_json),
        fixTemplates: parseJson(r.fix_templates),
      })),
    });
  });
  router.get("/demo-report", async (_req, res) => {
    const scan = (
      await query(
        sql`SELECT * FROM kote_scans WHERE app_id=1 ORDER BY id DESC LIMIT 1`
      )
    )[0];
    const findings = scan
      ? await query(
          sql`SELECT * FROM kote_findings WHERE scan_id=${Number(scan.id)} ORDER BY id`
        )
      : [];
    const app = (
      await query(sql`SELECT * FROM kote_apps WHERE id=1 LIMIT 1`)
    )[0];
    res.json({
      demo: true,
      label: "Demo data — fictional Chai Corner Orders",
      app: app ? appShape(app) : null,
      scan: scan ? scanShape(scan) : null,
      findings: findings.map(findingShape),
    });
  });
  router.get(
    "/admin/system",
    requireAuth,
    requireRole("platformAdmin"),
    async (_req, res) => {
      const queued = await query<{ count: number }>(
        sql`SELECT COUNT(*) AS count FROM kote_jobs WHERE status='queued'`
      );
      res.json({
        queueDepth: Number(queued[0]?.count ?? 0),
        scanner: "read-only",
        simulatedPullRequests: true,
      });
    }
  );
  router.get(
    "/admin/demo-apps",
    requireAuth,
    requireRole("platformAdmin"),
    async (_req, res) => {
      const rows = await query(
        sql`SELECT demo_key,issue_key,enabled,updated_at FROM kote_demo_issues ORDER BY demo_key,issue_key`
      );
      res.json({
        demoApps: rows.map(row => ({
          demoKey: row.demo_key,
          issueKey: row.issue_key,
          enabled: Boolean(row.enabled),
          updatedAt: row.updated_at,
        })),
      });
    }
  );
  router.patch(
    "/admin/demo-apps/:demoKey/:issueKey",
    requireAuth,
    requireRole("platformAdmin"),
    async (req, res) => {
      const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
      if (!parsed.success)
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "enabled must be a boolean."
        );
      const demoKey = z
        .string()
        .regex(/^[a-z-]+$/)
        .parse(req.params.demoKey);
      const issueKey = z
        .string()
        .regex(/^[A-Za-z]+$/)
        .parse(req.params.issueKey);
      await (
        await import("./db")
      ).setDemoIssue(demoKey, issueKey, parsed.data.enabled);
      res.json({ demoKey, issueKey, enabled: parsed.data.enabled });
    }
  );
  router.get("/videos", async (_req, res) => {
    try {
      const raw = await readFile(
        path.resolve(process.cwd(), "film/media.json"),
        "utf8"
      );
      res.json(JSON.parse(raw));
    } catch {
      res.json({
        videos: [],
        message:
          "Film metadata will appear here after the media manifest is published.",
      });
    }
  });
  router.get(
    "/reports/:id.json",
    requireAuth,
    async (req: AuthedRequest, res) => {
      const scan = await scopedScan(req.kote!, idParam.parse(req.params).id);
      if (!scan) return sendError(res, 404, "NOT_FOUND", "Report not found.");
      const findings = await query(
        sql`SELECT * FROM kote_findings WHERE scan_id=${Number(scan.id)} AND workspace_id=${req.kote!.workspace.id}`
      );
      res.json({
        scan: scanShape(scan),
        findings: findings.map(findingShape),
        whatWeChecked: [
          "ownership",
          "read-only discovery",
          "headers",
          "bundles",
          "access",
        ],
        limitations: [
          "Automated checks cannot prove business logic or app safety.",
        ],
      });
    }
  );
  return router;
}

async function listApps(auth: Auth): Promise<Record<string, unknown>[]> {
  const rows =
    auth.membership.role === "clientViewer"
      ? await query(
          sql`SELECT a.* FROM kote_apps a WHERE a.workspace_id=${auth.workspace.id} AND a.client_id=${auth.membership.clientId} ORDER BY a.risk_level,a.name`
        )
      : await query(
          sql`SELECT * FROM kote_apps WHERE workspace_id=${auth.workspace.id} ORDER BY name`
        );
  return rows.map(appShape);
}
async function scopedApp(
  auth: Auth,
  id: number
): Promise<Record<string, unknown> | undefined> {
  const rows =
    auth.membership.role === "clientViewer"
      ? await query(
          sql`SELECT * FROM kote_apps WHERE id=${id} AND workspace_id=${auth.workspace.id} AND client_id=${auth.membership.clientId} LIMIT 1`
        )
      : await query(
          sql`SELECT * FROM kote_apps WHERE id=${id} AND workspace_id=${auth.workspace.id} LIMIT 1`
        );
  return rows[0];
}
async function scopedScan(
  auth: Auth,
  id: number
): Promise<Record<string, unknown> | undefined> {
  const rows = await query(
    sql`SELECT * FROM kote_scans WHERE id=${id} AND workspace_id=${auth.workspace.id} LIMIT 1`
  );
  if (!rows[0]) return undefined;
  if (
    auth.membership.role === "clientViewer" &&
    !(await scopedApp(auth, Number(rows[0].app_id)))
  )
    return undefined;
  return rows[0];
}

export function installKoteCookieParser(app: Express): void {
  app.use((req, _res, next) => {
    const parsed: Record<string, string> = {};
    for (const pair of (req.headers.cookie ?? "").split(";")) {
      const index = pair.indexOf("=");
      if (index > 0)
        parsed[pair.slice(0, index).trim()] = decodeURIComponent(
          pair.slice(index + 1).trim()
        );
    }
    req.cookies = parsed;
    next();
  });
}

export function installKoteApi(app: Express): void {
  installKoteCookieParser(app);
  app.use("/api/v1", createKoteApi());
}
