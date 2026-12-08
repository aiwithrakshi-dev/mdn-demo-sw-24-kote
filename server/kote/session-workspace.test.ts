/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  execute: vi.fn(),
  getDb: vi.fn(),
  query: vi.fn(),
}));

vi.mock("../db", () => ({ getDb: state.getDb }));
vi.mock("./db", () => ({
  execute: state.execute,
  hashToken: (value: string) => `fixture-hash:${value}`,
  newToken: () => "fixture-token",
  query: state.query,
  redactSecret: (value: string) => ({
    display: `${value.slice(0, 2)}…${value.slice(-2)}`,
    hash: `fixture-hash:${value}`,
  }),
}));

import { createKoteApi } from "./api";

const dialect = new MySqlDialect();
const sqlText = (statement: unknown): string =>
  dialect
    .sqlToQuery(statement as Parameters<typeof dialect.sqlToQuery>[0])
    .sql.replace(/\s+/g, " ")
    .trim();

type FixtureRow = Record<string, unknown>;
type Fixture = {
  session: FixtureRow;
  memberships: FixtureRow[];
};

type MockResponse = {
  statusCode: number;
  body?: Record<string, unknown>;
  status: (code: number) => MockResponse;
  json: (body: Record<string, unknown>) => MockResponse;
};

function response(): MockResponse {
  const result: MockResponse = {
    statusCode: 200,
    status(code) {
      result.statusCode = code;
      return result;
    },
    json(body) {
      result.body = body;
      return result;
    },
  };
  return result;
}

function membership(
  workspaceId: string,
  role: string,
  name: string,
  clientId: string | null = null
): FixtureRow {
  return {
    workspace_id: workspaceId,
    role,
    client_id: clientId,
    id: workspaceId,
    name,
    plan: "demo",
    agency: 1,
    watermark_on: 1,
  };
}

let fixture: Fixture;

beforeEach(() => {
  vi.clearAllMocks();
  fixture = {
    session: {
      user_id: "41",
      workspace_id: "20",
      email: "member@example.test",
      name: "Fixture Member",
      platform_role: "user",
      theme: "light",
      expires_at: new Date(Date.now() + 60_000),
    },
    memberships: [
      membership("30", "admin", "Second Workspace"),
      membership("20", "member", "Selected Workspace"),
    ],
  };
  state.query.mockImplementation(async statement => {
    const text = sqlText(statement);
    if (text.includes("FROM kote_sessions s JOIN kote_users u"))
      return [fixture.session];
    if (text.includes("FROM kote_memberships m JOIN kote_workspaces w")) {
      return !text.includes("ORDER BY m.workspace_id")
        ? fixture.memberships.filter(
            row => String(row.workspace_id) === String(fixture.session.workspace_id)
          )
        : fixture.memberships;
    }
    throw new Error(`Unexpected fixture query: ${text}`);
  });
  state.execute.mockResolvedValue(undefined);
});

async function invokeAuthMe(): Promise<MockResponse> {
  const router = createKoteApi();
  const route = (
    router as unknown as {
      stack: Array<{
        route?: {
          path: string;
          stack: Array<{ handle: (req: unknown, res: unknown, next: () => void) => unknown }>;
        };
      }>;
    }
  ).stack.find(layer => layer.route?.path === "/auth/me");
  if (!route?.route?.stack[0]) throw new Error("auth/me handler was not mounted");
  const req = {
    cookies: { kt_session: "fixture-session" },
    method: "GET",
    path: "/auth/me",
  };
  const res = response();
  await route.route.stack[0].handle(req, res, () => undefined);
  return res;
}

describe("legacy auth/me session workspace binding", () => {
  it("returns the session-selected workspace and role, not the first membership", async () => {
    const result = await invokeAuthMe();

    expect(result.statusCode).toBe(200);
    expect(result.body).toEqual({
      user: {
        id: 41,
        email: "member@example.test",
        name: "Fixture Member",
        role: "member",
        theme: "light",
      },
      workspace: {
        id: 20,
        name: "Selected Workspace",
        plan: "demo",
        agency: true,
        watermarkOn: true,
      },
    });
    const sessionSql = sqlText(state.query.mock.calls[0][0]);
    const membershipSql = sqlText(state.query.mock.calls[1][0]);
    expect(sessionSql).toContain("s.workspace_id");
    expect(membershipSql).toContain("m.workspace_id=?");
    expect(membershipSql).not.toContain("ORDER BY m.workspace_id");
  });

  it.each([
    ["deleted", []],
    ["unauthorized", [membership("30", "admin", "Another Workspace")]],
  ])(
    "returns 401 when the %s selected workspace has no current binding",
    async (_reason, memberships) => {
      fixture.session.workspace_id = "20";
      fixture.memberships = memberships;

      const result = await invokeAuthMe();

      expect(result.statusCode).toBe(401);
      expect(result.body).toEqual({
        error: { code: "AUTH_REQUIRED", message: "Sign in to continue." },
      });
      expect(state.execute).not.toHaveBeenCalled();
    }
  );

  it("keeps the same user identity while auth/me follows a switched session workspace", async () => {
    const beforeSwitch = await invokeAuthMe();
    fixture.session.workspace_id = "30";
    fixture.memberships = [
      membership("30", "admin", "Second Workspace"),
      membership("20", "member", "Selected Workspace"),
    ];
    const afterSwitch = await invokeAuthMe();

    expect(beforeSwitch.body?.user).toMatchObject({
      id: 41,
      email: "member@example.test",
      name: "Fixture Member",
    });
    expect(afterSwitch.body?.user).toMatchObject({
      id: 41,
      email: "member@example.test",
      name: "Fixture Member",
    });
    expect(afterSwitch.body?.workspace).toMatchObject({
      id: 30,
      name: "Second Workspace",
    });
    expect(afterSwitch.body?.user).toMatchObject({ role: "admin" });
    expect(state.execute).toHaveBeenCalledTimes(2);
  });

  it("keeps platform admins platform-admin-only instead of impersonating a workspace", async () => {
    fixture.session.platform_role = "platformAdmin";
    fixture.session.workspace_id = "20";
    fixture.memberships = [membership("20", "admin", "Customer Workspace")];

    const result = await invokeAuthMe();

    expect(result.statusCode).toBe(200);
    expect(result.body?.user).toMatchObject({
      id: 41,
      role: "platformAdmin",
    });
    expect(result.body).not.toHaveProperty("workspace");
  });
});
