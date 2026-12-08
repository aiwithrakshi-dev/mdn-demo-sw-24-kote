/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  inExactScope,
  isPrivateAddress,
  redactRequestUrl,
  redactResponseEvidence,
  safeGet,
  safeRequest,
  safeSignIn,
  ScanBudget,
} from "./safe-scan";

let server: Server;
let origin = "";
beforeAll(async () => {
  server = createServer((_req, res) => {
    res.setHeader("content-type", "text/plain");
    if (_req.url === "/api/auth/sign-in") {
      const chunks: Buffer[] = [];
      _req.on("data", chunk => chunks.push(Buffer.from(chunk)));
      _req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (body.email === "invalid@example.test") {
          res.statusCode = 401;
          return res.end('{"error":"invalid credentials"}');
        }
        res.setHeader("content-type", "application/json");
        return res.end(
          body.email === "missing-id@example.test"
            ? '{"token":"fixture-token","user":{}}'
            : '{"token":"fixture-token","user":{"id":"fixture-user"}}'
        );
      });
      return;
    }
    res.end('{"apiKey":"sk-live-secret","phone":"+91 9999999999"}');
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("test server did not start");
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(() => server.close());

describe("safe scanner transport", () => {
  it("rejects private, metadata, mapped and loopback destinations", () => {
    expect(isPrivateAddress("127.0.0.1")).toBe(true);
    expect(isPrivateAddress("169.254.169.254")).toBe(true);
    expect(isPrivateAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateAddress("::1")).toBe(true);
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
  });

  it("rejects encoded and doubled path escapes while keeping a segment boundary", () => {
    expect(
      inExactScope(
        "https://example.com/app/page",
        "https://example.com",
        "/app"
      )
    ).toBe(true);
    expect(
      inExactScope(
        "https://example.com/application",
        "https://example.com",
        "/app"
      )
    ).toBe(false);
    expect(
      inExactScope(
        "https://example.com/app/%2e%2e/private",
        "https://example.com",
        "/app"
      )
    ).toBe(false);
    expect(
      inExactScope(
        "https://example.com/app/%252fprivate",
        "https://example.com",
        "/app"
      )
    ).toBe(false);
  });

  it("redacts secrets before evidence leaves the response analyzer", () => {
    const redacted = redactResponseEvidence(
      '{"apiKey":"sk-live-secret","phone":"+91 9999999999"}'
    );
    expect(redacted).toContain("[REDACTED]");
    expect(redacted).not.toContain("sk-live-secret");
  });

  it("redacts URL credentials and token-like query values without hiding the route", () => {
    const redacted = redactRequestUrl(
      "https://alice:password@example.com/app/orders?access_token=eyJheader.payload.signature&page=2#session-token"
    );
    const parsed = new URL(redacted);
    expect(parsed.username).toBe("");
    expect(parsed.password).toBe("");
    expect(parsed.pathname).toBe("/app/orders");
    expect(parsed.searchParams.get("access_token")).toBe("[REDACTED]");
    expect(parsed.searchParams.get("page")).toBe("2");
    expect(parsed.hash).toBe("");
    expect(redacted).not.toContain("password");
    expect(redacted).not.toContain("eyJheader.payload.signature");
  });

  it("keeps ordinary route queries visible for transparent request logs", () => {
    expect(redactRequestUrl(`${origin}/orders?page=2&sort=created`)).toBe(
      `${origin}/orders?page=2&sort=created`
    );
  });

  it("persists only the redacted URL while preserving the request purpose", async () => {
    const logs: Array<{ url: string; purpose: string }> = [];
    await safeGet(
      `${origin}/orders?token=top-secret&page=2`,
      origin,
      "/",
      "discover linked page",
      async entry => {
        logs.push({ url: entry.url, purpose: entry.purpose });
      },
      true
    );
    expect(logs).toHaveLength(1);
    expect(logs[0].url).toContain("/orders");
    expect(logs[0].url).toContain("page=2");
    expect(logs[0].url).not.toContain("top-secret");
    expect(logs[0].purpose).toBe("discover linked page");
  });

  it("allows a verified built-in demo only when explicitly opted in", async () => {
    await expect(
      safeGet(
        `${origin}/`,
        origin,
        "/",
        "negative external loopback",
        async () => undefined
      )
    ).rejects.toThrow("ORIGIN_PRIVATE_ADDRESS");
    const response = await safeGet(
      `${origin}/`,
      origin,
      "/",
      "positive built-in demo",
      async () => undefined,
      true
    );
    expect(response.status).toBe(200);
  });

  it("enforces two request starts per second with a shared scan budget", async () => {
    const budget = new ScanBudget();
    const started = Date.now();
    await safeGet(
      `${origin}/1`,
      origin,
      "/",
      "rate test 1",
      async () => undefined,
      true,
      { budget }
    );
    await safeGet(
      `${origin}/2`,
      origin,
      "/",
      "rate test 2",
      async () => undefined,
      true,
      { budget }
    );
    await safeGet(
      `${origin}/3`,
      origin,
      "/",
      "rate test 3",
      async () => undefined,
      true,
      { budget }
    );
    expect(Date.now() - started).toBeGreaterThanOrEqual(950);
  });

  it("uses the shared pinned transport for HEAD and OPTIONS and logs each request once", async () => {
    const logs: Array<{ method: string; bytes: number; durationMs: number }> =
      [];
    const log = async (entry: {
      method: string;
      bytes: number;
      durationMs: number;
    }) => {
      logs.push(entry);
    };
    await safeRequest(
      "HEAD",
      `${origin}/head`,
      origin,
      "/",
      "browser HEAD",
      log,
      true
    );
    await safeRequest(
      "OPTIONS",
      `${origin}/options`,
      origin,
      "/",
      "browser OPTIONS",
      log,
      true
    );
    expect(logs.map(entry => entry.method)).toEqual(["HEAD", "OPTIONS"]);
    expect(logs.every(entry => entry.bytes >= 0 && entry.durationMs >= 0)).toBe(
      true
    );
  });

  it("returns only an authenticated identity and does not turn bad sign-ins into checks", async () => {
    const identity = await safeSignIn(
      `${origin}/api/auth/sign-in`,
      origin,
      "/",
      { email: "valid@example.test", password: "fixture" },
      async () => undefined,
      { allowBuiltInDemo: true }
    );
    expect(identity).toMatchObject({
      token: "fixture-token",
      identity: "fixture-user",
    });
    const missingId = await safeSignIn(
      `${origin}/api/auth/sign-in`,
      origin,
      "/",
      { email: "missing-id@example.test", password: "fixture" },
      async () => undefined,
      { allowBuiltInDemo: true }
    );
    expect(missingId.identity).toBeNull();
    await expect(
      safeSignIn(
        `${origin}/api/auth/sign-in`,
        origin,
        "/",
        { email: "invalid@example.test", password: "wrong" },
        async () => undefined,
        { allowBuiltInDemo: true }
      )
    ).rejects.toThrow("TEST_ACCOUNT_SIGN_IN_FAILED");
  });

  it("propagates a request-log callback rejection without duplicating the log", async () => {
    let calls = 0;
    await expect(
      safeGet(
        `${origin}/callback-rejection`,
        origin,
        "/",
        "callback rejection",
        async () => {
          calls += 1;
          throw new Error("REQUEST_LOG_REJECTED");
        },
        true
      )
    ).rejects.toThrow("REQUEST_LOG_REJECTED");
    expect(calls).toBe(1);
  });
});
