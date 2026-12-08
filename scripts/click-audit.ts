/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import "dotenv/config";
import { chromium, type Browser, type Page, type Request } from "playwright";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import {
  createClickFixtures,
  cleanupClickFixtures,
  type ClickFixture,
} from "./click-fixtures";

const CONTROL_SELECTOR =
  'a,button,input,select,textarea,summary,[role="button"],[role="tab"],[role="menuitem"],[role="option"],[role="switch"]';
const DEFAULT_BASE_URL = (
  process.env.AUDIT_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? "3000"}`
).replace(/\/$/, "");
const QA_PASSWORD = "Demo@12345";
const MAX_CONTEXTS = 2;
const ACTION_TIMEOUT_MS = 8_000;
const SETTLE_TIMEOUT_MS = 10_000;
const SETTLE_POLL_MS = 200;
const SETTLE_STABLE_POLLS = 4;
const LOADING_SELECTOR =
  '.workspace-skeleton,.loading-block,.skeleton-line,[data-loading="true"]';
const AUDIT_SCHEMA_VERSION = 2;

type Mode = "readonly" | "full";
type ResultStatus = "passed" | "failed" | "not-executed";
type ControlKind =
  | "link"
  | "button"
  | "input"
  | "select"
  | "textarea"
  | "tab"
  | "menuitem"
  | "option"
  | "switch"
  | "summary";
export type RoleName =
  | "owner"
  | "admin"
  | "member"
  | "clientViewer"
  | "soloOwner"
  | "platformAdmin";

type RouteSpec = {
  id: string;
  path: string;
  family: "public" | "app" | "admin" | "demo";
  notes?: string;
};
export type FixtureRouteIds = {
  appIds: { chai: number; tutorly: number };
  scanIds: { chai: number; tutorly: number };
  findingIds: { chai: number; tutorly: number };
  badgeSlugs: { chai: string; tutorly: string };
};
type ControlInventory = {
  id: string;
  routeId: string;
  role: RoleName;
  kind: ControlKind;
  label: string;
  href?: string;
  domIndex: number;
  safeReadOnly: boolean;
  disabled?: boolean;
  status: ResultStatus;
  reason?: string;
  evidence?: {
    requestCount: number;
    responseStatuses: number[];
    navigated: boolean;
    visibleChanged: boolean;
    url?: string;
  };
};
type RouteResult = {
  id: string;
  path: string;
  role: RoleName;
  status: ResultStatus;
  finalPath?: string;
  httpStatus?: number;
  title?: string;
  controls: ControlInventory[];
  forms: Array<{
    id: string;
    label: string;
    status: ResultStatus;
    reason: string;
  }>;
  errors: string[];
};
type RuntimeIssue = {
  role: RoleName;
  path: string;
  kind: string;
  message: string;
};
type AuditReport = {
  schemaVersion: number;
  generatedAt: string;
  version: string;
  buildFingerprint: string;
  baseUrl: string;
  mode: Mode;
  routeCount: number;
  roles: RoleName[];
  routeFilter: string[];
  resumed: boolean;
  routeResults: RouteResult[];
  controls: ControlInventory[];
  runtimeIssues: RuntimeIssue[];
  progress: Array<{
    stage: "before" | "after";
    role: RoleName;
    routeId: string;
    path: string;
    index: number;
    total: number;
    status?: ResultStatus;
  }>;
  summary: {
    passed: number;
    failed: number;
    notExecuted: number;
    unsupported: number;
    coverageClaim: "full" | "partial";
  };
};

type BrowserEvents = {
  requests: Array<{ method: string; url: string }>;
  responses: Array<{ status: number; url: string; method: string }>;
  failedRequests: string[];
  errors: string[];
  pendingApi: Set<Request>;
};

type EventContext = { role: RoleName; path: string };

type RoleCredential = { role: RoleName; email: string; password: string };

/** The 47 audited route entries. Settings/workspace is the default /app/settings view. */
export const ROUTES: RouteSpec[] = [
  { id: "P-01", path: "/", family: "public" },
  { id: "P-02", path: "/rules", family: "public" },
  { id: "P-03", path: "/scanner", family: "public" },
  { id: "P-04", path: "/guides", family: "public" },
  { id: "P-05", path: "/privacy", family: "public" },
  { id: "P-06", path: "/terms", family: "public" },
  {
    id: "P-07",
    path: "/checked/seeded-v1-app-1",
    family: "public",
    notes: "Seed badge slug; read-only public page",
  },
  {
    id: "P-08",
    path: "/r/fixture-token-not-real",
    family: "public",
    notes: "Invalid share token; no external target",
  },
  { id: "P-09", path: "/login", family: "public" },
  { id: "P-10", path: "/signup", family: "public" },
  { id: "P-11", path: "/forgot-password", family: "public" },
  {
    id: "P-12",
    path: "/reset-password/fixture-token-not-real",
    family: "public",
    notes: "Invalid token; form is not submitted in read-only mode",
  },
  {
    id: "P-13",
    path: "/invite/fixture-token-not-real",
    family: "public",
    notes: "Invalid token; form is not submitted in read-only mode",
  },
  {
    id: "D-01",
    path: "/demo-apps/chai-corner/",
    family: "demo",
    notes: "Built-in fictional QA target only",
  },
  {
    id: "D-02",
    path: "/demo-apps/tutorly/",
    family: "demo",
    notes: "Built-in fictional QA target only",
  },
  { id: "A-01", path: "/app", family: "app" },
  { id: "A-02", path: "/app/apps/new", family: "app" },
  {
    id: "A-03",
    path: "/app/apps/1",
    family: "app",
    notes: "Seed app detail; read-only",
  },
  {
    id: "A-04",
    path: "/app/apps/1/verify",
    family: "app",
    notes: "Seed app verification; check is not run in read-only mode",
  },
  {
    id: "A-05",
    path: "/app/apps/1/scan",
    family: "app",
    notes: "Scan consent form; submit is gated",
  },
  {
    id: "A-06",
    path: "/app/apps/1/compare",
    family: "app",
    notes: "Seed app comparison",
  },
  {
    id: "A-07",
    path: "/app/scans/1",
    family: "app",
    notes: "Seed scan report",
  },
  {
    id: "A-08",
    path: "/app/scans/1/requests",
    family: "app",
    notes: "Seed request log",
  },
  {
    id: "A-09",
    path: "/app/findings/1",
    family: "app",
    notes: "Seed finding detail",
  },
  { id: "A-10", path: "/app/findings", family: "app" },
  { id: "A-11", path: "/app/fixes", family: "app" },
  { id: "A-12", path: "/app/monitors", family: "app" },
  { id: "A-13", path: "/app/alerts", family: "app" },
  { id: "A-14", path: "/app/clients", family: "app" },
  { id: "A-15", path: "/app/activity", family: "app" },
  { id: "A-16", path: "/app/design-system", family: "app" },
  { id: "A-17", path: "/app/about", family: "app" },
  { id: "A-18", path: "/app/settings", family: "app" },
  { id: "A-19", path: "/app/settings/team", family: "app" },
  { id: "A-20", path: "/app/settings/notifications", family: "app" },
  { id: "A-21", path: "/app/settings/integrations", family: "app" },
  { id: "A-22", path: "/app/settings/data", family: "app" },
  { id: "A-23", path: "/app/settings/account", family: "app" },
  { id: "M-01", path: "/admin", family: "admin" },
  { id: "M-02", path: "/admin/rules", family: "admin" },
  { id: "M-03", path: "/admin/platforms", family: "admin" },
  { id: "M-04", path: "/admin/vuln-data", family: "admin" },
  { id: "M-05", path: "/admin/abuse", family: "admin" },
  { id: "M-06", path: "/admin/demo-apps", family: "admin" },
  { id: "M-07", path: "/admin/workspaces", family: "admin" },
  { id: "M-08", path: "/admin/watermark", family: "admin" },
  { id: "M-09", path: "/admin/system", family: "admin" },
];

const DEFAULT_ROLES: RoleName[] = ["owner"];
const ALL_ROLES: RoleName[] = [
  "owner",
  "admin",
  "member",
  "clientViewer",
  "soloOwner",
  "platformAdmin",
];

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const value = process.argv.find(arg => arg.startsWith(prefix));
  return value?.slice(prefix.length);
}

function hasArg(name: string): boolean {
  return process.argv.includes(`--${name}`);
}
function parseMode(): Mode {
  return hasArg("full") ? "full" : "readonly";
}
function parseRoles(): RoleName[] {
  const value = argValue("roles");
  if (!value || value === "owner") return DEFAULT_ROLES;
  if (value === "all") return ALL_ROLES;
  const allowed = new Set<RoleName>(ALL_ROLES);
  return value
    .split(",")
    .filter((role): role is RoleName => allowed.has(role as RoleName));
}
function outputDir(): string {
  return argValue("output") ?? "audit-results";
}
function absoluteUrl(baseUrl: string, route: string): string {
  return `${baseUrl}${route.startsWith("/") ? route : `/${route}`}`;
}
export function redactText(value: string): string {
  return value
    .replace(
      /([?&](?:access_token|auth|authorization|code|password|session|token)=)[^&#\s]+/gi,
      "$1[REDACTED]"
    )
    .replace(/\/(?:r|share|invite|reset-password)\/[^/\s]+/gi, "/[REDACTED]")
    .replace(/\bBearer\s+[A-Za-z0-9._~-]+/gi, "Bearer [REDACTED]")
    .replace(/\b[A-Za-z0-9_-]{24,}\.[A-Za-z0-9._~-]{8,}\b/g, "[REDACTED_TOKEN]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]");
}
function safeText(value: unknown): string {
  return redactText(
    String(value ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180)
  );
}

export function parseRouteFilter(value = argValue("routes")): string[] {
  return value
    ? value
        .split(",")
        .map(item => item.trim())
        .filter(Boolean)
    : [];
}

export function selectRoutes(routeFilter: string[] = []): RouteSpec[] {
  if (!routeFilter.length) return ROUTES;
  const selected = ROUTES.filter(
    route => routeFilter.includes(route.id) || routeFilter.includes(route.path)
  );
  const unknown = routeFilter.filter(
    value => !ROUTES.some(route => route.id === value || route.path === value)
  );
  if (unknown.length)
    throw new Error(`Unknown audit route filter: ${unknown.join(", ")}`);
  return selected;
}

export function resolveRoutes(
  routes: RouteSpec[],
  mode: Mode,
  fixture?: FixtureRouteIds
): RouteSpec[] {
  if (mode !== "full") return routes;
  if (!fixture)
    throw new Error(
      "Full mode requires fixture-owned route IDs; refusing seeded route fallback."
    );
  const required = [
    fixture.appIds.chai,
    fixture.scanIds.chai,
    fixture.findingIds.chai,
    fixture.badgeSlugs.chai,
  ];
  if (required.some(value => !value))
    throw new Error(
      "Full mode fixture is missing an owned app, scan, finding, or badge ID."
    );
  return routes.map(route => {
    let resolved = route.path;
    if (route.id === "P-07") resolved = `/checked/${fixture.badgeSlugs.chai}`;
    else if (/^A-0[3-6]$/.test(route.id))
      resolved = resolved.replace("/1", `/${fixture.appIds.chai}`);
    else if (route.id === "A-07" || route.id === "A-08")
      resolved = resolved.replace("/1", `/${fixture.scanIds.chai}`);
    else if (route.id === "A-09")
      resolved = resolved.replace("/1", `/${fixture.findingIds.chai}`);
    return {
      ...route,
      path: resolved,
      notes: route.notes
        ? `${route.notes}; fixture-owned route`
        : "fixture-owned route",
    };
  });
}

export function expectedAuthorizationDenial(
  status: number,
  route: RouteSpec,
  role: RoleName,
  responseUrl = ""
): boolean {
  if (route.path.includes("fixture-token-not-real"))
    return [400, 401, 403, 404].includes(status);
  if (
    route.family === "admin" &&
    role !== "platformAdmin" &&
    [401, 403].includes(status)
  ) {
    try {
      return (
        new URL(
          responseUrl || route.path,
          "http://audit.invalid"
        ).pathname.startsWith("/api/v1/admin") || !responseUrl
      );
    } catch {
      return false;
    }
  }
  return false;
}

export function canResumeReport(
  report: Pick<
    AuditReport,
    | "schemaVersion"
    | "version"
    | "buildFingerprint"
    | "baseUrl"
    | "mode"
    | "roles"
    | "routeFilter"
  >,
  expected: Pick<
    AuditReport,
    | "version"
    | "buildFingerprint"
    | "baseUrl"
    | "mode"
    | "roles"
    | "routeFilter"
  >
): boolean {
  return (
    report.schemaVersion === AUDIT_SCHEMA_VERSION &&
    report.mode === "readonly" &&
    expected.mode === "readonly" &&
    report.version === expected.version &&
    report.buildFingerprint === expected.buildFingerprint &&
    report.baseUrl === expected.baseUrl &&
    report.roles.join(",") === expected.roles.join(",") &&
    report.routeFilter.join(",") === expected.routeFilter.join(",")
  );
}

async function buildIdentity(): Promise<{
  version: string;
  buildFingerprint: string;
}> {
  const packageJson = JSON.parse(
    await readFile(path.resolve("package.json"), "utf8")
  ) as { version?: string };
  let files: string[];
  try {
    files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean)
      .filter(
        file =>
          /^(client|server|shared|scanner|examples)\//.test(file) ||
          /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|vite\.config\.[^/]+|tailwind\.config\.[^/]+|tsconfig\.json|scripts\/click-audit\.ts|scripts\/click-fixtures\.ts)$/.test(
            file
          )
      );
  } catch (error) {
    throw new Error(
      `Cannot establish a build fingerprint; refusing resumable audit: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const hash = createHash("sha256");
  for (const file of files.sort()) {
    hash.update(file);
    try {
      hash.update(await readFile(path.resolve(file)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      hash.update("#deleted-from-working-tree");
    }
  }
  return {
    version: packageJson.version ?? "0.0.0",
    buildFingerprint: hash.digest("hex"),
  };
}
function controlKind(item: { tag: string; role: string }): ControlKind {
  if (item.role === "tab") return "tab";
  if (item.role === "menuitem") return "menuitem";
  if (item.role === "option") return "option";
  if (item.role === "switch") return "switch";
  if (item.tag === "summary") return "summary";
  if (item.tag === "a") return "link";
  if (item.tag === "select") return "select";
  if (item.tag === "textarea") return "textarea";
  if (item.tag === "input") return "input";
  return "button";
}
function controlLabel(item: {
  text: string;
  aria: string;
  title: string;
  placeholder: string;
  value: string;
}): string {
  return safeText(
    item.aria ||
      item.title ||
      item.text ||
      item.value ||
      item.placeholder ||
      "Unnamed control"
  );
}
function isExternalHref(href: string | undefined, baseUrl: string): boolean {
  if (!href || href.startsWith("#") || href.startsWith("javascript:"))
    return false;
  try {
    return new URL(href, baseUrl).origin !== new URL(baseUrl).origin;
  } catch {
    return true;
  }
}
function isDestructiveOrMutating(label: string, href = ""): boolean {
  return /\b(delete|remove|reset|revoke|logout|log out|sign out|save|create|add|invite|submit|scan now|check now|verify|start|mark|accept|recheck|apply|publish|refresh|upload|change password|send)\b/i.test(
    `${label} ${href}`
  );
}
function isSafeReadOnly(
  item: { kind: ControlKind; label: string; href?: string },
  baseUrl: string
): { safe: boolean; reason?: string } {
  if (item.kind === "link") {
    if (isExternalHref(item.href, baseUrl))
      return {
        safe: false,
        reason: "External target is not clicked by this runner.",
      };
    if (isDestructiveOrMutating(item.label, item.href))
      return {
        safe: false,
        reason:
          "Navigation/control is mutation-adjacent and is gated to full fixture mode.",
      };
    return { safe: true };
  }
  if (
    item.kind === "tab" ||
    item.kind === "menuitem" ||
    item.kind === "option" ||
    item.kind === "summary"
  )
    return { safe: true };
  if (
    /\b(open|close|dismiss|expand|collapse|menu|search|copy|theme|dark|light|replay|show|hide|next|previous|help|about|contact|filter|sort|view|download|download report)\b/i.test(
      item.label
    ) &&
    !isDestructiveOrMutating(item.label)
  )
    return { safe: true };
  if (item.kind === "select" && !isDestructiveOrMutating(item.label))
    return { safe: true };
  return {
    safe: false,
    reason: "No bounded read-only handler; not submitted or blindly activated.",
  };
}

function credentialFor(role: RoleName, fixture?: ClickFixture): RoleCredential {
  if (fixture) {
    const key =
      role === "soloOwner" ? "solo" : role === "clientViewer" ? "viewer" : role;
    return {
      role,
      email: fixture.users[key as keyof typeof fixture.users].email,
      password: fixture.password,
    };
  }
  const emails: Record<RoleName, string> = {
    owner: "owner@pixelkatte.demo",
    admin: "admin@pixelkatte.demo",
    member: "member@pixelkatte.demo",
    clientViewer: "client@chaicorner.demo",
    soloOwner: "owner@solo.demo",
    platformAdmin: "admin@kote.demo",
  };
  return { role, email: emails[role], password: QA_PASSWORD };
}

async function waitForSettled(
  page: Page,
  pendingApi: Set<Request>
): Promise<boolean> {
  await page
    .waitForLoadState("domcontentloaded", { timeout: 15_000 })
    .catch(() => undefined);
  await page
    .waitForFunction(() => !!document.querySelector("main"), undefined, {
      timeout: SETTLE_TIMEOUT_MS,
    })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts?.ready).catch(() => undefined);
  const started = Date.now();
  let stable = 0;
  while (Date.now() - started < SETTLE_TIMEOUT_MS) {
    const loading = await page
      .locator(LOADING_SELECTOR)
      .count()
      .catch(() => 0);
    const heading = await page
      .locator("main h1")
      .first()
      .textContent()
      .catch(() => "");
    if (!pendingApi.size && !loading && !/^loading\b/i.test(heading ?? "")) {
      if (++stable >= SETTLE_STABLE_POLLS) return true;
    } else stable = 0;
    await page.waitForTimeout(SETTLE_POLL_MS);
  }
  return false;
}

