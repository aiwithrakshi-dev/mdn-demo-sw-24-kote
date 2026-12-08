/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import "dotenv/config";
import express, { Router } from "express";
import { createServer } from "http";
import { randomUUID } from "node:crypto";
import path from "node:path";
import pino from "pino";
import { publicPlatformScript } from "./publicConfig";
import { serveStatic, setupVite } from "./vite";
import { registerStorageProxy } from "./storageProxy";
import { CREDIT } from "../../shared/credits";
import {
  ensureKoteSchema,
  seedKote,
  demoIssueEnabled,
  setDemoIssue,
} from "../kote/db";
import {
  ensureResourceSchema,
  mountResourceRoutes,
  registerPublicResourceRoutes,
} from "../kote/resources";
import { ensureQueueSchema } from "../kote/queue";
import { startKoteScanQueue } from "../kote/scan-runner";
import { ensureScanEvidenceSchema } from "../kote/scan-evidence";
import { installKoteApi, installKoteCookieParser } from "../kote/api";
import { seedDemoHistory } from "../kote/seed-history";
import { mountWorkspaceOperations } from "../kote/workspace-operations";
import { ensureVerificationSchema } from "../kote/verification";
import { installAsyncErrorBoundary } from "../kote/http-boundary";
import {
  ensureMaintenanceSchema,
  mountMaintenanceRoutes,
  startMaintenance,
} from "../kote/maintenance";
import {
  ensureScheduledMaintenanceSchema,
  mountScheduledMaintenanceRoutes,
} from "../kote/scheduled-maintenance";
import {
  registerDemoApps,
  type DemoAppName,
  type DemoIssue,
} from "../../examples/demo-apps";
const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: { app: "Kote" },
  redact: {
    paths: [
      "password",
      "token",
      "secret",
      "cookie",
      "authorization",
      "body",
      "headers",
    ],
    censor: "[REDACTED]",
  },
});
let koteReady = false;
let koteBootstrapFailed = false;
const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://files.manuscdn.com https://*.manuscdn.com https://*.amazonaws.com",
  "media-src 'self' blob: https://files.manuscdn.com https://*.manuscdn.com https://*.amazonaws.com",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");
async function startServer() {
  if (process.env.DEMO_MODE == null) process.env.DEMO_MODE = "true";
  if (process.env.APP_URL) {
    const url = new URL(process.env.APP_URL);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw new Error("Invalid APP_URL");
  }
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const requestId = randomUUID();
    const started = performance.now();
    res.setHeader("X-Request-ID", requestId);
    res.setHeader("X-Built-By", CREDIT.name);
    const safePath = req.path.replace(
      /\/(r|invite|reset-password|share|shares)\/[^/]+/g,
      "/$1/[REDACTED]"
    );
    res.on("finish", () => {
      if (
        !safePath.startsWith("/src/") &&
        !safePath.startsWith("/node_modules/")
      )
        logger.info(
          {
            requestId,
            method: req.method,
            path: safePath,
            statusCode: res.statusCode,
            durationMs: Math.round(performance.now() - started),
          },
          "request completed"
        );
    });
    if (!req.path.startsWith("/demo-apps/")) {
      res.setHeader(
        "Referrer-Policy",
        /^\/(r|reset-password|invite)\//.test(req.path)
          ? "no-referrer"
          : "strict-origin-when-cross-origin"
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=()"
      );
      if (
        req.secure ||
        req.get("x-forwarded-proto")?.split(",").includes("https")
      )
        res.setHeader(
          "Strict-Transport-Security",
          "max-age=31536000; includeSubDomains"
        );
      if (process.env.NODE_ENV === "production")
        res.setHeader("Content-Security-Policy", csp);
    }
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));
  app.get("/api/health", (_req, res) =>
    koteReady
      ? res.json({ status: "ok", ready: true })
      : res.status(503).json({
          status: "starting",
          ready: false,
          ...(koteBootstrapFailed ? { error: "BOOTSTRAP_FAILED" } : {}),
        })
  );
  app.get("/api/platform/config.js", (_req, res) =>
    res
      .set("Cache-Control", "no-store")
      .type("application/javascript")
      .send(publicPlatformScript())
  );
  registerDemoApps(app, {
    issueStore: {
      isEnabled: async (demo: DemoAppName, issue: DemoIssue) =>
        demoIssueEnabled(demo, issue),
      setEnabled: async (
        demo: DemoAppName,
        issue: DemoIssue,
        enabled: boolean
      ) => setDemoIssue(demo, issue, enabled),
    },
    rootDir: path.resolve(process.cwd(), "examples/demo-apps"),
  });
  app.use(
    "/demo-apps",
    express.static(path.resolve(process.cwd(), "examples/demo-apps"), {
      fallthrough: true,
      index: "index.html",
    })
  );
  installKoteCookieParser(app);
  const scheduled = Router();
  mountScheduledMaintenanceRoutes(scheduled);
  app.use("/api/scheduled", scheduled);
  registerPublicResourceRoutes(app);
  const resources = Router();
  mountWorkspaceOperations(resources);
  mountMaintenanceRoutes(resources);
  mountResourceRoutes(resources);
  app.use("/api/v1", resources);
  installKoteApi(app);
  registerStorageProxy(app);
  if (process.env.NODE_ENV === "development") await setupVite(app, server);
  else serveStatic(app);
  installAsyncErrorBoundary(app);
  app.use(
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      logger.error(
        {
          event: "request_failed",
          kind: error instanceof Error ? error.name : "unknown",
        },
        "Request failed"
      );
      const bodyError =
        typeof error === "object" && error !== null && "type" in error
          ? String(error.type)
          : "";
      const invalid =
        (error instanceof Error && error.name === "ZodError") ||
        bodyError === "entity.parse.failed";
      const tooLarge = bodyError === "entity.too.large";
      if (!res.headersSent)
        res.status(tooLarge ? 413 : invalid ? 400 : 500).json({
          error: {
            code: tooLarge
              ? "PAYLOAD_TOO_LARGE"
              : invalid
                ? "VALIDATION_ERROR"
                : "INTERNAL_ERROR",
            message: tooLarge
              ? "The request body is too large."
              : invalid
                ? "Check the request fields."
                : "The request could not be completed.",
          },
        });
    }
  );
  let queue: { stop: () => void } | undefined;
  let maintenance: { stop: () => void } | undefined;
  const shutdown = () => {
    koteReady = false;
    maintenance?.stop();
    queue?.stop();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 20_000).unref();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  try {
    await ensureKoteSchema();
    await ensureResourceSchema();
    await ensureQueueSchema();
    await ensureVerificationSchema();
    await ensureMaintenanceSchema();
    await ensureScheduledMaintenanceSchema();
    await ensureScanEvidenceSchema();
    await seedKote();
    await seedDemoHistory();
    queue = await startKoteScanQueue();
    maintenance = startMaintenance();
    koteReady = true;
    console.info(`${CREDIT.line} · durable scan queue ready`);
  } catch (error) {
    koteBootstrapFailed = true;
    logger.error(
      {
        event: "bootstrap_failed",
        kind: error instanceof Error ? error.name : "unknown",
      },
      "Database bootstrap failed; readiness withheld"
    );
  }
  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  server.on("error", () => {
    logger.error("Server listener failed");
    process.exit(1);
  });
  server.listen(port, "0.0.0.0", () =>
    logger.info({ port }, "Server listening")
  );
}
startServer().catch(() => {
  logger.error("Server startup failed");
  process.exit(1);
});
