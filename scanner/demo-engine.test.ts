/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import express from "express";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerDemoApps } from "../examples/demo-apps/index";
import { requestCacheKey, scanDemoApp } from "./demo-engine";
import { ScanBudget } from "./safe-scan";

let server: Server;
let origin = "";
let negativeServer: Server;
let negativeOrigin = "";
let fixtureServer: Server;
let fixtureOrigin = "";

function registerOwnershipFixture(
  app: express.Express,
  prefix: string,
  mode: "unknown" | "public" | "shared",
  signInMode: "valid" | "invalid" | "missing-id" = "valid"
): void {
  const rows = {
    unknown: [{ id: "unknown-1", title: "visible without owner metadata" }],
    public: [{ id: "public-1", visibility: "public" }],
    shared: [{ id: "shared-1", owner_id: "shared" }],
  }[mode];
  app.get(`${prefix}/`, (_req, res) =>
    res.type("html").send(`<script src="${prefix}/app.js"></script>`)
  );
  app.get(`${prefix}/app.js`, (_req, res) =>
    res
      .type("application/javascript")
      .send(
        `const fixture={signIn:'${prefix}/api/auth/sign-in',records:'${prefix}/api/orders'}; fetch('${prefix}/api/orders');`
      )
  );
  app.get(`${prefix}/.well-known/kote-verify.txt`, (_req, res) =>
    res.type("text/plain").send("fixture-verified")
  );
  app.post(`${prefix}/api/auth/sign-in`, express.json(), (req, res) => {
    if (signInMode === "invalid")
      return res.status(401).json({ error: "invalid credentials" });
    const users: Record<
      string,
      { password: string; id: string; token: string }
    > = {
      "fixture-a@example.test": {
        password: "fixture",
        id: "fixture-a",
        token: "fixture-token-a",
      },
      "fixture-b@example.test": {
        password: "fixture",
        id: "fixture-b",
        token: "fixture-token-b",
      },
    };
    const user = users[String(req.body?.email ?? "")];
    if (!user || user.password !== req.body?.password)
      return res.status(401).json({ error: "invalid credentials" });
    if (signInMode === "missing-id") return res.json({ token: user.token });
    return res.json({ token: user.token, user: { id: user.id } });
  });
  app.get(`${prefix}/api/orders`, (_req, res) =>
    res.json({ count: rows.length, columns: Object.keys(rows[0]), data: rows })
  );
}

beforeAll(async () => {
  const app = express();
  registerDemoApps(app, { rootDir: `${process.cwd()}/examples/demo-apps` });
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("test server did not start");
  origin = `http://127.0.0.1:${address.port}`;

  const negativeApp = express();
  registerDemoApps(negativeApp, {
    rootDir: `${process.cwd()}/examples/demo-apps`,
    issueStore: { isEnabled: async (_app, issue) => issue !== "idor" },
  });
  negativeServer = createServer(negativeApp);
  await new Promise<void>(resolve =>
    negativeServer.listen(0, "127.0.0.1", resolve)
  );
  const negativeAddress = negativeServer.address();
  if (!negativeAddress || typeof negativeAddress === "string")
    throw new Error("negative test server did not start");
  negativeOrigin = `http://127.0.0.1:${negativeAddress.port}`;

  const fixtureApp = express();
  registerOwnershipFixture(fixtureApp, "/fixture/unknown", "unknown");
  registerOwnershipFixture(fixtureApp, "/fixture/public", "public");
  registerOwnershipFixture(fixtureApp, "/fixture/shared", "shared");
  registerOwnershipFixture(
    fixtureApp,
    "/fixture/invalid",
    "unknown",
    "invalid"
  );
  registerOwnershipFixture(
    fixtureApp,
    "/fixture/missing-id",
    "unknown",
    "missing-id"
  );
  fixtureServer = createServer(fixtureApp);
  await new Promise<void>(resolve =>
    fixtureServer.listen(0, "127.0.0.1", resolve)
  );
  const fixtureAddress = fixtureServer.address();
  if (!fixtureAddress || typeof fixtureAddress === "string")
    throw new Error("ownership fixture server did not start");
  fixtureOrigin = `http://127.0.0.1:${fixtureAddress.port}`;
});
afterAll(() => {
  server.close();
  negativeServer.close();
  fixtureServer.close();
});

const callbacks = () => ({
  phase: async () => undefined,
  request: async () => undefined,
  cancelled: async () => false,
});