function resetEvents(events: BrowserEvents): void {
  events.requests.length = 0;
  events.responses.length = 0;
  events.failedRequests.length = 0;
  events.errors.length = 0;
  events.pendingApi.clear();
}

function isSseRequest(request: Request): boolean {
  return (
    request.resourceType() === "eventsource" ||
    request.headers().accept?.toLowerCase().includes("text/event-stream") ===
      true ||
    new URL(request.url()).pathname.endsWith("/stream")
  );
}

function attachEvents(
  page: Page,
  events: BrowserEvents,
  context: EventContext,
  issues: RuntimeIssue[],
  baseUrl: string
): void {
  page.on("request", request => {
    if (request.url().startsWith(baseUrl)) {
      events.requests.push({
        method: request.method(),
        url: redactText(request.url()),
      });
      if (request.url().includes("/api/v1/") && !isSseRequest(request))
        events.pendingApi.add(request);
    }
  });
  page.on("response", response => {
    if (response.url().startsWith(baseUrl))
      events.responses.push({
        status: response.status(),
        url: redactText(response.url()),
        method: response.request().method(),
      });
  });
  page.on("requestfinished", request => events.pendingApi.delete(request));
  page.on("requestfailed", request => {
    events.pendingApi.delete(request);
    events.failedRequests.push(
      `${request.method()} ${redactText(request.url())} · ${request.failure()?.errorText ?? "failed"}`
    );
  });
  page.on("pageerror", error => {
    const message = redactText(error.message);
    events.errors.push(`pageerror: ${message}`);
    issues.push({
      role: context.role,
      path: context.path,
      kind: "pageerror",
      message,
    });
  });
  page.on("console", message => {
    if (message.type() === "error") {
      const text = redactText(message.text());
      events.errors.push(`console.error: ${text}`);
      issues.push({
        role: context.role,
        path: context.path,
        kind: "console.error",
        message: text,
      });
    }
  });
}

