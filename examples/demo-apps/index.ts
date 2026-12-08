/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import path from "node:path";
import type { Express, Request, Response } from "express";
import express from "express";
import { SourceMapGenerator } from "source-map";

export type DemoAppName = "chai-corner" | "tutorly";
export type DemoIssue =
  | "secret"
  | "dependency"
  | "sourceMap"
  | "supabase"
  | "access"
  | "headers"
  | "idor"
  | "ownership";

/** The server supplies this adapter from its database; no scanner route writes issue state. */
export interface DemoIssueStore {
  isEnabled(app: DemoAppName, issue: DemoIssue): Promise<boolean>;
  setEnabled?(
    app: DemoAppName,
    issue: DemoIssue,
    enabled: boolean
  ): Promise<void>;
}

export interface DemoRouteOptions {
  issueStore?: DemoIssueStore;
  rootDir?: string;
}

const DEFAULT_ISSUES: Record<DemoAppName, Record<DemoIssue, boolean>> = {
  "chai-corner": {
    secret: true,
    dependency: true,
    sourceMap: true,
    supabase: true,
    access: true,
    headers: true,
    idor: true,
    ownership: true,
  },
  tutorly: {
    secret: false,
    dependency: false,
    sourceMap: true,
    supabase: false,
    access: false,
    headers: false,
    idor: false,
    ownership: true,
  },
};

const SERVICE_ROLE_JWT =
  "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.demo";
const DEMO_USERS = {
  "asha@chai.demo": {
    password: "Test@12345",
    id: "asha",
    orderId: "1",
    token: "demo-session-asha",
  },
  "ravi@chai.demo": {
    password: "Test@12345",
    id: "ravi",
    orderId: "2",
    token: "demo-session-ravi",
  },
} as const;
const DEMO_ORDERS = [
  {
    id: "1",
    user_id: "asha",
    name: "Asha",
    phone: "+91 9000000001",
    status: "queued",
  },
  {
    id: "2",
    user_id: "ravi",
    name: "Ravi",
    phone: "+91 9000000002",
    status: "ready",
  },
  {
    id: "3",
    user_id: "asha",
    name: "Asha",
    phone: "+91 9000000001",
    status: "delivered",
  },
] as const;
const DEMO_SOURCE_LINES = [
  "export const demoConfig = {",
  "  service_role: 'fictional-service-role-marker',",
  "  aiKey: 'fictional-ai-key-marker',",
  "};",
];

function safeIssueStore(options: DemoRouteOptions): DemoIssueStore {
  return (
    options.issueStore ?? {
      isEnabled: async (app, issue) => DEFAULT_ISSUES[app][issue],
    }
  );
}

async function enabled(
  store: DemoIssueStore,
  app: DemoAppName,
  issue: DemoIssue
): Promise<boolean> {
  return store.isEnabled(app, issue);
}

function jsonNoStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
  res.type("application/json");
}

function chaiBundle(issues: Record<DemoIssue, boolean>): string {
  const secret = issues.secret
    ? `legacyJwt:${JSON.stringify(SERVICE_ROLE_JWT)},aiKey:'sk-demo-not-real',publicKey:'sb_publishable_demo'`
    : "publicKey:'sb_publishable_demo'";
  const dependency = issues.dependency
    ? "jquery:'jquery@3.4.1'"
    : "jquery:'jquery@3.7.1'";
  return `/*! Kote demo · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */\nconst demoConfig={${secret},${dependency},tableClient:{from:(table)=>table},projectTable:"orders",adminExport:'/demo-apps/chai-corner/api/admin/export',signIn:'/demo-apps/chai-corner/api/auth/sign-in',record:'/demo-apps/chai-corner/api/orders/2'};\nclient.from('orders'); fetch('/demo-apps/chai-corner/api/orders');\n//# sourceMappingURL=app.js.map`;
}

function tutorlyBundle(): string {
  return `/*! Kote demo · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */\nconst tutorly={publicKey:'sb_publishable_demo',bookings:'/demo-apps/tutorly/api/bookings'};\n//# sourceMappingURL=app.js.map`;
}

function sourceMap(generated: string): string {
  const generator = new SourceMapGenerator({ file: "app.js" });
  const mappings = [
    [
      SERVICE_ROLE_JWT,
      DEMO_SOURCE_LINES[1].match(/fictional-service-role-marker/)?.index,
      2,
    ],
    [
      "sk-demo-not-real",
      DEMO_SOURCE_LINES[2].match(/fictional-ai-key-marker/)?.index,
      3,
    ],
  ] as const;
  for (const [generatedToken, originalColumn, originalLine] of mappings) {
    const generatedIndex = generated.indexOf(generatedToken);
    if (generatedIndex < 0 || originalColumn === undefined) continue;
    const lineStart = generated.lastIndexOf("\n", generatedIndex - 1) + 1;
    generator.addMapping({
      generated: {
        line: generated.slice(0, generatedIndex).split("\n").length,
        column: generatedIndex - lineStart,
      },
      original: { line: originalLine, column: originalColumn },
      source: "src/App.tsx",
    });
  }
  return JSON.stringify(generator.toJSON());
}

function sendHome(
  res: Response,
  file: string,
  headers: Record<string, string>
): void {
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  res.sendFile(file);
}

/**
 * Mounts only the demo origin. The parent server should provide issueStore from its DB and
 * replace its inline /demo-apps routes with registerDemoApps(app, { issueStore }).
 */
