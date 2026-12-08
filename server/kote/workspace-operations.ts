/*!
 * Kote workspace operations · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { authFromRequest, type ResourceAuth } from "./resources";
import { execute, hashToken, newToken, query } from "./db";
import { sameRequestOrigin } from "./request-security";
import {
  deleteWorkspace,
  resetDemoWorkspace,
  WorkspaceLifecycleError,
} from "./workspace-lifecycle";
import {
  encryptCapabilityPayload,
  isPlatformAdminExceptionPath,
} from "./privacy";

const roleSchema = z.enum(["admin", "member"]);
const inviteSchema = z
  .object({ email: z.string().email().max(320), role: roleSchema })
  .strict();
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: z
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
      ),
  })
  .strict();
const integrationSchema = z
  .object({
    kind: z.literal("github"),
    enabled: z.boolean(),
    repoUrl: z.string().url().max(2048).optional(),
  })
  .strict();
const switchSchema = z
  .object({ workspaceId: z.coerce.number().int().positive() })
  .strict();
const typedSchema = z
  .object({ typedConfirm: z.string().trim().min(1).max(200) })
  .strict();

type Row = Record<string, unknown>;
type RequestWithAuth = Request & { workspaceAuth?: ResourceAuth };
const num = (v: unknown): number =>
  Number.isFinite(Number(v)) ? Number(v) : 0;
const json = (v: unknown): unknown => {
  if (typeof v !== "string") return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};
const error = (
  res: Response,
  status: number,
  code: string,
  message: string
): void => {
  res.status(status).json({ error: { code, message } });
};
const redact = (value: unknown, key = ""): unknown => {
  if (value == null) return value;
  if (
    /(password|token|secret|private.?key|authorization|api.?key|credential|ciphertext|auth.?tag|iv)/i.test(
      key
    )
  )
    return typeof value === "string" ? "[REDACTED]" : null;
  if (Array.isArray(value)) return value.map(item => redact(item, key));
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Row).map(([k, v]) => [k, redact(v, k)])
    );
  return value;
};
const middleware = async (
  req: RequestWithAuth,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (
      ["POST", "PATCH", "DELETE"].includes(req.method) &&
      req.cookies?.kt_session &&
      !sameRequestOrigin(req)
    )
      return error(
        res,
        403,
        "CSRF_REJECTED",
        "The request origin could not be verified."
      );
    const auth = await authFromRequest(req);
    if (!auth) return error(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    if (
      auth.user.platformRole === "platformAdmin" &&
      !isPlatformAdminExceptionPath(req.path)
    )
      return error(
        res,
        403,
        "FORBIDDEN",
        "Platform administrators may use admin resources only."
      );
    req.workspaceAuth = auth;
    next();
  } catch {
    error(
      res,
      503,
      "DATABASE_UNAVAILABLE",
      "Authentication is temporarily unavailable."
    );
  }
};
const allow =
  (...roles: string[]) =>
  (req: RequestWithAuth, res: Response, next: NextFunction): void => {
    const auth = req.workspaceAuth;
    if (
      !auth ||
      (auth.user.platformRole === "platformAdmin" &&
        !roles.includes("platformAdmin")) ||
      (auth.user.platformRole !== "platformAdmin" &&
        !roles.includes(auth.membership.role))
    )
      return error(
        res,
        403,
        "FORBIDDEN",
        "Your role cannot perform this action."
      );
    next();
  };
const stepUp = async (req: RequestWithAuth): Promise<boolean> => {
  const token = req.cookies?.kt_session;
  if (!token) return false;
  return (
    (
      await query(
        sql`SELECT id FROM kote_sessions WHERE token_hash=${hashToken(token)} AND step_up_until>CURRENT_TIMESTAMP LIMIT 1`
      )
    ).length > 0
  );
};
const workspaceShape = (row: Row): Row => ({
  id: num(row.id),
  name: row.name,
  plan: row.plan,
  agency: Boolean(row.agency),
  watermarkOn: Boolean(row.watermark_on),
});

export function mountWorkspaceOperations(router: Router): Router {
  router.use(
    [
      "/team",
      "/account/password",
      "/auth/change-password",
      "/integrations",
      "/workspaces",
      "/auth/workspace-switch",
      "/data/export",
      "/workspace",
    ],
    middleware
  );
  router.get(
    "/team",
    allow("owner", "admin", "member"),
    async (req: RequestWithAuth, res) => {
      const auth = req.workspaceAuth!;
      const members = await query(
        sql`SELECT m.id,m.user_id,m.role,m.client_id,u.email,u.name,u.created_at FROM kote_memberships m JOIN kote_users u ON u.id=m.user_id WHERE m.workspace_id=${auth.workspace.id} ORDER BY u.name`
      );
      res.json({
        members: members.map(row => ({
          id: num(row.id),
          userId: num(row.user_id),
          email: row.email,
          name: row.name,
          role: row.role,
          clientId: row.client_id == null ? null : num(row.client_id),
          createdAt: row.created_at,
        })),
      });
    }
  );
  router.post(
    "/team/invites",
    allow("owner", "admin"),
    async (req: RequestWithAuth, res) => {
      const parsed = inviteSchema.safeParse(req.body);
      if (
        !parsed.success ||
        (req.workspaceAuth!.membership.role === "admin" &&
          parsed.data?.role === "admin")
      )
        return error(
          res,
          400,
          "VALIDATION_ERROR",
          "Choose a permitted team role and valid email."
        );
      const email = parsed.data.email.toLowerCase();
      const token = newToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      let outboxPayload: ReturnType<typeof encryptCapabilityPayload>;
      try {
        outboxPayload = encryptCapabilityPayload(
          {
            email,
            role: parsed.data.role,
            invitePath: `/invite/${token}`,
            delivery: "simulated",
          },
          {
            kind: "workspace.invite",
            workspaceId: req.workspaceAuth!.workspace.id,
            userId: req.workspaceAuth!.user.id,
          }
        );
      } catch {
        return error(
          res,
          503,
          "OUTBOX_UNAVAILABLE",
          "Invitation delivery is temporarily unavailable."
        );
      }
      await execute(
        sql`INSERT INTO kote_password_tokens (user_id,kind,token_hash,expires_at,workspace_id,email,invite_role,invite_client_id) VALUES (${req.workspaceAuth!.user.id},'invite',${hashToken(token)},${expiresAt},${req.workspaceAuth!.workspace.id},${email},${parsed.data.role},NULL)`
      );
      await execute(
        sql`INSERT INTO kote_outbox (workspace_id,user_id,kind,recipient,payload,status) VALUES (${req.workspaceAuth!.workspace.id},${req.workspaceAuth!.user.id},'workspace.invite',${email},${JSON.stringify(outboxPayload)},'queued')`
      );
      res.status(201).json({
        invite: {
          email,
          role: parsed.data.role,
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
  );
  const changePassword = async (
    req: RequestWithAuth,
    res: Response
  ): Promise<void> => {
    const parsed = passwordSchema.safeParse(req.body);
    if (!parsed.success)
      return error(
        res,
        400,
        "VALIDATION_ERROR",
        "Use a unique password with at least 10 characters, a letter, and a digit."
      );
    const row = (
      await query(
        sql`SELECT password_hash FROM kote_users WHERE id=${req.workspaceAuth!.user.id} LIMIT 1`
      )
    )[0];
    if (
      !row ||
      !(await bcrypt.compare(
        parsed.data.currentPassword,
        String(row.password_hash)
      ))
    )
      return error(
        res,
        403,
        "CURRENT_PASSWORD_INVALID",
        "The current password is incorrect."
      );
    await execute(
      sql`UPDATE kote_users SET password_hash=${await bcrypt.hash(parsed.data.newPassword, 12)},failed_logins=0,locked_until=NULL WHERE id=${req.workspaceAuth!.user.id}`
    );
    await execute(
      sql`INSERT INTO kote_audit_log (workspace_id,user_id,action,meta) VALUES (${req.workspaceAuth!.workspace.id},${req.workspaceAuth!.user.id},'auth.password-change',JSON_OBJECT('bcryptCost',12))`
    );
    res.json({ success: true });
  };
  router.post("/account/password", changePassword);
  router.post("/auth/change-password", changePassword);
  router.get("/integrations", async (req: RequestWithAuth, res) => {
    const rows = await query(
      sql`SELECT kind,status,simulated,config,created_at,updated_at FROM kote_integrations WHERE workspace_id=${req.workspaceAuth!.workspace.id} ORDER BY kind`
    );
    const github = rows.find(row => row.kind === "github");
    res.json({
      integrations: [
        {
          kind: "github",
          status: github?.status ?? "disconnected",
          simulated: true,
          config: github ? redact(json(github.config)) : null,
          createdAt: github?.created_at ?? null,
          updatedAt: github?.updated_at ?? null,
        },
      ],
    });
  });
  router.patch(
    "/integrations/github",
    allow("owner", "admin"),
    async (req: RequestWithAuth, res) => {
      const parsed = integrationSchema.safeParse(req.body);
      if (!parsed.success)
        return error(
          res,
          400,
          "VALIDATION_ERROR",
          "GitHub integration accepts only a repository URL and enabled flag."
        );
      const status = parsed.data.enabled
        ? "configured_simulated"
        : "disconnected";
      await execute(
        sql`INSERT INTO kote_integrations (workspace_id,kind,status,simulated,config) VALUES (${req.workspaceAuth!.workspace.id},'github',${status},true,${JSON.stringify({ repoUrl: parsed.data.repoUrl ?? null })}) ON DUPLICATE KEY UPDATE status=VALUES(status),simulated=true,config=VALUES(config)`
      );
      res.json({
        integration: {
          kind: "github",
          status,
          simulated: true,
          externalCalls: false,
          repoUrl: parsed.data.repoUrl ?? null,
        },
      });
    }
  );
  router.get("/integrations/github", async (req: RequestWithAuth, res) => {
    const row = (
      await query(
        sql`SELECT kind,status,simulated,config,created_at,updated_at FROM kote_integrations WHERE workspace_id=${req.workspaceAuth!.workspace.id} AND kind='github' LIMIT 1`
      )
    )[0];
    res.json({
      integration: {
        kind: "github",
        status: row?.status ?? "disconnected",
        simulated: true,
        externalCalls: false,
        config: row ? redact(json(row.config)) : null,
      },
    });
  });
  router.get("/workspaces", async (req: RequestWithAuth, res) => {
    const memberships = await query(
      sql`SELECT m.workspace_id,m.role,m.client_id,w.id,w.name,w.plan,w.agency,w.watermark_on FROM kote_memberships m JOIN kote_workspaces w ON w.id=m.workspace_id WHERE m.user_id=${req.workspaceAuth!.user.id} ORDER BY w.id`
    );
    const workspaces = await Promise.all(
      memberships.map(async workspace => {
        const members =
          req.workspaceAuth!.membership.role === "clientViewer"
            ? [
                {
                  user_id: req.workspaceAuth!.user.id,
                  role: workspace.role,
                  client_id: workspace.client_id,
                  email: req.workspaceAuth!.user.email,
                  name: req.workspaceAuth!.user.name,
                },
              ]
            : await query(
                sql`SELECT m.user_id,m.role,m.client_id,u.email,u.name FROM kote_memberships m JOIN kote_users u ON u.id=m.user_id WHERE m.workspace_id=${num(workspace.workspace_id)} ORDER BY u.name`
              );
        return {
          workspace: workspaceShape(workspace),
          membership: {
            role: workspace.role,
            clientId:
              workspace.client_id == null ? null : num(workspace.client_id),
          },
          members: members.map(member => ({
            userId: num(member.user_id),
            email: member.email,
            name: member.name,
            role: member.role,
            clientId: member.client_id == null ? null : num(member.client_id),
          })),
        };
      })
    );
    res.json({ workspaces });
  });
  router.post("/auth/workspace-switch", async (req: RequestWithAuth, res) => {
    const parsed = switchSchema.safeParse(req.body);
    if (!parsed.success)
      return error(res, 400, "VALIDATION_ERROR", "Choose a valid workspace.");
    const membership = (
      await query(
        sql`SELECT m.workspace_id,m.role,m.client_id,w.* FROM kote_memberships m JOIN kote_workspaces w ON w.id=m.workspace_id WHERE m.user_id=${req.workspaceAuth!.user.id} AND m.workspace_id=${parsed.data.workspaceId} LIMIT 1`
      )
    )[0];
    if (!membership)
      return error(
        res,
        404,
        "NOT_FOUND",
        "Workspace not found for this account."
      );
    const token = req.cookies?.kt_session;
    if (!token) return error(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    await execute(
      sql`UPDATE kote_sessions SET workspace_id=${parsed.data.workspaceId} WHERE user_id=${req.workspaceAuth!.user.id} AND token_hash=${hashToken(token)} AND expires_at>CURRENT_TIMESTAMP`
    );
    res.json({
      workspace: workspaceShape(membership),
      membership: {
        role: membership.role,
        clientId:
          membership.client_id == null ? null : num(membership.client_id),
      },
    });
  });
  const exportWorkspace = async (
    req: RequestWithAuth,
    res: Response
  ): Promise<void> => {
    const auth = req.workspaceAuth!;
    const [
      workspace,
      settings,
      members,
      clients,
      apps,
      scans,
      findings,
      activity,
    ] = await Promise.all([
      query(
        sql`SELECT id,name,plan,agency,watermark_on,created_at,updated_at FROM kote_workspaces WHERE id=${auth.workspace.id} LIMIT 1`
      ),
      query(
        sql`SELECT workspace_id,retention_days,notifications,created_at,updated_at FROM kote_workspace_settings WHERE workspace_id=${auth.workspace.id} LIMIT 1`
      ),
      query(
        sql`SELECT m.workspace_id,m.user_id,m.role,m.client_id,u.email,u.name,m.created_at FROM kote_memberships m JOIN kote_users u ON u.id=m.user_id WHERE m.workspace_id=${auth.workspace.id}`
      ),
      query(
        sql`SELECT id,name,contact,created_at,updated_at FROM kote_clients WHERE workspace_id=${auth.workspace.id}`
      ),
      query(
        sql`SELECT id,workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,repo_url,tags,risk_level,last_scan_id,verified,created_at,updated_at FROM kote_apps WHERE workspace_id=${auth.workspace.id}`
      ),
      query(
        sql`SELECT id,workspace_id,app_id,profile,consents,status,phase,started_at,finished_at,pages,requests,bytes,error,created_at FROM kote_scans WHERE workspace_id=${auth.workspace.id}`
      ),
      query(
        sql`SELECT id,workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,location,evidence_redacted,status,status_reason,accepted_until,first_seen_scan_id,last_seen_scan_id,fixed_scan_id,created_at,updated_at FROM kote_findings WHERE workspace_id=${auth.workspace.id}`
      ),
      query(
        sql`SELECT id,user_id,action,resource,resource_id,meta,created_at FROM kote_audit_log WHERE workspace_id=${auth.workspace.id} ORDER BY id`
      ),
    ]);
    const payload = redact({
      exportedAt: new Date().toISOString(),
      workspace,
      settings,
      members,
      clients,
      apps,
      scans,
      findings,
      activity,
    });
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=workspace-${auth.workspace.id}-export.json`
    );
    res.type("application/json").send(JSON.stringify(payload));
  };
  router.get("/data/export", allow("owner", "admin"), exportWorkspace);
  router.get("/workspaces/export", allow("owner", "admin"), exportWorkspace);
  const lifecycleError = (res: Response, cause: unknown): void => {
    if (cause instanceof WorkspaceLifecycleError)
      return error(res, cause.status, cause.code, cause.message);
    error(
      res,
      503,
      "DATABASE_UNAVAILABLE",
      "Workspace maintenance is temporarily unavailable."
    );
  };
  const requestedWorkspaceId = (req: RequestWithAuth): number | null => {
    if (!req.params.workspaceId) return req.workspaceAuth!.workspace.id;
    const parsed = z.coerce
      .number()
      .int()
      .positive()
      .safeParse(req.params.workspaceId);
    return parsed.success ? parsed.data : null;
  };
  const deleteWorkspaceRoute = async (
    req: RequestWithAuth,
    res: Response
  ): Promise<void> => {
    const workspaceId = requestedWorkspaceId(req);
    const parsed = typedSchema.safeParse(req.body);
    if (
      workspaceId == null ||
      workspaceId !== req.workspaceAuth!.workspace.id ||
      !parsed.success ||
      !(await stepUp(req)) ||
      parsed.data?.typedConfirm !== req.workspaceAuth!.workspace.name
    )
      return error(
        res,
        403,
        "STEP_UP_OR_CONFIRM_REQUIRED",
        "Recent password confirmation and typed workspace confirmation are required."
      );
    try {
      const result = await deleteWorkspace({
        workspaceId,
        userId: req.workspaceAuth!.user.id,
      });
      res.json({ success: true, deleted: true, ...result });
    } catch (cause) {
      lifecycleError(res, cause);
    }
  };
  router.delete("/workspace", allow("owner"), deleteWorkspaceRoute);
  router.delete(
    "/workspaces/:workspaceId",
    allow("owner"),
    deleteWorkspaceRoute
  );
  const resetDemo = async (
    req: RequestWithAuth,
    res: Response
  ): Promise<void> => {
    const parsed = z
      .object({ typedConfirm: z.enum(["demo1", "demo2"]) })
      .strict()
      .safeParse(req.body);
    if (!parsed.success || !(await stepUp(req)))
      return error(
        res,
        403,
        "STEP_UP_OR_CONFIRM_REQUIRED",
        "Recent password confirmation and typed demo confirmation are required."
      );
    const workspaceId = requestedWorkspaceId(req);
    const expectedDemo = `demo${req.workspaceAuth!.workspace.id}`;
    if (
      workspaceId == null ||
      workspaceId !== req.workspaceAuth!.workspace.id ||
      req.workspaceAuth!.workspace.plan !== "demo" ||
      ![1, 2].includes(req.workspaceAuth!.workspace.id) ||
      parsed.data.typedConfirm !== expectedDemo
    )
      return error(
        res,
        403,
        "DEMO_ONLY",
        "Only the selected demo workspace can be reset with its matching typed confirmation."
      );
    try {
      const result = await resetDemoWorkspace({
        workspaceId,
        userId: req.workspaceAuth!.user.id,
      });
      res.json({ success: true, reset: true, ...result });
    } catch (cause) {
      lifecycleError(res, cause);
    }
  };
  router.post("/workspace/reset-demo", allow("owner"), resetDemo);
  router.post("/workspaces/:workspaceId/reset-demo", allow("owner"), resetDemo);
  return router;
}