async function installRejectionProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.addEventListener("unhandledrejection", event => {
      const message =
        event.reason instanceof Error
          ? event.reason.message
          : String(event.reason);
      (window as Window & { __koteUnhandled?: string[] }).__koteUnhandled ??=
        [];
      (window as Window & { __koteUnhandled?: string[] }).__koteUnhandled?.push(
        message
      );
    });
  });
}

async function visibleSignature(page: Page): Promise<string> {
  return page
    .evaluate(() => {
      const main = document.querySelector("main") ?? document.body;
      return (main.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 30_000);
    })
    .catch(() => "");
}

async function collectVisibleControls(
  page: Page,
  routeId: string,
  role: RoleName,
  baseUrl: string
): Promise<ControlInventory[]> {
  const raw = await page.evaluate(
    selector =>
      Array.from(document.querySelectorAll(selector)).map(
        (element, domIndex) => {
          const el = element as HTMLElement & { value?: string };
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return {
            domIndex,
            tag: el.tagName.toLowerCase(),
            role: el.getAttribute("role") ?? "",
            text: el.innerText ?? "",
            aria: el.getAttribute("aria-label") ?? "",
            title: el.getAttribute("title") ?? "",
            placeholder: el.getAttribute("placeholder") ?? "",
            value: el.value ?? "",
            href: el.getAttribute("href") ?? undefined,
            disabled:
              el.hasAttribute("disabled") ||
              el.getAttribute("aria-disabled") === "true",
            visible:
              rect.width > 0 &&
              rect.height > 0 &&
              style.visibility !== "hidden" &&
              style.display !== "none" &&
              el.getAttribute("aria-hidden") !== "true",
          };
        }
      ),
    CONTROL_SELECTOR
  );
  return raw
    .filter(item => item.visible)
    .map(item => {
      const kind = controlKind(item);
      const label = controlLabel(item);
      const decision = isSafeReadOnly(
        { kind, label, href: item.href },
        baseUrl
      );
      const disabledReason = item.disabled
        ? /\b(disabled|unavailable|permission|role|owner|admin|checking|loading|pending|requires|only)\b/i.test(
            `${item.aria} ${item.title} ${item.text}`
          )
          ? "Disabled with an accessible state/permission reason; not executed."
          : "Disabled control has no accessible reason."
        : undefined;
      return {
        id: `${routeId}:${role}:${kind}:${item.domIndex}:${label.slice(0, 80)}`,
        routeId,
        role,
        kind,
        label,
        href: item.href,
        domIndex: item.domIndex,
        safeReadOnly: !item.disabled && decision.safe,
        disabled: item.disabled,
        status:
          item.disabled &&
          disabledReason === "Disabled control has no accessible reason."
            ? "failed"
            : "not-executed",
        reason:
          disabledReason ??
          (decision.safe
            ? "Discovered; action is executed in an isolated fresh navigation."
            : decision.reason),
      } as ControlInventory;
    });
}