export function registerDemoApps(
  app: Express,
  options: DemoRouteOptions = {}
): void {
  const store = safeIssueStore(options);
  const rootDir =
    options.rootDir ?? path.resolve(process.cwd(), "examples/demo-apps");
  const router = express.Router();

  router.get("/chai-corner/", async (_req, res) => {
    const headers: Record<string, string> = (await enabled(
      store,
      "chai-corner",
      "headers"
    ))
      ? {}
      : { "Content-Security-Policy": "default-src 'self'" };
    sendHome(res, path.join(rootDir, "chai-corner", "index.html"), headers);
  });
  router.get("/chai-corner/app.js", async (_req, res) => {
    const issues = Object.fromEntries(
      (Object.keys(DEFAULT_ISSUES["chai-corner"]) as DemoIssue[]).map(issue => [
        issue,
        true,
      ])
    ) as Record<DemoIssue, boolean>;
    for (const issue of Object.keys(issues) as DemoIssue[])
      issues[issue] = await enabled(store, "chai-corner", issue);
    res
      .type("application/javascript")
      .setHeader("Cache-Control", "no-store")
      .send(chaiBundle(issues));
  });
  router.get("/chai-corner/app.js.map", async (_req, res) => {
    if (!(await enabled(store, "chai-corner", "sourceMap")))
      return res.status(404).end();
    const issues = Object.fromEntries(
      (Object.keys(DEFAULT_ISSUES["chai-corner"]) as DemoIssue[]).map(issue => [
        issue,
        true,
      ])
    ) as Record<DemoIssue, boolean>;
    for (const issue of Object.keys(issues) as DemoIssue[])
      issues[issue] = await enabled(store, "chai-corner", issue);
    return res
      .type("application/json")
      .setHeader("Cache-Control", "no-store")
      .send(sourceMap(chaiBundle(issues)));
  });
  router.get("/chai-corner/.well-known/kote-verify.txt", async (_req, res) => {
    if (!(await enabled(store, "chai-corner", "ownership")))
      return res.status(404).end();
    return res.type("text/plain").send("kote-demo-chai-corner");
  });
  router.get("/chai-corner/api/admin/export", async (_req, res) => {
    if (!(await enabled(store, "chai-corner", "access")))
      return res.status(401).json({ error: "login required" });
    jsonNoStore(res);
    // Fictional demo response. Scanner evidence keeps only count/columns, never these values.
    return res.json({ demo: true, orders: DEMO_ORDERS });
  });
  router.get("/chai-corner/api/orders", async (req, res) => {
    jsonNoStore(res);
    const token = String(req.headers.authorization ?? "").replace(
      /^Bearer\s+/i,
      ""
    );
    const user = Object.values(DEMO_USERS).find(
      candidate => candidate.token === token
    );
    if (user) {
      const ownOrders = DEMO_ORDERS.filter(order => order.user_id === user.id);
      return res.json({
        count: ownOrders.length,
        columns: Object.keys(DEMO_ORDERS[0]),
        data: ownOrders,
      });
    }
    if (!(await enabled(store, "chai-corner", "supabase")))
      return res.json({ count: 0, columns: ["id", "status"] });
    return res.json({
      count: DEMO_ORDERS.length,
      columns: Object.keys(DEMO_ORDERS[0]),
      data: DEMO_ORDERS,
    });
  });
  router.post(
    "/chai-corner/api/auth/sign-in",
    express.json({ limit: "16kb" }),
    (req, res) => {
      const user =
        DEMO_USERS[
          String(req.body?.email ?? "").toLowerCase() as keyof typeof DEMO_USERS
        ];
      if (!user || user.password !== req.body?.password)
        return res.status(401).json({ error: "invalid credentials" });
      return res.json({ token: user.token, user: { id: user.id } });
    }
  );
  router.get("/chai-corner/api/orders/:id", async (req, res) => {
    const order = DEMO_ORDERS.find(item => item.id === req.params.id);
    if (!order) return res.status(404).json({ error: "not found" });
    const token = String(req.headers.authorization ?? "").replace(
      /^Bearer\s+/i,
      ""
    );
    const user = Object.values(DEMO_USERS).find(
      candidate => candidate.token === token
    );
    if (!user) return res.status(401).json({ error: "login required" });
    if (
      !(await enabled(store, "chai-corner", "idor")) &&
      user.orderId !== order.id
    )
      return res.status(403).json({ error: "forbidden" });
    jsonNoStore(res);
    return res.json(order);
  });

  router.get("/tutorly/", (_req, res) =>
    sendHome(res, path.join(rootDir, "tutorly", "index.html"), {
      "Content-Security-Policy": "default-src 'self'",
      "X-Content-Type-Options": "nosniff",
    })
  );
  router.get("/tutorly/app.js", (_req, res) =>
    res.type("application/javascript").send(tutorlyBundle())
  );
  router.get("/tutorly/app.js.map", async (_req, res) => {
    if (!(await enabled(store, "tutorly", "sourceMap")))
      return res.status(404).end();
    return res.type("application/json").send(sourceMap(tutorlyBundle()));
  });
  router.get("/tutorly/.well-known/kote-verify.txt", async (_req, res) => {
    if (!(await enabled(store, "tutorly", "ownership")))
      return res.status(404).end();
    return res.type("text/plain").send("kote-demo-tutorly");
  });
  router.get("/tutorly/api/bookings", (_req, res) => {
    jsonNoStore(res);
    return res.json({ count: 0, columns: ["id", "course"] });
  });

  app.use("/demo-apps", router);
}

/** Admin-only helper for the parent API. Demo routes themselves expose no write control. */
export async function setDemoIssueForAdmin(
  store: DemoIssueStore,
  isAdmin: boolean,
  app: DemoAppName,
  issue: DemoIssue,
  enabledValue: boolean
): Promise<void> {
  if (!isAdmin || !store.setEnabled) throw new Error("DEMO_ADMIN_REQUIRED");
  await store.setEnabled(app, issue, enabledValue);
}

export { DEFAULT_ISSUES };
