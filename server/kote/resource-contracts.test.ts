/*!
 * Kote resource contract fixtures · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 *
 * These tests use mocked Express/Drizzle boundaries only. They do not contact
 * the database, HTTP services, the running server, or the scanner.
 */
import express from "express";
import supertest from "supertest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  execute: vi.fn(),
  query: vi.fn(),
  getDb: vi.fn(),
  hashToken: vi.fn((value: string) => `hash:${value}`),
  role: "owner",
  platformRole: "user",
  workspaceId: 7,
  userId: 21,
  stepUp: true,
  appVisible: true,
  accountCount: 2,
  executed: [] as string[],
  queried: [] as string[],
}));

vi.mock("../db", () => ({ getDb: state.getDb }));
vi.mock("./db", () => ({
  execute: state.execute,
  hashToken: state.hashToken,
  newToken: vi.fn(),
  query: state.query,
}));
vi.mock("./scan-evidence", () => ({
  buildScanEvidence: vi.fn(() => ({ checkedRules: [] })),
}));
vi.mock("./request-security", () => ({
  sameRequestOrigin: vi.fn(() => true),
}));
vi.mock("./core-scan", () => ({
  checkTargetedRecheckInputs: vi.fn(),
  createQueuedScan: vi.fn(),
  sourceScanPolicy: vi.fn(() => ({ profile: "standard", consents: {} })),
}));
vi.mock("./privacy", () => ({
  boundedBcryptCompare: vi.fn(),
  encryptCapabilityPayload: vi.fn(),
  isPlatformAdminExceptionPath: vi.fn(() => false),
  isSharePasswordLocked: vi.fn(() => false),
  nextSharePasswordState: vi.fn(),
}));

import { mountResourceRoutes } from "./resources";

const dialect = new MySqlDialect();
const sqlText = (statement: unknown): string =>
  dialect
    .sqlToQuery(statement as Parameters<typeof dialect.sqlToQuery>[0])
    .sql.replace(/\s+/g, " ")
    .trim();

function fixtureApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.cookies = { kt_session: "fixture-session" };
    next();
  });
  app.use("/api/v1", mountResourceRoutes(express.Router()));
  return app;
}

