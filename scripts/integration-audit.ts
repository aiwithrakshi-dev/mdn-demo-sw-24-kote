/*!
 * Kote integration audit · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 *
 * Bounded, read-mostly integration checks for the local fictional demo apps.
 * Secrets are supplied through environment variables and are never written to results.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = (process.env.KOTE_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  ""
);
const API = `${BASE}/api/v1`;
const OUT =
  process.env.KOTE_AUDIT_OUT ?? path.resolve(process.cwd(), "output/reports");
const REQUEST_TIMEOUT_MS = Number(
  process.env.KOTE_REQUEST_TIMEOUT_MS ?? 12_000
);
const SCAN_TIMEOUT_MS = Number(process.env.KOTE_SCAN_TIMEOUT_MS ?? 240_000);
const HEALTH_TIMEOUT_MS = Number(process.env.KOTE_HEALTH_TIMEOUT_MS ?? 90_000);
const PASSWORD = process.env.KOTE_DEMO_PASSWORD ?? "";
const APP_PASSWORD = process.env.KOTE_DEMO_APP_PASSWORD ?? "";

const accounts = [
  { key: "owner", email: "owner@pixelkatte.demo", workspace: 1, role: "owner" },
  { key: "admin", email: "admin@pixelkatte.demo", workspace: 1, role: "admin" },
  {
    key: "member",
    email: "member@pixelkatte.demo",
    workspace: 1,
    role: "member",
  },
  {
    key: "clientViewer",
    email: "client@chaicorner.demo",
    workspace: 1,
    role: "clientViewer",
  },
  { key: "soloOwner", email: "owner@solo.demo", workspace: 2, role: "owner" },
  {
    key: "platformAdmin",
    email: "admin@kote.demo",
    workspace: 1,
    role: "platformAdmin",
  },
] as const;

type Json =
  | Record<string, unknown>
  | unknown[]
  | string
  | number
  | boolean
  | null;
type Session = {
  key: string;
  cookie: string;
  user: Record<string, unknown>;
  workspace: Record<string, unknown>;
};
type Check = {
  name: string;
  status: "pass" | "fail" | "skip";
  durationMs: number;
  details?: Record<string, unknown>;
};
type ScanResult = {
  id: number;
  status: string;
  findings: Array<Record<string, unknown>>;
  app?: Record<string, unknown> | null;
  scan?: Record<string, unknown>;
};

const checks: Check[] = [];
const sessions = new Map<string, Session>();

function now(): number {
  return Date.now();
}
function safeId(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}
function shortError(value: unknown): string {
  const text =
    value instanceof Error ? value.message : String(value ?? "unknown");
  return text
    .replace(
      /(password|token|secret|cookie|authorization|api[_-]?key|ciphertext|iv|auth[_-]?tag)\s*[:=]\s*[^,;\s]+/gi,
      "$1=[REDACTED]"
    )
    .slice(0, 240);
}
function safeDetails(value: unknown): unknown {
  if (value == null || typeof value === "number" || typeof value === "boolean")
    return value;
  if (typeof value === "string")
    return value
      .replace(
        /(password|token|secret|cookie|authorization|api[_-]?key|ciphertext|iv|auth[_-]?tag)\s*[:=]\s*[^,;\s]+/gi,
        "$1=[REDACTED]"
      )
      .slice(0, 240);
  if (Array.isArray(value)) return value.slice(0, 20).map(safeDetails);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (
        /password|token|secret|cookie|authorization|api[_-]?key|ciphertext|iv|auth[_-]?tag|response.?body|phone|email/i.test(
          key
        )
      ) {
        out[key] = "[REDACTED]";
      } else out[key] = safeDetails(item);
    }
    return out;
  }
  return String(value);
}
function record(
  name: string,
  started: number,
  ok: boolean,
  details?: unknown
): void {
  const check: Check = {
    name,
    status: ok ? "pass" : "fail",
    durationMs: Date.now() - started,
  };
  if (details !== undefined)
    check.details = safeDetails(details) as Record<string, unknown>;
  checks.push(check);
  console.log(`${check.status.toUpperCase()} ${name} ${check.durationMs}ms`);
}
function skip(name: string, details: unknown): void {
  const started = now();
  checks.push({
    name,
    status: "skip",
    durationMs: Date.now() - started,
    details: safeDetails(details) as Record<string, unknown>,
  });
  console.log(`SKIP ${name}`);
}
async function request(
  pathname: string,
  init: RequestInit = {},
  session?: Session
): Promise<{
  status: number;
  headers: Headers;
  data: Json | null;
  bytes: Uint8Array;
  durationMs: number;
}> {
  const started = now();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("Origin", BASE);
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (session?.cookie) headers.set("Cookie", session.cookie);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API}${pathname}`, {
      ...init,
      headers,
      signal: controller.signal,
      redirect: "manual",
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    const type = response.headers.get("content-type") ?? "";
    let data: Json | null = null;
    if (type.includes("json")) {
      try {
        data = JSON.parse(new TextDecoder().decode(bytes)) as Json;
      } catch {
        data = null;
      }
    }
    return {
      status: response.status,
      headers: response.headers,
      data,
      bytes,
      durationMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}
async function json(
  pathname: string,
  body: Record<string, unknown>,
  session?: Session
): Promise<Awaited<ReturnType<typeof request>>> {
  return request(
    pathname,
    { method: "POST", body: JSON.stringify(body) },
    session
  );
}
async function patch(
  pathname: string,
  body: Record<string, unknown>,
  session?: Session
): Promise<Awaited<ReturnType<typeof request>>> {
  return request(
    pathname,
    { method: "PATCH", body: JSON.stringify(body) },
    session
  );
}
async function waitHealth(): Promise<boolean> {
  const started = now();
  let last: unknown = null;
  while (Date.now() - started < HEALTH_TIMEOUT_MS) {
    try {
      const response = await fetch(`${BASE}/api/health`, {
        signal: AbortSignal.timeout(5_000),
      });
      last = await response.text();
      if (response.status === 200) return true;
    } catch (error) {
      last = shortError(error);
    }
    await new Promise(resolve => setTimeout(resolve, 3_000));
  }
  record("health.ready", started, false, { last });
  return false;
}
async function login(
  account: (typeof accounts)[number]
): Promise<Session | null> {
  const started = now();
  const response = await json("/auth/login", {
    email: account.email,
    password: PASSWORD,
  });
  const setCookie = response.headers.get("set-cookie") ?? "";
  const data = response.data as Record<string, any> | null;
  const cookie = setCookie.match(/kt_session=[^;]+/)?.[0] ?? "";
  const ok =
    response.status === 200 && Boolean(cookie) && Boolean(data?.workspace);
  record(`auth.login.${account.key}`, started, ok, {
    status: response.status,
    workspaceId: data?.workspace?.id,
    role: data?.user?.role,
  });
  if (!ok) return null;
  const session: Session = {
    key: account.key,
    cookie,
    user: data?.user ?? {},
    workspace: data?.workspace ?? {},
  };
  sessions.set(account.key, session);
  return session;
}
async function getScan(
  session: Session,
  id: number
): Promise<ScanResult | null> {
  const response = await request(`/scans/${id}`, {}, session);
  if (
    response.status !== 200 ||
    !response.data ||
    typeof response.data !== "object"
  )
    return null;
  const data = response.data as Record<string, any>;
  return {
    id,
    status: String(data.scan?.status ?? "unknown"),
    findings: Array.isArray(data.findings) ? data.findings : [],
    app: data.app,
    scan: data.scan,
  };
}
async function waitScan(
  session: Session,
  id: number
): Promise<ScanResult | null> {
  const started = now();
  let last: ScanResult | null = null;
  while (Date.now() - started < SCAN_TIMEOUT_MS) {
    last = await getScan(session, id);
    if (last && ["completed", "failed", "cancelled"].includes(last.status))
      return last;
    await new Promise(resolve => setTimeout(resolve, 2_000));
  }
  return last;
}
async function runScan(
  session: Session,
  name: string,
  appId: number,
  profile: string,
  consents: Record<string, unknown>,
  password?: string
): Promise<ScanResult | null> {
  const started = now();
  const body: Record<string, unknown> = { appId, profile, consents };
  if (password) body.password = password;
  const queued = await json("/scans", body, session);
  const scanId = safeId((queued.data as any)?.scan?.id);
  if (queued.status !== 202 || !scanId) {
    record(`${name}.enqueue`, started, false, {
      status: queued.status,
      error: (queued.data as any)?.error?.code,
    });
    return null;
  }
  const result = await waitScan(session, scanId);
  const ok = Boolean(result && result.status === "completed");
  record(`${name}.complete`, started, ok, {
    scanId,
    status: result?.status,
    findingCount: result?.findings?.length,
    phase: (result?.scan as any)?.phase,
  });
  return result;
}
async function saveReport(
  session: Session,
  scan: ScanResult,
  appName: string
): Promise<void> {
  const safeName = appName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  for (const format of ["json", "csv", "sarif", "pdf"] as const) {
    const started = now();
    const response = await request(
      `/reports/${scan.id}.${format}`,
      {},
      session
    );
    const target = path.join(OUT, `${safeName}.${format}`);
    const usable = response.status === 200 && response.bytes.length > 0;
    if (usable) await writeFile(target, response.bytes);
    record(`report.${safeName}.${format}`, started, usable, {
      scanId: scan.id,
      status: response.status,
      bytes: response.bytes.length,
      path: usable ? target : undefined,
    });
  }
}
function findingIds(scan: ScanResult): string[] {
  return scan.findings
    .map(item => String(item.ruleId ?? item.rule_id ?? ""))
    .filter(Boolean)
    .sort();
}

async function main(): Promise<void> {
  const started = now();
  await mkdir(OUT, { recursive: true });
  if (!PASSWORD || !APP_PASSWORD) {
    skip(
      "credentials.inputs",
      "Set KOTE_DEMO_PASSWORD and KOTE_DEMO_APP_PASSWORD; no credential values are logged or persisted."
    );
  }
  if (!(await waitHealth())) {
    const result = {
      generatedAt: new Date().toISOString(),
      base: BASE,
      checks,
      blocked: "health_not_ready",
    };
    await writeFile(
      path.join(OUT, "integration-results.json"),
      `${JSON.stringify(result, null, 2)}\n`
    );
    process.exitCode = 2;
    return;
  }
  record("health.ready", started, true, { base: BASE });
  if (!PASSWORD || !APP_PASSWORD) {
    skip(
      "integration.auth_and_scans",
      "Required test passwords were not provided through environment variables."
    );
    await writeFile(
      path.join(OUT, "integration-results.json"),
      `${JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, checks }, null, 2)}\n`
    );
    process.exitCode = 2;
    return;
  }
  for (const account of accounts) await login(account);
  const owner = sessions.get("owner");
  const admin = sessions.get("platformAdmin");
  const member = sessions.get("member");
  const client = sessions.get("clientViewer");
  const solo = sessions.get("soloOwner");
  if (!owner || !admin || !member || !client || !solo) {
    skip(
      "integration.remaining",
      "One or more demo roles could not authenticate."
    );
  } else {
    let chaiStandard: ScanResult | null = null;
    let chaiFull: ScanResult | null = null;
    let tutorlyStandard: ScanResult | null = null;
    let chaiFullInputs = false;

    for (const [label, session, appId] of [
      ["chai", owner, 1],
      ["tutorly", owner, 2],
    ] as const) {
      const startedCheck = now();
      const response = await json(
        `/apps/${appId}/verification/check`,
        {},
        session
      );
      record(
        `verification.file.${label}`,
        startedCheck,
        response.status === 200 && (response.data as any)?.verified === true,
        {
          status: response.status,
          verified: (response.data as any)?.verified,
          method: (response.data as any)?.verification?.method,
        }
      );
    }

    for (const [label, session, appId] of [
      ["workspace-cross-owner", solo, 1],
      ["workspace-cross-solo", owner, 9],
    ] as const) {
      const startedCheck = now();
      const response = await request(`/apps/${appId}`, {}, session);
      record(`isolation.${label}`, startedCheck, response.status === 404, {
        status: response.status,
      });
    }
    const clientApps = await request("/apps", {}, client);
    record(
      "isolation.client-app-list",
      now(),
      clientApps.status === 200 &&
        Array.isArray((clientApps.data as any)?.apps) &&
        (clientApps.data as any).apps.every(
          (app: any) => Number(app.clientId) === 1
        ),
      {
        status: clientApps.status,
        appCount: (clientApps.data as any)?.apps?.length,
      }
    );
    const clientTutorly = await request("/apps/2", {}, client);
    record(
      "isolation.client-cross-client-404",
      now(),
      clientTutorly.status === 404,
      { status: clientTutorly.status }
    );

    const memberFull = await json(
      "/scans",
      {
        appId: 1,
        profile: "full",
        consents: { ownership: true, supabase: true, twoAccount: true },
      },
      member
    );
    record("permissions.member-full-403", now(), memberFull.status === 403, {
      status: memberFull.status,
      code: (memberFull.data as any)?.error?.code,
    });
    const noStepUp = await json(
      "/scans",
      {
        appId: 1,
        profile: "full",
        consents: { ownership: true, supabase: true, twoAccount: true },
      },
      owner
    );
    record(
      "permissions.full-without-step-up-403",
      now(),
      noStepUp.status === 403,
      { status: noStepUp.status, code: (noStepUp.data as any)?.error?.code }
    );
    const clientFull = await json(
      "/scans",
      {
        appId: 1,
        profile: "full",
        consents: { ownership: true, supabase: true, twoAccount: true },
        password: APP_PASSWORD,
      },
      client
    );
    record("permissions.client-full-403", now(), clientFull.status === 403, {
      status: clientFull.status,
      code: (clientFull.data as any)?.error?.code,
    });

    chaiStandard = await runScan(owner, "scan.chai.standard", 1, "standard", {
      ownership: true,
    });
    tutorlyStandard = await runScan(
      owner,
      "scan.tutorly.standard",
      2,
      "standard",
      { ownership: true }
    );

    const step = await json("/auth/step-up", { password: PASSWORD }, owner);
    record("step-up.owner", now(), step.status === 200, {
      status: step.status,
      hasExpiry: Boolean((step.data as any)?.expiresAt),
    });
    if (step.status === 200) {
      const input1 = await json(
        "/apps/1/test-accounts",
        {
          label: "Asha",
          username: "asha@chai.demo",
          password: APP_PASSWORD,
          deleteAfter: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
        owner
      );
      const input2 = await json(
        "/apps/1/test-accounts",
        {
          label: "Ravi",
          username: "ravi@chai.demo",
          password: APP_PASSWORD,
          deleteAfter: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
        owner
      );
      const policy = {
        tables: [{ name: "orders", rls_enabled: true }],
        policies: [
          {
            table: "orders",
            command: "select",
            roles: ["authenticated"],
            using: "(user_metadata->>'id') = user_id",
          },
        ],
        views: [],
        grants: [],
      };
      const policyResponse = await json(
        "/apps/1/policy-exports",
        {
          policy,
          deleteAfter: new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000
          ).toISOString(),
        },
        owner
      );
      chaiFullInputs =
        input1.status === 201 &&
        input2.status === 201 &&
        policyResponse.status === 201;
      record("resources.encrypted-inputs", now(), chaiFullInputs, {
        testAccountStatuses: [input1.status, input2.status],
        policyStatus: policyResponse.status,
        noCleartextResponse: !JSON.stringify(input1.data)
          .toLowerCase()
          .includes("password"),
      });
      if (chaiFullInputs)
        chaiFull = await runScan(
          owner,
          "scan.chai.full",
          1,
          "full",
          {
            ownership: true,
            supabase: true,
            twoAccount: true,
            keepTestAccounts: true,
          },
          PASSWORD
        );
      else
        skip("scan.chai.full", "Encrypted scan inputs could not be created.");
    }

    if (chaiStandard) {
      const ids = findingIds(chaiStandard);
      record(
        "findings.chai.standard",
        now(),
        [
          "KT-SEC-001",
          "KT-SEC-002",
          "KT-AC-001",
          "KT-EX-001",
          "KT-HD-001",
          "KT-DEP-001",
        ].every(id => ids.includes(id)),
        { scanId: chaiStandard.id, findingIds: ids }
      );
      await saveReport(owner, chaiStandard, "chai");
      const requests = await request(
        `/scans/${chaiStandard.id}/requests`,
        {},
        owner
      );
      const rows = Array.isArray((requests.data as any)?.requests)
        ? (requests.data as any).requests
        : [];
      record(
        "requests.chai.read-only-and-scope",
        now(),
        requests.status === 200 &&
          rows.length > 0 &&
          rows.every(
            (row: any) =>
              ["GET", "HEAD", "OPTIONS"].includes(row.method) &&
              new URL(String(row.url)).origin === new URL(BASE).origin &&
              (new URL(String(row.url)).pathname === "/demo-apps/chai-corner" ||
                new URL(String(row.url)).pathname.startsWith(
                  "/demo-apps/chai-corner/"
                ))
          ),
        {
          scanId: chaiStandard.id,
          requestCount: rows.length,
          methods: [...new Set(rows.map((row: any) => row.method))],
        }
      );
    }
    if (tutorlyStandard) {
      const ids = findingIds(tutorlyStandard);
      record(
        "findings.tutorly.standard",
        now(),
        ids.length === 3 &&
          ["KT-EX-001", "KT-HD-004", "KT-HD-005"].every(id =>
            ids.includes(id)
          ) &&
          tutorlyStandard.findings.every((finding: any) =>
            finding.ruleId === "KT-EX-001"
              ? finding.severity === "Medium"
              : finding.severity === "Low"
          ),
        { scanId: tutorlyStandard.id, findingIds: ids }
      );
      await saveReport(owner, tutorlyStandard, "tutorly");
    }
    if (chaiFull) {
      const ids = findingIds(chaiFull);
      record(
        "findings.chai.full",
        now(),
        ["KT-SB-001", "KT-SB-003", "KT-AC-002"].every(id => ids.includes(id)),
        { scanId: chaiFull.id, findingIds: ids }
      );
      await saveReport(owner, chaiFull, "chai-full");
    }

    const toggleOff = await patch(
      "/admin/demo-apps/chai-corner/ownership",
      { enabled: false },
      admin
    );
    let refused: Awaited<ReturnType<typeof request>>;
    let refusedScan: ScanResult | null = null;
    try {
      refused = await json(
        "/scans",
        { appId: 1, profile: "standard", consents: { ownership: true } },
        owner
      );
      const refusedId = safeId((refused.data as any)?.scan?.id);
      if (refused.status === 202 && refusedId)
        refusedScan = await waitScan(owner, refusedId);
    } finally {
      await patch(
        "/admin/demo-apps/chai-corner/ownership",
        { enabled: true },
        admin
      );
    }
    record(
      "verification.removed-token-refuses-scan",
      now(),
      toggleOff.status === 200 &&
        ([403, 409].includes(refused.status) ||
          (refused.status === 202 && refusedScan?.status === "failed")),
      {
        toggleStatus: toggleOff.status,
        refusedStatus: refused.status,
        workerStatus: refusedScan?.status,
        code: (refused.data as any)?.error?.code,
      }
    );
    const toggleOn = await patch(
      "/admin/demo-apps/chai-corner/ownership",
      { enabled: true },
      admin
    );
    record("verification.restore-token", now(), toggleOn.status === 200, {
      status: toggleOn.status,
    });

    const cancelQueued = await json(
      "/scans",
      { appId: 1, profile: "standard", consents: { ownership: true } },
      owner
    );
    const cancelId = safeId((cancelQueued.data as any)?.scan?.id);
    if (cancelId) {
      const cancelled = await request(
        `/scans/${cancelId}/cancel`,
        { method: "POST" },
        owner
      );
      const final = await waitScan(owner, cancelId);
      record(
        "scan.cancel",
        now(),
        cancelled.status === 200 && final?.status === "cancelled",
        {
          scanId: cancelId,
          cancelStatus: cancelled.status,
          finalStatus: final?.status,
        }
      );
    } else skip("scan.cancel", "Scan could not be queued.");

    const findingsResponse = await request("/findings?appId=1", {}, owner);
    const firstFinding = ((findingsResponse.data as any)?.findings ?? [])[0];
    const findingId = safeId(firstFinding?.id);
    if (findingId) {
      const fixStatuses: Record<string, number> = {};
      for (const kind of ["prompt", "sql", "config", "patch", "pullRequest"]) {
        const fix = await json(
          `/findings/${findingId}/fixes`,
          { kind, builder: "fictional-builder" },
          owner
        );
        fixStatuses[kind] = fix.status;
      }
      record(
        "fixes.all-kinds",
        now(),
        Object.values(fixStatuses).every(status => status === 201),
        { findingId, statuses: fixStatuses }
      );
      const falsePositive = await json(
        `/findings/${findingId}/status`,
        {
          status: "falsePositive",
          reason: "Audit-only targeted state transition.",
        },
        owner
      );
      record(
        "findings.mark-false-positive",
        now(),
        falsePositive.status === 200,
        { findingId, status: falsePositive.status }
      );
      const reset = await json(
        `/findings/${findingId}/status`,
        { status: "open", reason: "Reopen after audit transition." },
        owner
      );
      record("findings.reset-reopened", now(), reset.status === 200, {
        findingId,
        status: reset.status,
      });
    } else
      skip(
        "fixes.all-kinds",
        "No actual finding was available after the standard scan."
      );

    const requestsEndpoint = chaiStandard
      ? await request(`/scans/${chaiStandard.id}/requests`, {}, owner)
      : null;
    record(
      "request-log.methods-scope",
      now(),
      Boolean(requestsEndpoint && requestsEndpoint.status === 200),
      { status: requestsEndpoint?.status }
    );

    const monitor = await json(
      "/monitors",
      { appId: 1, cadence: "daily", checks: { headers: true } },
      owner
    );
    const monitorId = safeId((monitor.data as any)?.monitor?.id);
    if (monitorId) {
      const run = await request(
        `/monitors/${monitorId}/run`,
        { method: "POST" },
        owner
      );
      const monitorScanId = safeId((run.data as any)?.scan?.id);
      const monitorScan = monitorScanId
        ? await waitScan(owner, monitorScanId)
        : null;
      record(
        "monitor.run.actual-scan",
        now(),
        run.status === 202 && monitorScan?.status === "completed",
        { monitorId, scanId: monitorScanId, status: monitorScan?.status }
      );
    } else skip("monitor.run.actual-scan", "Monitor was not created.");
  }
  const output = {
    generatedAt: new Date().toISOString(),
    base: BASE,
    checks,
    scanIds: checks.flatMap(check =>
      safeId(check.details?.scanId) ? [safeId(check.details?.scanId)] : []
    ),
    note: "Results contain safe identifiers and durations only; seeded-history fixture rows are not used as actual scan evidence.",
  };
  await writeFile(
    path.join(OUT, "integration-results.json"),
    `${JSON.stringify(output, null, 2)}\n`
  );
  const failed = checks.filter(check => check.status === "fail").length;
  process.exitCode = failed ? 1 : 0;
}

main().catch(async error => {
  const result = {
    generatedAt: new Date().toISOString(),
    base: BASE,
    checks,
    fatal: shortError(error),
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(
    path.join(OUT, "integration-results.json"),
    `${JSON.stringify(result, null, 2)}\n`
  );
  console.error(`FATAL ${shortError(error)}`);
  process.exitCode = 1;
});
