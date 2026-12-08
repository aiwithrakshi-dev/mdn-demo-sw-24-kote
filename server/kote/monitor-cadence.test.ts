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

function monitorHandler(): (req: unknown, res: unknown, next: () => void) => unknown {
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
  ).stack.find(
    layer => layer.route?.path === "/monitors" && layer.route.stack.length === 3
  );
  const handler = route?.route?.stack.at(-1)?.handle;
  if (!handler) throw new Error("monitor POST handler was not mounted");
  return handler;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.query.mockResolvedValue([
    {
      id: "5",
      workspace_id: "20",
      client_id: null,
      name: "Fixture app",
      origin: "https://fixture.example.test",
      scope_path: "/",
    },
  ]);
  state.execute.mockResolvedValue(undefined);
});

describe("API monitor cadence scheduling", () => {
  it.each([
    ["daily", 1],
    ["weekly", 7],
  ] as const)("uses %s as a %s-day parameterized interval", async (cadence, days) => {
    const req = {
      body: { appId: 5, cadence },
      kote: {
        user: { id: 41, email: "owner@example.test", name: "Fixture Owner", platformRole: "user" },
        workspace: { id: 20, name: "Fixture Workspace", plan: "demo", agency: true, watermarkOn: true },
        membership: { role: "owner", clientId: null },
      },
    };
    const res = response();
    await monitorHandler()(req, res, () => undefined);

    expect(res.statusCode).toBe(201);
    const insert = sqlText(state.execute.mock.calls[0][0]);
    expect(insert).toContain("DATE_ADD(CURRENT_TIMESTAMP,INTERVAL ? DAY)");
    expect(insert).not.toContain("INTERVAL 1 DAY");
    expect(dialect.sqlToQuery(state.execute.mock.calls[0][0]).params).toContain(days);
  });
});