describe("response-derived demo scans", () => {
  it("reuses identical session cache keys but isolates different sessions", () => {
    const url = `${origin}/demo-apps/chai-corner/api/orders`;
    expect(requestCacheKey(url, { authorization: "Bearer same" })).toBe(
      requestCacheKey(url, { authorization: "Bearer same" })
    );
    expect(requestCacheKey(url, { authorization: "Bearer B" })).not.toBe(
      requestCacheKey(url, { authorization: "Bearer A" })
    );
    expect(requestCacheKey(url, { apikey: "public-A" })).not.toBe(
      requestCacheKey(url, { apikey: "public-B" })
    );
  });

  it("filters authenticated Chai Corner collections but leaves anonymous public read to Supabase", async () => {
    const anonymous = await fetch(`${origin}/demo-apps/chai-corner/api/orders`);
    expect(anonymous.status).toBe(200);
    expect((await anonymous.json()).data).toHaveLength(3);
    const ravi = await fetch(`${origin}/demo-apps/chai-corner/api/orders`, {
      headers: { authorization: "Bearer demo-session-ravi" },
    });
    expect(ravi.status).toBe(200);
    expect((await ravi.json()).data).toEqual([
      expect.objectContaining({ id: "2", user_id: "ravi" }),
    ]);
  });

  it("finds Chai Corner standard issues without running opt-in checks", async () => {
    const cb = callbacks();
    const budget = new ScanBudget();
    const result = await scanDemoApp(
      origin,
      "/demo-apps/chai-corner/",
      "chai-corner",
      cb.phase,
      cb.request,
      cb.cancelled,
      { budget, ownershipAlreadyVerified: true }
    );
    const ids = new Set(result.findings.map(finding => finding.ruleId));
    expect([...ids].sort()).toEqual(
      expect.arrayContaining([
        "KT-SEC-001",
        "KT-SEC-002",
        "KT-AC-001",
        "KT-EX-001",
        "KT-HD-001",
        "KT-DEP-001",
      ])
    );
    expect(ids.has("KT-SB-001")).toBe(false);
    expect(ids.has("KT-AC-002")).toBe(false);
    const browserRequests = result.requests.filter(request =>
      request.purpose.startsWith("browser crawl")
    );
    expect(browserRequests.length).toBeGreaterThan(0);
    expect(
      browserRequests.every(request =>
        ["GET", "HEAD", "OPTIONS"].includes(request.method)
      )
    ).toBe(true);
    expect(
      browserRequests.every(request =>
        request.url.startsWith(`${origin}/demo-apps/chai-corner/`)
      )
    ).toBe(true);
    expect(
      new Set(
        browserRequests.map(request => `${request.method} ${request.url}`)
      ).size
    ).toBe(browserRequests.length);
    expect(
      result.findings.find(finding => finding.ruleId === "KT-SEC-001")
        ?.evidenceRedacted
    ).toMatchObject({
      sourceMapUrl: `${origin}/demo-apps/chai-corner/app.js.map`,
      originalSource: `${origin}/demo-apps/chai-corner/src/App.tsx`,
      originalLine: 2,
    });
    expect(
      result.findings.find(finding => finding.ruleId === "KT-SEC-001")
        ?.evidenceRedacted.sourceMapUnresolved
    ).toBeUndefined();
    expect(result.requests.length).toBe(budget.requests);
    expect(result.bytes).toBe(budget.bytes);
    expect(
      result.requests.some(request => request.purpose === "verify ownership")
    ).toBe(false);
  }, 30000);

  it("finds actual local count/columns, policy metadata, and two-account IDOR only with opt-in", async () => {
    const cb = callbacks();
    const result = await scanDemoApp(
      origin,
      "/demo-apps/chai-corner/",
      "chai-corner",
      cb.phase,
      cb.request,
      cb.cancelled,
      {
        profile: "full",
        consents: { supabase: true, twoAccount: true },
        testAccounts: [
          { email: "asha@chai.demo", password: "Test@12345", label: "Asha" },
          { email: "ravi@chai.demo", password: "Test@12345", label: "Ravi" },
        ],
        policyExport: {
          tables: [{ name: "orders", rls_enabled: true }],
          policies: [
            {
              table: "orders",
              command: "select",
              roles: ["authenticated"],
              using: "(user_metadata->>'id') = user_id",
            },
          ],
        },
      }
    );
    const ids = new Set(result.findings.map(finding => finding.ruleId));
    expect(ids.has("KT-SB-001")).toBe(true);
    expect(ids.has("KT-SB-003")).toBe(true);
    expect(ids.has("KT-AC-002")).toBe(true);
    expect(
      result.findings.find(finding => finding.ruleId === "KT-SB-001")
        ?.evidenceRedacted
    ).toMatchObject({
      count: 3,
      columns: expect.arrayContaining(["name", "phone"]),
    });
    expect(result.requests.some(request => request.method === "POST")).toBe(
      true
    );
    const accountRequests = result.requests.filter(
      request =>
        request.purpose.includes("two-account check") ||
        request.purpose.includes("account A session")
    );
    expect(accountRequests.every(request => request.method === "GET")).toBe(
      true
    );
    const bAccountRequests = accountRequests.filter(request =>
      request.purpose.includes("record B-owned GET")
    );
    const aAccountRequests = accountRequests.filter(request =>
      request.purpose.includes("account A session")
    );
    expect(bAccountRequests.length).toBeGreaterThanOrEqual(1);
    expect(aAccountRequests.length).toBeGreaterThanOrEqual(1);
    expect(
      aAccountRequests.every(request =>
        bAccountRequests.some(candidate => candidate.url === request.url)
      )
    ).toBe(true);
    const idorFinding = result.findings.find(
      finding => finding.ruleId === "KT-AC-002"
    );
    expect(idorFinding?.location).toEqual({
      path: "/demo-apps/chai-corner/api/orders/2",
    });
    expect(idorFinding?.evidenceRedacted).toMatchObject({
      matchedRecordCount: 1,
      matchedRecordHashes: expect.any(Array),
      ownerFields: ["user_id"],
    });
    expect(
      (idorFinding?.evidenceRedacted.matchedRecordHashes as string[]).every(
        hash => typeof hash === "string"
      )
    ).toBe(true);
    expect(JSON.stringify(idorFinding?.evidenceRedacted)).not.toContain(
      "matchedRecordIds"
    );
    expect(result.checkStates["KT-AC-002"]).toMatchObject({
      status: "checked",
    });
  }, 30000);

  it("checks an IDOR-off denial without reporting a finding", async () => {
    const requests: Array<{
      purpose: string;
      statusCode: number | null;
      url: string;
    }> = [];
    const result = await scanDemoApp(
      negativeOrigin,
      "/demo-apps/chai-corner/",
      "chai-corner",
      async () => undefined,
      async request => {
        requests.push(request);
      },
      async () => false,
      {
        profile: "two-account",
        ownershipAlreadyVerified: true,
        testAccounts: [
          { email: "asha@chai.demo", password: "Test@12345" },
          { email: "ravi@chai.demo", password: "Test@12345" },
        ],
      }
    );
    expect(
      result.findings.some(finding => finding.ruleId === "KT-AC-002")
    ).toBe(false);
    expect(result.checkedRules).toContain("KT-AC-002");
    expect(result.checkStates["KT-AC-002"]).toMatchObject({
      status: "checked",
    });
    expect(result.confirmedAbsentFingerprints).toContain(
      createHash("sha256")
        .update("KT-AC-002|/demo-apps/chai-corner/api/orders/2")
        .digest("hex")
    );
    expect(
      requests.some(
        request =>
          request.purpose === "replay B-owned GET with account A session" &&
          request.url.includes("/demo-apps/chai-corner/api/orders/2") &&
          [401, 403, 404].includes(request.statusCode ?? 0)
      )
    ).toBe(true);
  }, 30000);

  it.each(["unknown", "public", "shared"] as const)(
    "does not manufacture a critical finding for %s/non-owned records",
    async mode => {
      const result = await scanDemoApp(
        fixtureOrigin,
        `/fixture/${mode}/`,
        "chai-corner",
        async () => undefined,
        async () => undefined,
        async () => false,
        {
          profile: "two-account",
          ownershipAlreadyVerified: true,
          testAccounts: [
            { email: "fixture-a@example.test", password: "fixture" },
            { email: "fixture-b@example.test", password: "fixture" },
          ],
        }
      );
      expect(
        result.findings.some(finding => finding.ruleId === "KT-AC-002")
      ).toBe(false);
      expect(result.checkStates["KT-AC-002"]).toMatchObject({
        status: "unresolved",
      });
      expect(result.checkedRules).not.toContain("KT-AC-002");
    },
    30000
  );

  it.each(["invalid", "missing-id"] as const)(
    "marks %s test-account input not-checked",
    async mode => {
      const result = await scanDemoApp(
        fixtureOrigin,
        `/fixture/${mode}/`,
        "chai-corner",
        async () => undefined,
        async () => undefined,
        async () => false,
        {
          profile: "two-account",
          ownershipAlreadyVerified: true,
          testAccounts: [
            { email: "fixture-a@example.test", password: "fixture" },
            { email: "fixture-b@example.test", password: "fixture" },
          ],
        }
      );
      expect(
        result.findings.some(finding => finding.ruleId === "KT-AC-002")
      ).toBe(false);
      expect(result.checkStates["KT-AC-002"]).toMatchObject({
        status: "not-checked",
      });
      expect(result.checkedRules).not.toContain("KT-AC-002");
    },
    30000
  );

  it("keeps Tutorly to its source-map medium and two low header findings", async () => {
    const cb = callbacks();
    const result = await scanDemoApp(
      origin,
      "/demo-apps/tutorly/",
      "tutorly",
      cb.phase,
      cb.request,
      cb.cancelled
    );
    const ids = new Set(result.findings.map(finding => finding.ruleId));
    expect(ids.has("KT-EX-001")).toBe(true);
    expect(
      result.findings
        .filter(finding => finding.severity === "Low")
        .map(finding => finding.ruleId)
        .sort()
    ).toEqual(["KT-HD-004", "KT-HD-005"]);
    expect(ids.has("KT-SEC-001")).toBe(false);
  }, 30000);
});