async function navigate(
  page: Page,
  baseUrl: string,
  route: RouteSpec,
  events: BrowserEvents,
  role: RoleName
): Promise<{ status?: number; finalPath: string; settled: boolean }> {
  resetEvents(events);
  const response = await page.goto(absoluteUrl(baseUrl, route.path), {
    waitUntil: "domcontentloaded",
    timeout: 20_000,
  });
  const settled = await waitForSettled(page, events.pendingApi);
  return {
    status: response?.status(),
    finalPath: new URL(page.url()).pathname,
    settled,
  };
}

export function statusIsUnexpected(
  status: number,
  route: RouteSpec,
  role: RoleName,
  responseUrl = ""
): boolean {
  if (status < 400) return false;
  if (expectedAuthorizationDenial(status, route, role, responseUrl))
    return false;
  return true;
}

async function clickOne(
  page: Page,
  item: ControlInventory,
  baseUrl: string,
  route: RouteSpec,
  role: RoleName,
  events: BrowserEvents
): Promise<ControlInventory> {
  if (!item.safeReadOnly)
    return {
      ...item,
      status: "not-executed",
      reason: item.reason ?? "Unsupported; not executed.",
    };
  const beforeUrl = page.url();
  const before = await visibleSignature(page);
  resetEvents(events);
  const target = page.locator(CONTROL_SELECTOR).nth(item.domIndex);
  try {
    if (!(await target.isVisible()))
      return {
        ...item,
        status: "not-executed",
        reason: "Control was not visible at action time.",
      };
    if (item.kind === "select") {
      const values = await target
        .locator("option")
        .evaluateAll(options =>
          options.map(option => (option as HTMLOptionElement).value)
        );
      if (values.length > 1) await target.selectOption(values[1]);
      else
        return {
          ...item,
          status: "not-executed",
          reason: "Select has no alternate safe option.",
        };
    } else {
      await target.click({ timeout: ACTION_TIMEOUT_MS });
    }
    const settled = await waitForSettled(page, events.pendingApi);
    const after = await visibleSignature(page);
    const navigated = page.url() !== beforeUrl;
    const requestCount = events.requests.length;
    const visibleChanged = after !== before;
    const responseStatuses = events.responses.map(response => response.status);
    const badResponses = events.responses.filter(response =>
      statusIsUnexpected(response.status, route, role, response.url)
    );
    const outcome: ResultStatus =
      settled && (navigated || visibleChanged || requestCount > 0)
        ? badResponses.length
          ? "failed"
          : "passed"
        : "failed";
    return {
      ...item,
      status: outcome,
      reason:
        outcome === "passed"
          ? "Observed navigation, request, or visible state change after API/loading settlement."
          : badResponses.length
            ? `Observed unexpected response status ${badResponses.map(response => response.status).join(", ")}.`
            : !settled
              ? "API requests or loading UI did not settle within 10 seconds."
              : "Click completed with no request, navigation, or visible change.",
      evidence: {
        requestCount,
        responseStatuses,
        navigated,
        visibleChanged,
        url: page.url(),
      },
    };
  } catch (error) {
    return {
      ...item,
      status: "failed",
      reason: error instanceof Error ? error.message : String(error),
      evidence: {
        requestCount: events.requests.length,
        responseStatuses: events.responses.map(response => response.status),
        navigated: page.url() !== beforeUrl,
        visibleChanged: false,
        url: page.url(),
      },
    };
  }
}