function configureQuery(): void {
  state.query.mockImplementation(async statement => {
    const text = sqlText(statement);
    state.queried.push(text);
    if (text.includes("FROM kote_sessions s JOIN kote_users")) {
      return [
        {
          session_id: 301,
          user_id: state.userId,
          workspace_id: state.workspaceId,
          expires_at: new Date(Date.now() + 60_000),
          email: "owner@example.test",
          name: "Fixture Owner",
          platform_role: state.platformRole,
        },
      ];
    }
    if (text.includes("FROM kote_memberships m JOIN kote_workspaces")) {
      return [
        {
          workspace_id: state.workspaceId,
          role: state.role,
          client_id: null,
          name: "Fixture Workspace",
          plan: "pro",
          agency: false,
          watermark_on: true,
        },
      ];
    }
    if (text.includes("step_up_until>CURRENT_TIMESTAMP"))
      return state.stepUp ? [{ id: 301 }] : [];
    if (text.includes("FROM kote_apps WHERE"))
      return state.appVisible ? [{ id: 42, workspace_id: state.workspaceId }] : [];
    if (text.includes("COUNT(*) AS count FROM kote_test_accounts"))
      return [{ count: state.accountCount }];
    return [];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "owner";
  state.platformRole = "user";
  state.workspaceId = 7;
  state.userId = 21;
  state.stepUp = true;
  state.appVisible = true;
  state.accountCount = 2;
  state.executed = [];
  state.queried = [];
  configureQuery();
  state.execute.mockImplementation(async statement => {
    state.executed.push(sqlText(statement));
    return [];
  });
});

describe("test-account collection DELETE contract", () => {
  it("clears only the authorized workspace/app scope and returns no credentials", async () => {
    const response = await supertest(fixtureApp())
      .delete("/api/v1/apps/42/test-accounts")
      .set("Cookie", "kt_session=fixture-session");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true });
    expect(state.executed.some(sql => sql.includes("DELETE FROM kote_test_accounts"))).toBe(true);
    expect(
      state.executed.some(
        sql =>
          sql.includes("workspace_id=?") &&
          sql.includes("app_id=?") &&
          sql.includes("DELETE FROM kote_test_accounts")
      )
    ).toBe(true);
    expect(
      state.executed.some(
        sql =>
          sql.includes("INSERT INTO kote_audit_log") &&
          sql.includes("test_accounts.cleared") &&
          sql.includes("deletedCount")
      )
    ).toBe(true);
    expect([...state.queried, ...state.executed].join("\n")).not.toMatch(
      /password|ciphertext|auth_tag|secret/i
    );
  });

  it("is idempotent when the scoped collection is already empty", async () => {
    state.accountCount = 0;
    const request = supertest(fixtureApp());

    const first = await request
      .delete("/api/v1/apps/42/test-accounts")
      .set("Cookie", "kt_session=fixture-session");
    const second = await request
      .delete("/api/v1/apps/42/test-accounts")
      .set("Cookie", "kt_session=fixture-session");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body).toEqual({ success: true });
    expect(second.body).toEqual({ success: true });
    expect(
      state.executed.filter(sql => sql.includes("DELETE FROM kote_test_accounts"))
    ).toHaveLength(2);
    expect(
      state.executed.filter(sql => sql.includes("test_accounts.cleared"))
    ).toHaveLength(2);
  });

  it.each([
    ["member", "FORBIDDEN", "Your role cannot perform this action."],
    ["clientViewer", "FORBIDDEN", "Your role cannot perform this action."],
  ])("denies %s without touching credentials", async (role, code, message) => {
    state.role = role;
    const response = await supertest(fixtureApp())
      .delete("/api/v1/apps/42/test-accounts")
      .set("Cookie", "kt_session=fixture-session");

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: { code, message } });
    expect(state.executed.some(sql => sql.includes("DELETE FROM kote_test_accounts"))).toBe(false);
  });

  it("rejects a platform administrator on the ordinary workspace resource path", async () => {
    state.platformRole = "platformAdmin";
    const response = await supertest(fixtureApp())
      .delete("/api/v1/apps/42/test-accounts")
      .set("Cookie", "kt_session=fixture-session");

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: {
        code: "FORBIDDEN",
        message: "Platform administrators may use admin resources only.",
      },
    });
    expect(state.executed.some(sql => sql.includes("DELETE FROM kote_test_accounts"))).toBe(false);
  });

  it("requires a recent step-up before app lookup or deletion", async () => {
    state.stepUp = false;
    const response = await supertest(fixtureApp())
      .delete("/api/v1/apps/42/test-accounts")
      .set("Cookie", "kt_session=fixture-session");

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: {
        code: "STEP_UP_REQUIRED",
        message: "Confirm your password before deleting test credentials.",
      },
    });
    expect(state.queried.some(sql => sql.includes("FROM kote_apps WHERE"))).toBe(false);
    expect(state.executed.some(sql => sql.includes("DELETE FROM kote_test_accounts"))).toBe(false);
  });

  it.each(["workspace-hidden", "app-hidden"])(
    "returns the same 404 app-visibility error for %s",
    async () => {
      state.appVisible = false;
      const response = await supertest(fixtureApp())
        .delete("/api/v1/apps/42/test-accounts")
        .set("Cookie", "kt_session=fixture-session");

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: { code: "NOT_FOUND", message: "App not found." },
      });
      expect(state.executed.some(sql => sql.includes("DELETE FROM kote_test_accounts"))).toBe(false);
      expect(state.executed.some(sql => sql.includes("test_accounts.cleared"))).toBe(false);
    }
  );
});
