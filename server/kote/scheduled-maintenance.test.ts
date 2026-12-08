/*!
 * Scheduled maintenance callback fixtures · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 *
 * These are mocked contract fixtures. They do not contact OAuth, the managed
 * database, the scanner, or the running queue.
 */
import express from "express";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { SignJWT } from "jose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getDb: vi.fn(),
  query: vi.fn(),
  runMaintenance: vi.fn(),
  dbExecute: vi.fn(),
  txExecute: vi.fn(),
}));

vi.mock("../db", () => ({ getDb: state.getDb }));
vi.mock("./db", () => ({ query: state.query }));
vi.mock("./maintenance", () => ({ runMaintenance: state.runMaintenance }));

import {
  handleScheduledMaintenance,
  lookupScheduledTask,
  mountScheduledMaintenanceHandler,
  verifyScheduledTicket,
} from "./scheduled-maintenance";

const SECRET = "fixture-secret";
const PROJECT = "project-fixture";
const TASK = "task-fixture-1";
const dialect = new MySqlDialect();
const sqlText = (statement: unknown): string =>
  dialect
    .sqlToQuery(statement as Parameters<typeof dialect.sqlToQuery>[0])
    .sql.replace(/\s+/g, " ")
    .trim();

async function token(overrides: Record<string, unknown> = {}): Promise<string> {
  return new SignJWT({
    openId: "cron_fixture",
    appId: PROJECT,
    ...overrides,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(typeof overrides.exp === "number" ? overrides.exp : "2h")
    .sign(new TextEncoder().encode(SECRET));
}

function response() {
  const result: {
    statusCode: number;
    body?: Record<string, unknown>;
    headersSent: boolean;
    status: (code: number) => typeof result;
    json: (body: Record<string, unknown>) => typeof result;
  } = {
    statusCode: 200,
    headersSent: false,
    status(code) {
      result.statusCode = code;
      return result;
    },
    json(body) {
      result.body = body;
      result.headersSent = true;
      return result;
    },
  };
  return result;
}

function request(cookie: string, body: unknown = {}) {
  return {
    headers: { cookie: `app_session_id=${encodeURIComponent(cookie)}` },
    body,
  } as never;
}

let runStatus = "accepted";
let runLastResult: unknown = null;
let txStatements: string[] = [];
let claimAffectedRows = 1;
let terminalAffectedRows = 1;

function installTrustedBindingDb(): void {
  runStatus = "accepted";
  runLastResult = null;
  txStatements = [];
  claimAffectedRows = 1;
  terminalAffectedRows = 1;
  state.query.mockImplementation(async statement => {
    const text = sqlText(statement);
    if (text.includes("kote_system_business_bindings"))
      return [
        {
          task_uid: TASK,
          purpose: "maintenance",
          project_id: PROJECT,
          enabled: true,
        },
      ];
    return [];
  });
  state.txExecute.mockImplementation(async statement => {
    const text = sqlText(statement);
    txStatements.push(text);
    if (text.includes("SELECT id,task_uid,invocation_key"))
      return [
        [
          {
            id: 41,
            task_uid: TASK,
            invocation_key: "fixture-key",
            status: runStatus,
            lease_until:
              runStatus === "running" ? new Date(Date.now() + 60_000) : null,
            last_result: runLastResult,
          },
        ],
      ];
    if (text.includes("SET status='running'")) {
      if (claimAffectedRows === 1) runStatus = "running";
      return [{ affectedRows: claimAffectedRows }, []];
    }
    return [{ affectedRows: 1 }, []];
  });
  const db = {
    execute: state.dbExecute,
    transaction: async (
      callback: (tx: { execute: typeof state.txExecute }) => Promise<unknown>
    ) => callback({ execute: state.txExecute }),
  };
  state.getDb.mockResolvedValue(db);
  state.runMaintenance.mockResolvedValue({
    reason: "fixture",
    monitorCandidates: 0,
    queuedScans: 0,
    ownershipStopped: 0,
    expiredInputs: 0,
    expiredShareLinks: 0,
    reopenedAcceptedRisk: 0,
    simulatedOutboxDelivered: 0,
    retentionDeleted: 0,
    skippedWebhookDeliveries: 0,
  });
  state.dbExecute.mockImplementation(async statement => {
    const text = sqlText(statement);
    if (text.includes("SET status=") && text.includes("last_result=")) {
      if (terminalAffectedRows === 1) {
        runStatus = "completed";
        runLastResult = { phase: "completed" };
      }
      return [{ affectedRows: terminalAffectedRows }, []];
    }
    return [{ affectedRows: 1 }, []];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MANUS_PROJECT_ID", PROJECT);
  vi.stubEnv("MANUS_JWT_SECRET", SECRET);
  vi.stubEnv("MANUS_OAUTH_API_URL", "https://oauth.fixture.test");
  installTrustedBindingDb();
});

describe("scheduled maintenance callback fixtures", () => {
  it("rejects a wrong-algorithm JWT", async () => {
    const wrongAlgorithm = await new SignJWT({
      openId: "cron_fixture",
      appId: PROJECT,
    })
      .setProtectedHeader({ alg: "HS512", typ: "JWT" })
      .setExpirationTime("2h")
      .sign(new TextEncoder().encode(SECRET));
    await expect(verifyScheduledTicket(wrongAlgorithm)).rejects.toMatchObject({
      code: "SCHEDULE_AUTH_INVALID",
    });
  });

  it("rejects an expired JWT", async () => {
    const expired = await token({ exp: Math.floor(Date.now() / 1000) - 1 });
    await expect(verifyScheduledTicket(expired)).rejects.toMatchObject({
      code: "SCHEDULE_AUTH_INVALID",
    });
  });

  it("rejects a non-cron openId", async () => {
    const ordinary = await token({ openId: "user_fixture" });
    await expect(verifyScheduledTicket(ordinary)).rejects.toMatchObject({
      code: "SCHEDULE_AUTH_INVALID",
    });
  });

  it("rejects a JWT for another project", async () => {
    const otherProject = await token({ appId: "project-other" });
    await expect(verifyScheduledTicket(otherProject)).rejects.toMatchObject({
      code: "SCHEDULE_AUTH_INVALID",
    });
  });

  it("posts the exact snake_case OAuth lookup body and rejects a mismatched response", async () => {
    const schedulerToken = await token();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          openId: "cron_other",
          projectId: PROJECT,
          taskUid: TASK,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    const verified = await verifyScheduledTicket(schedulerToken);
    await expect(
      lookupScheduledTask(verified, {
        projectId: PROJECT,
        jwtSecret: SECRET,
        oauthUrl: "https://oauth.fixture.test/",
      })
    ).rejects.toMatchObject({ code: "SCHEDULE_LOOKUP_MISMATCH" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://oauth.fixture.test/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jwt_token: schedulerToken,
          project_id: PROJECT,
        }),
      })
    );
  });

  it("rejects an unregistered task binding", async () => {
    state.query.mockResolvedValue([]);
    const schedulerToken = await token();
    const res = response();
    await handleScheduledMaintenance(request(schedulerToken), res as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
    });
    expect(res.statusCode).toBe(403);
    expect(res.body?.error).toMatchObject({ code: "SCHEDULE_NOT_REGISTERED" });
    expect(state.getDb).not.toHaveBeenCalled();
  });

  it("accepts only the trusted returned taskUid binding", async () => {
    const schedulerToken = await token();
    const res = response();
    await handleScheduledMaintenance(request(schedulerToken), res as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
      countQueue: async () => 0,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      accepted: true,
      completed: true,
      status: "completed",
      taskUid: TASK,
    });
    expect(txStatements.some(text => text.includes("FOR UPDATE"))).toBe(true);
  });

  it("fails closed when the claim update affects zero rows", async () => {
    claimAffectedRows = 0;
    const schedulerToken = await token();
    const res = response();
    await handleScheduledMaintenance(request(schedulerToken), res as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
      countQueue: async () => 0,
    });
    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: "LEASE_CLAIM_FAILED",
        message: "Scheduled maintenance was not accepted.",
      },
    });
    expect(state.runMaintenance).not.toHaveBeenCalled();
  });

  it("fails closed when the terminal update affects zero rows", async () => {
    terminalAffectedRows = 0;
    const schedulerToken = await token();
    const res = response();
    await handleScheduledMaintenance(request(schedulerToken), res as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
      countQueue: async () => 0,
    });
    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: "LEASE_LOST",
        message: "Scheduled maintenance was not accepted.",
      },
    });
    expect(res.body?.completed).not.toBe(true);
  });

  it("fails closed when the database disappears before claiming", async () => {
    state.getDb.mockResolvedValue(null);
    const schedulerToken = await token();
    const res = response();
    await handleScheduledMaintenance(request(schedulerToken), res as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
    });
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Scheduled maintenance was not accepted.",
      },
    });
  });

  it("ignores forged body identifiers and never selects work from the request body", async () => {
    const schedulerToken = await token();
    const res = response();
    await handleScheduledMaintenance(
      request(schedulerToken, {
        taskUid: "attacker-task",
        workspaceId: 999999,
      }),
      res as never,
      {
        lookup: async () => ({
          openId: "cron_fixture",
          projectId: PROJECT,
          taskUid: TASK,
        }),
        countQueue: async () => 0,
      }
    );
    expect(res.body?.taskUid).toBe(TASK);
    expect(JSON.stringify(res.body)).not.toContain("attacker-task");
    expect(JSON.stringify(res.body)).not.toContain("999999");
    expect(state.query).toHaveBeenCalledOnce();
  });

  it("returns in-progress for a concurrent callback and replays a terminal result idempotently", async () => {
    const schedulerToken = await token();
    let releaseFirstWork!: () => void;
    const firstWork = new Promise<void>(resolve => {
      releaseFirstWork = resolve;
    });
    state.runMaintenance.mockImplementationOnce(async () => {
      await firstWork;
      return {
        reason: "fixture",
        monitorCandidates: 0,
        queuedScans: 0,
        ownershipStopped: 0,
        expiredInputs: 0,
        expiredShareLinks: 0,
        reopenedAcceptedRisk: 0,
        simulatedOutboxDelivered: 0,
        retentionDeleted: 0,
        skippedWebhookDeliveries: 0,
      };
    });
    const first = response();
    const firstPromise = handleScheduledMaintenance(request(schedulerToken), first as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
      countQueue: async () => 0,
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(first.headersSent).toBe(false);
    runStatus = "running";
    const concurrent = response();
    await handleScheduledMaintenance(
      request(schedulerToken),
      concurrent as never,
      {
        lookup: async () => ({
          openId: "cron_fixture",
          projectId: PROJECT,
          taskUid: TASK,
        }),
        countQueue: async () => 0,
      }
    );
    expect(concurrent.statusCode).toBe(202);
    expect(concurrent.body).toMatchObject({
      accepted: true,
      completed: false,
      status: "in_progress",
    });

    runStatus = "completed";
    runLastResult = { phase: "completed", queueRemaining: 0 };
    const replay = response();
    await handleScheduledMaintenance(request(schedulerToken), replay as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
      countQueue: async () => 0,
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.body).toMatchObject({
      accepted: true,
      completed: true,
      status: "completed",
      lastResult: { phase: "completed" },
    });
    releaseFirstWork();
    await firstPromise;
    expect(first.statusCode).toBe(200);
    expect(first.body).toMatchObject({
      completed: true,
      status: "completed",
    });
  });

  it("keeps the claiming response open and reports bounded queue-drain metadata", async () => {
    const schedulerToken = await token();
    const res = response();
    let clock = 0;
    const countQueue = vi.fn().mockResolvedValue(1);
    const pending = handleScheduledMaintenance(request(schedulerToken), res as never, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
      countQueue,
      now: () => clock,
      sleep: async milliseconds => {
        clock += milliseconds;
      },
    });

    await pending;

    expect(res.headersSent).toBe(true);
    expect(res.statusCode).toBe(504);
    expect(res.body).toMatchObject({
      accepted: true,
      completed: false,
      status: "timed_out",
      lastResult: {
        phase: "queue_drain_window_exceeded",
        queueRemaining: 1,
        errorCode: "QUEUE_DRAIN_WINDOW_EXCEEDED",
      },
    });
    expect(countQueue).toHaveBeenCalled();
    expect(clock).toBe(20_000);
  });

  it("mounts the callback at the parent-owned scheduled path", async () => {
    const app = express();
    const router = express.Router();
    mountScheduledMaintenanceHandler(router, {
      lookup: async () => ({
        openId: "cron_fixture",
        projectId: PROJECT,
        taskUid: TASK,
      }),
      countQueue: async () => 0,
    });
    app.use(router);
    const routes = (
      router as unknown as { stack: Array<{ route?: { path?: string } }> }
    ).stack;
    expect(
      routes.some(layer => layer.route?.path === "/api/scheduled/maintenance")
    ).toBe(true);
  });
});