async function boundedFormAudit(
  page: Page,
  route: RouteSpec,
  role: RoleName,
  mode: Mode,
  fixture: ClickFixture | undefined,
  events: BrowserEvents
): Promise<
  Array<{ id: string; label: string; status: ResultStatus; reason: string }>
> {
  const forms = await page.locator("form").evaluateAll(elements =>
    elements.map((element, index) => {
      const form = element as HTMLFormElement;
      const labels = Array.from(form.querySelectorAll("label"))
        .map(label => label.textContent?.trim())
        .filter(Boolean)
        .join(" · ");
      return {
        index,
        label: labels || form.getAttribute("aria-label") || `Form ${index + 1}`,
      };
    })
  );
  if (!forms.length) return [];
  if (mode !== "full")
    return forms.map(form => ({
      id: `${route.id}:form:${form.index}`,
      label: form.label,
      status: "not-executed",
      reason: "Mutation/form execution is disabled in read-only mode.",
    }));
  const allow =
    route.path === "/app/apps/new" ||
    route.path.startsWith("/app/settings") ||
    route.path === "/app/clients" ||
    route.path.includes("/scan") ||
    route.path.includes("/verify") ||
    route.path.includes("/findings/") ||
    route.path.includes("/apps/") ||
    route.path === "/invite/fixture-token-not-real";
  if (!allow)
    return forms.map(form => ({
      id: `${route.id}:form:${form.index}`,
      label: form.label,
      status: "not-executed",
      reason: "No bounded fixture-owned form handler for this route.",
    }));
  const results: Array<{
    id: string;
    label: string;
    status: ResultStatus;
    reason: string;
  }> = [];
  for (const form of forms.slice(0, 3)) {
    const formLocator = page.locator("form").nth(form.index);
    try {
      const inputCount = await formLocator
        .locator("input,textarea,select")
        .count();
      if (!inputCount) {
        results.push({
          id: `${route.id}:form:${form.index}`,
          label: form.label,
          status: "not-executed",
          reason: "No editable fields.",
        });
        continue;
      }
      // Invalid case: clear a required editable field and submit only for the
      // explicit allowlisted forms. We require visible validation or a 4xx.
      const required = formLocator
        .locator("input[required],textarea[required],select[required]")
        .first();
      if (await required.count()) {
        await required.fill("").catch(() => undefined);
        await formLocator
          .locator('button[type="submit"],input[type="submit"]')
          .first()
          .click({ timeout: ACTION_TIMEOUT_MS })
          .catch(() => undefined);
        await waitForSettled(page, events.pendingApi);
        const invalidVisible = await page
          .locator('[role="alert"],.field-error,:invalid')
          .count();
        if (!invalidVisible) {
          results.push({
            id: `${route.id}:form:${form.index}`,
            label: form.label,
            status: "failed",
            reason: "Invalid submission produced no visible validation state.",
          });
          continue;
        }
      }
      // Valid values are fixture-owned and never point to an external host.
      const fields = formLocator.locator("input,textarea,select");
      for (let index = 0; index < (await fields.count()); index += 1) {
        const field = fields.nth(index);
        const type = await field.getAttribute("type");
        const name =
          `${(await field.getAttribute("name")) ?? ""} ${(await field.getAttribute("id")) ?? ""} ${(await field.getAttribute("placeholder")) ?? ""}`.toLowerCase();
        if (
          type === "hidden" ||
          type === "submit" ||
          type === "button" ||
          type === "radio"
        )
          continue;
        if (type === "checkbox") {
          if (name.includes("ownership"))
            await field.check().catch(() => undefined);
          continue;
        }
        if (name.includes("email"))
          await field.fill(
            fixture?.users.owner.email ?? "qa-form@click-audit.invalid"
          );
        else if (name.includes("url") || name.includes("origin"))
          await field.fill(
            `${fixture?.baseUrl ?? DEFAULT_BASE_URL}/demo-apps/chai-corner/`
          );
        else if (name.includes("password"))
          await field.fill(fixture?.password ?? "QA-Click-Audit-2026!");
        else if (type === "number") await field.fill("7");
        else if (type === "select-one")
          await field.selectOption({ index: 0 }).catch(() => undefined);
        else await field.fill(`QA click fixture ${route.id}`);
      }
      const beforeValidUrl = page.url();
      const beforeValid = await visibleSignature(page);
      resetEvents(events);
      const submit = formLocator
        .locator('button[type="submit"],input[type="submit"]')
        .first();
      if (!(await submit.count())) {
        results.push({
          id: `${route.id}:form:${form.index}`,
          label: form.label,
          status: "not-executed",
          reason:
            "No bounded submit control exists after valid fixture preparation.",
        });
        continue;
      }
      await submit.click({ timeout: ACTION_TIMEOUT_MS });
      await waitForSettled(page, events.pendingApi);
      const afterValid = await visibleSignature(page);
      const validObserved =
        events.requests.length > 0 ||
        page.url() !== beforeValidUrl ||
        afterValid !== beforeValid;
      const badResponses = events.responses.filter(response =>
        statusIsUnexpected(response.status, route, role, response.url)
      );
      results.push({
        id: `${route.id}:form:${form.index}`,
        label: form.label,
        status: validObserved && !badResponses.length ? "passed" : "failed",
        reason: badResponses.length
          ? `Valid fixture submission returned unexpected response status ${badResponses.map(response => response.status).join(", ")}.`
          : validObserved
            ? "Invalid and valid cases both produced observable application state; valid case used fixture-owned data."
            : "Valid submission completed with no request, navigation, or visible change.",
      });
    } catch (error) {
      results.push({
        id: `${route.id}:form:${form.index}`,
        label: form.label,
        status: "failed",
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}

async function login(
  page: Page,
  baseUrl: string,
  credential: RoleCredential,
  events: BrowserEvents
): Promise<void> {
  resetEvents(events);
  await page.goto(absoluteUrl(baseUrl, "/login"), {
    waitUntil: "domcontentloaded",
    timeout: 20_000,
  });
  await waitForSettled(page, events.pendingApi);
  await page.locator("#auth-email").fill(credential.email);
  await page.locator("#auth-password").fill(credential.password);
  await page
    .locator('button[type="submit"]')
    .click({ timeout: ACTION_TIMEOUT_MS });
  await page.waitForURL(
    url =>
      new URL(url).pathname.startsWith("/app") ||
      new URL(url).pathname.startsWith("/admin"),
    { timeout: 15_000 }
  );
  await waitForSettled(page, events.pendingApi);
}

async function auditRole(
  browser: Browser,
  role: RoleName,
  baseUrl: string,
  mode: Mode,
  fixture: ClickFixture | undefined,
  routes: RouteSpec[],
  report: AuditReport,
  persist: () => Promise<void>,
  shouldStop: () => boolean
): Promise<void> {
  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  const issues = report.runtimeIssues;
  const events: BrowserEvents = {
    requests: [],
    responses: [],
    failedRequests: [],
    errors: [],
    pendingApi: new Set(),
  };
  const eventContext: EventContext = { role, path: "/login" };
  attachEvents(page, events, eventContext, issues, baseUrl);
  await installRejectionProbe(page);
  const credential = credentialFor(role, fixture);
  try {
    await login(page, baseUrl, credential, events);
  } catch (error) {
    issues.push({
      role,
      path: "/login",
      kind: "login",
      message: redactText(
        error instanceof Error ? error.message : String(error)
      ),
    });
  }
  for (const [index, route] of routes.entries()) {
    if (shouldStop()) break;
    const key = `${role}:${route.id}`;
    if (
      report.routeResults.some(result => `${result.role}:${result.id}` === key)
    )
      continue;
    eventContext.path = route.path;
    const progress = {
      role,
      routeId: route.id,
      path: route.path,
      index: index + 1,
      total: routes.length,
    };
    report.progress.push({ stage: "before", ...progress });
    console.log(
      `CLICK_AUDIT_PROGRESS before ${role} ${route.id} ${index + 1}/${routes.length} ${route.path}`
    );
    await persist();
    const routeResult: RouteResult = {
      id: route.id,
      path: route.path,
      role,
      status: "passed",
      controls: [],
      forms: [],
      errors: [],
    };
    try {
      const navigation = await navigate(page, baseUrl, route, events, role);
      routeResult.httpStatus = navigation.status;
      routeResult.finalPath = navigation.finalPath;
      routeResult.title = await page.title();
      if (!navigation.settled) {
        routeResult.status = "failed";
        routeResult.errors.push(
          "API requests or loading UI did not settle within 10 seconds."
        );
      }
      if (
        statusIsUnexpected(
          navigation.status ?? 200,
          route,
          role,
          absoluteUrl(baseUrl, route.path)
        )
      ) {
        routeResult.status = "failed";
        routeResult.errors.push(`Unexpected HTTP status ${navigation.status}`);
      }
      const badNavigationResponses = events.responses.filter(response =>
        statusIsUnexpected(response.status, route, role, response.url)
      );
      if (badNavigationResponses.length) {
        routeResult.status = "failed";
        routeResult.errors.push(
          `Unexpected response status ${badNavigationResponses.map(response => response.status).join(", ")}`
        );
      }
      const controls = await collectVisibleControls(
        page,
        route.id,
        role,
        baseUrl
      );
      routeResult.controls = controls;
      report.controls.push(...controls);
      if (controls.some(control => control.status === "failed"))
        routeResult.status = "failed";
      routeResult.forms = await boundedFormAudit(
        page,
        route,
        role,
        mode,
        fixture,
        events
      );
      if (routeResult.forms.some(form => form.status === "failed"))
        routeResult.status = "failed";
      // Each safe control is replayed on a fresh route navigation. This avoids
      // cascading state and makes the evidence attributable to one control.
      for (const item of controls) {
        if (!item.safeReadOnly) continue;
        await navigate(page, baseUrl, route, events, role).catch(
          () => undefined
        );
        const result = await clickOne(page, item, baseUrl, route, role, events);
        const stored = routeResult.controls.find(
          control => control.id === item.id
        );
        if (stored) Object.assign(stored, result);
        const global = report.controls.find(control => control.id === item.id);
        if (global) Object.assign(global, result);
        if (result.status === "failed") routeResult.status = "failed";
        if (result.status === "passed") {
          const knownIds = new Set(
            routeResult.controls.map(control => control.id)
          );
          const revealed = await collectVisibleControls(
            page,
            route.id,
            role,
            baseUrl
          );
          for (const child of revealed) {
            if (knownIds.has(child.id)) continue;
            routeResult.controls.push(child);
            report.controls.push(child);
            if (child.safeReadOnly) {
              const childResult = await clickOne(
                page,
                child,
                baseUrl,
                route,
                role,
                events
              );
              Object.assign(child, childResult);
              Object.assign(
                report.controls.find(control => control.id === child.id) ??
                  child,
                childResult
              );
              if (childResult.status === "failed")
                routeResult.status = "failed";
            }
          }
        }
      }
      const rejections = await page
        .evaluate(
          () =>
            (window as Window & { __koteUnhandled?: string[] })
              .__koteUnhandled ?? []
        )
        .catch(() => [] as string[]);
      if (rejections.length) {
        routeResult.status = "failed";
        routeResult.errors.push(
          ...rejections.map(message => `unhandledrejection: ${message}`)
        );
      }
      if (events.failedRequests.length)
        routeResult.errors.push(...events.failedRequests.map(redactText));
      if (events.errors.length)
        routeResult.errors.push(...events.errors.map(redactText));
    } catch (error) {
      routeResult.status = "failed";
      routeResult.errors.push(
        redactText(error instanceof Error ? error.message : String(error))
      );
      issues.push({
        role,
        path: route.path,
        kind: "route",
        message: routeResult.errors.at(-1) ?? "route failed",
      });
    }
    report.routeResults.push(routeResult);
    report.progress.push({
      stage: "after",
      ...progress,
      status: routeResult.status,
    });
    console.log(
      `CLICK_AUDIT_PROGRESS after ${role} ${route.id} ${index + 1}/${routes.length} ${route.path} ${routeResult.status}`
    );
    await persist();
  }
  await context.close();
}

function summarize(report: AuditReport): void {
  const all = report.controls;
  const passed = all.filter(control => control.status === "passed").length;
  const failed =
    all.filter(control => control.status === "failed").length +
    report.routeResults.filter(route => route.status === "failed").length +
    report.runtimeIssues.length;
  const notExecuted =
    all.filter(control => control.status === "not-executed").length +
    report.routeResults
      .flatMap(route => route.forms)
      .filter(form => form.status === "not-executed").length;
  const unsupported = all.filter(control => !control.safeReadOnly).length;
  report.summary = {
    passed,
    failed,
    notExecuted,
    unsupported,
    coverageClaim:
      failed === 0 &&
      notExecuted === 0 &&
      unsupported === 0 &&
      report.runtimeIssues.length === 0
        ? "full"
        : "partial",
  };
}

function sanitizeReport(report: AuditReport): AuditReport {
  const sanitize = (value: unknown, key = ""): unknown => {
    if (/password|token|secret|credential|session/i.test(key))
      return "[REDACTED]";
    if (typeof value === "string") return redactText(value);
    if (Array.isArray(value)) return value.map(item => sanitize(item));
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([entryKey, entryValue]) => [
          entryKey,
          sanitize(entryValue, entryKey),
        ])
      );
    return value;
  };
  return sanitize(report) as AuditReport;
}

async function writeReport(
  report: AuditReport,
  partial = false
): Promise<void> {
  await mkdir(outputDir(), { recursive: true });
  const safeReport = sanitizeReport(report);
  const jsonPath = `${outputDir()}/click-audit${partial ? ".partial" : ""}.json`;
  const mdPath = `${outputDir()}/click-audit${partial ? ".partial" : ""}.md`;
  const tempPath = `${jsonPath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(safeReport, null, 2)}\n`);
  await rename(tempPath, jsonPath);
  const lines = [
    "# Click audit execution",
    "",
    `- Generated: ${safeReport.generatedAt}`,
    `- Build fingerprint: ${safeReport.buildFingerprint}`,
    `- Base URL: ${safeReport.baseUrl}`,
    `- Mode: ${safeReport.mode}`,
    `- Route inventory: ${safeReport.routeCount} entries`,
    `- Route filter: ${safeReport.routeFilter.length ? safeReport.routeFilter.join(", ") : "all"}`,
    `- Roles executed: ${safeReport.roles.join(", ")}`,
    `- Coverage claim: **${safeReport.summary.coverageClaim}**`,
    `- Controls passed: ${safeReport.summary.passed}`,
    `- Controls failed: ${safeReport.summary.failed}`,
    `- Controls not executed: ${safeReport.summary.notExecuted}`,
    `- Controls explicitly unsupported: ${safeReport.summary.unsupported}`,
    `- Partial snapshot: ${partial ? "yes" : "no"}`,
    "",
    "## Exact route/control results",
    "",
  ];
  for (const route of safeReport.routeResults) {
    lines.push(
      `### ${route.id} · ${route.role} · ${route.path} · ${route.status}`
    );
    lines.push(
      `- Final path: ${route.finalPath ?? "not reached"}; HTTP: ${route.httpStatus ?? "unknown"}`
    );
    lines.push(
      `- Controls discovered: ${route.controls.length}; forms: ${route.forms.length}`
    );
    for (const control of route.controls)
      lines.push(
        `  - ${control.status} · ${control.kind} · ${control.label} · ${control.reason ?? ""}`
      );
    for (const form of route.forms)
      lines.push(`  - ${form.status} · form · ${form.label} · ${form.reason}`);
    for (const error of route.errors) lines.push(`- Error: ${error}`);
    lines.push("");
  }
  if (safeReport.runtimeIssues.length) {
    lines.push(
      "## Runtime issues",
      "",
      ...safeReport.runtimeIssues.map(
        issue =>
          `- ${issue.role} ${issue.path} · ${issue.kind} · ${issue.message}`
      ),
      ""
    );
  }
  await writeFile(mdPath, `${lines.join("\n")}\n`);
}

export async function runClickAudit(): Promise<AuditReport> {
  const mode = parseMode();
  const roles = parseRoles();
  if (!roles.length) throw new Error("No valid roles selected");
  if (mode === "full" && process.env.CLICK_AUDIT_ALLOW_MUTATIONS !== "1")
    throw new Error(
      "Full mode is mutation-capable; set CLICK_AUDIT_ALLOW_MUTATIONS=1 only after parent approval."
    );
  const routeFilter = parseRouteFilter();
  const selectedRoutes = selectRoutes(routeFilter);
  const identity = await buildIdentity();
  let fixture: ClickFixture | undefined;
  const baseUrl = DEFAULT_BASE_URL;
  let report: AuditReport = {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    version: identity.version,
    buildFingerprint: identity.buildFingerprint,
    baseUrl,
    mode,
    routeCount: selectedRoutes.length,
    roles,
    routeFilter,
    resumed: false,
    routeResults: [],
    controls: [],
    runtimeIssues: [],
    progress: [],
    summary: {
      passed: 0,
      failed: 0,
      notExecuted: 0,
      unsupported: 0,
      coverageClaim: "partial",
    },
  };
  const partialPath = `${outputDir()}/click-audit.partial.json`;
  if (mode === "readonly") {
    try {
      const candidate = JSON.parse(
        await readFile(partialPath, "utf8")
      ) as AuditReport;
      if (canResumeReport(candidate, report)) {
        report = {
          ...candidate,
          resumed: true,
          routeCount: selectedRoutes.length,
        };
        console.log(
          `CLICK_AUDIT_RESUME reused ${report.routeResults.length} completed route results`
        );
      } else {
        console.log(
          "CLICK_AUDIT_RESUME discarded stale partial snapshot (build/version/base/mode/roles/routes mismatch)"
        );
      }
    } catch {
      // No prior snapshot is the normal first-run path.
    }
  }
  let stopRequested = false;
  let signalPersist: Promise<void> | undefined;
  let persistChain = Promise.resolve();
  const persist = () => {
    const next = persistChain.then(() => writeReport(report, true));
    persistChain = next.catch(() => undefined);
    return next;
  };
  const onSignal = () => {
    stopRequested = true;
    signalPersist ??= persist().catch(error =>
      console.error(
        `CLICK_AUDIT_PARTIAL_WRITE_FAILED ${error instanceof Error ? error.message : String(error)}`
      )
    );
  };
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);
  try {
    if (mode === "full") fixture = await createClickFixtures({ baseUrl });
    const routes = resolveRoutes(selectedRoutes, mode, fixture);
    const browser = await chromium.launch({ headless: true });
    // Roles are sequential by design: never exceed the two-context audit cap.
    for (const role of roles) {
      if (stopRequested) break;
      await auditRole(
        browser,
        role,
        baseUrl,
        mode,
        fixture,
        routes,
        report,
        persist,
        () => stopRequested
      );
    }
    await browser.close();
    if (signalPersist) await signalPersist;
  } finally {
    if (fixture)
      await cleanupClickFixtures(fixture).catch(error =>
        report.runtimeIssues.push({
          role: "owner",
          path: "fixture-cleanup",
          kind: "cleanup",
          message: error instanceof Error ? error.message : String(error),
        })
      );
    process.removeListener("SIGTERM", onSignal);
    process.removeListener("SIGINT", onSignal);
  }
  summarize(report);
  await writeReport(report);
  return report;
}

if (process.argv[1]?.endsWith("click-audit.ts")) {
  runClickAudit()
    .then(report => {
      console.log(
        JSON.stringify(
          {
            mode: report.mode,
            routes: report.routeCount,
            roles: report.roles,
            summary: report.summary,
          },
          null,
          2
        )
      );
      if (report.summary.failed > 0) process.exitCode = 1;
    })
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
}
