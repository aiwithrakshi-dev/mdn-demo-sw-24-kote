/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { createHash } from "node:crypto";
import { parse } from "acorn";
import {
  ALLOWED_METHODS,
  inExactScope,
  safeGet,
  safeRequest,
  safeSignIn,
  redactResponseEvidence,
  redactRequestUrl,
  ScanBudget,
  SCAN_LIMITS,
} from "./safe-scan";
import {
  parseSourceMapBody,
  resolveSourceMapPosition,
  sourceMapReference,
  type SourceMapUnresolvedReason,
} from "./source-map";

export type ScanFinding = {
  ruleId: string;
  severity: string;
  confidence: number;
  fingerprint: string;
  location: Record<string, unknown>;
  evidenceRedacted: Record<string, unknown>;
};
export type ScanRequest = {
  method: string;
  url: string;
  purpose: string;
  statusCode: number | null;
  bytes: number;
  durationMs: number;
};
export type ScanProfile = "standard" | "supabase" | "two-account" | "full";
export type TestAccount = { email: string; password: string; label?: string };
export type ScanOptions = {
  profile?: ScanProfile | string;
  consents?:
    | { supabase?: boolean; twoAccount?: boolean; robots?: boolean }
    | string[];
  testAccounts?:
    | TestAccount[]
    | { accountA: TestAccount; accountB: TestAccount };
  policyExport?: unknown;
  ruleId?: string;
  budget?: ScanBudget;
  ownershipAlreadyVerified?: boolean;
};
export type ScanResult = {
  findings: ScanFinding[];
  requests: ScanRequest[];
  pages: number;
  bytes: number;
  phase: string;
  limits: typeof SCAN_LIMITS;
  checkedRules: string[];
  checkStates: Record<string, TwoAccountCheckState>;
  confirmedAbsentFingerprints?: string[];
};

export type TwoAccountCheckState = {
  status: "checked" | "unresolved" | "not-checked";
  reason: string;
};

type ResponseRecord = {
  url: string;
  status: number;
  headers: Headers;
  body: string;
  purpose: string;
};
type BundleSourceMap = {
  map?: unknown;
  url?: string;
  unresolvedReason?: SourceMapUnresolvedReason;
};
const STANDARD_PHASES = [
  "verify",
  "discover",
  "bundles",
  "secrets",
  "headers",
  "exposure",
  "access",
  "dependencies",
];
const PERSONAL_COLUMNS =
  /(^|_)(email|phone|mobile|name|address|aadhaar|pan|dob|date_of_birth|contact)(_|$)/i;
const API_PATH =
  /(?:https?:\/\/[^\s"'`]+)?(\/[^\s"'`<>)]*\/api\/[A-Za-z0-9_./:-]+)/g;
const SOURCE_MAP_PATH = /(?:src|source|webpack|vite|\.map)/i;

function fingerprint(ruleId: string, location: string): string {
  // Location is canonicalized; a targeted recheck therefore retains the existing fingerprint.
  return createHash("sha256")
    .update(`${ruleId}|${location.replace(/\/+$/, "") || "/"}`)
    .digest("hex");
}

function makeFinding(
  ruleId: string,
  severity: string,
  location: string,
  explanation: string,
  evidence: Record<string, unknown>,
  confidence = 100
): ScanFinding {
  return {
    ruleId,
    severity,
    confidence,
    fingerprint: fingerprint(ruleId, location),
    location: { path: location },
    evidenceRedacted: { explanation, ...evidence },
  };
}

function shouldRun(
  options: ScanOptions,
  name: "supabase" | "two-account"
): boolean {
  const profile = String(options.profile ?? "standard").toLowerCase();
  const consents = options.consents;
  const consent = Array.isArray(consents)
    ? consents.includes(name)
    : consents?.[name === "two-account" ? "twoAccount" : "supabase"] === true;
  return profile === "full" || profile === name || consent === true;
}

function addIfTargeted(
  findings: ScanFinding[],
  finding: ScanFinding,
  ruleId?: string
): void {
  if (!ruleId || finding.ruleId === ruleId) findings.push(finding);
}

function markChecked(
  checkedRules: string[],
  selectedRuleId: string | undefined,
  ruleId: string
): boolean {
  if (selectedRuleId && selectedRuleId !== ruleId) return false;
  if (!checkedRules.includes(ruleId)) checkedRules.push(ruleId);
  return true;
}

function extractUrls(text: string, base: URL, scopePath: string): string[] {
  const values = new Set<string>();
  const add = (value: string) => {
    try {
      const url = new URL(value, base);
      if (inExactScope(url.toString(), base.toString(), scopePath))
        values.add(url.toString());
    } catch {
      /* fixture text is untrusted input */
    }
  };
  for (const match of text.matchAll(/(?:href|src)\s*=\s*["']([^"']+)["']/gi))
    add(match[1]);
  for (const match of text.matchAll(API_PATH)) add(match[1]);
  return [...values];
}

function extractSupabaseProject(text: string): string | null {
  const match = text.match(
    /https?:\/\/([a-z0-9-]+\.supabase\.co)(?:\/[^\s"'`]*)?/i
  );
  return match ? `https://${match[1]}` : null;
}

export function requestCacheKey(
  url: string,
  headers?: Record<string, string>
): string {
  const normalizedHeaders = Object.entries(headers ?? {})
    .map(([name, value]) => [name.toLowerCase(), value] as const)
    .sort(([left], [right]) => left.localeCompare(right));
  return `${url}\n${JSON.stringify(normalizedHeaders)}`;
}

function parseJsonBody(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function bodyColumnsAndCount(body: string): {
  count: number | null;
  columns: string[];
  rows: unknown[];
} {
  const parsed = parseJsonBody(body) as any;
  if (!parsed || typeof parsed !== "object")
    return { count: null, columns: [], rows: [] };
  const rows = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.data)
      ? parsed.data
      : Array.isArray(parsed.rows)
        ? parsed.rows
        : Array.isArray(parsed.orders)
          ? parsed.orders
          : Array.isArray(parsed.items)
            ? parsed.items
            : Array.isArray(parsed.results)
              ? parsed.results
              : [];
  const columns = Array.isArray(parsed.columns)
    ? parsed.columns.filter(
        (value: unknown): value is string => typeof value === "string"
      )
    : rows[0] && typeof rows[0] === "object"
      ? Object.keys(rows[0])
      : [];
  const count = typeof parsed.count === "number" ? parsed.count : rows.length;
  return { count, columns, rows };
}

const RECORD_ID_FIELDS = ["id", "order_id", "booking_id", "record_id"];
const OWNER_FIELDS = [
  "user_id",
  "userId",
  "owner_id",
  "ownerId",
  "account_id",
  "accountId",
  "user_uuid",
  "userUuid",
];

function twoAccountShape(body: string): {
  columns: string[];
  rows: Record<string, unknown>[];
} {
  const shape = bodyColumnsAndCount(body);
  if (shape.rows.length)
    return {
      columns: shape.columns,
      rows: shape.rows.filter(
        (row): row is Record<string, unknown> =>
          Boolean(row) && typeof row === "object" && !Array.isArray(row)
      ),
    };
  const parsed = parseJsonBody(body);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return { columns: shape.columns, rows: [] };
  const record = parsed as Record<string, unknown>;
  if (!RECORD_ID_FIELDS.some(field => Object.hasOwn(record, field)))
    return { columns: shape.columns, rows: [] };
  return { columns: Object.keys(record), rows: [record] };
}

function scalarIdentity(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function ownedRecordIds(
  body: string,
  authenticatedIdentity: string
): { ids: Set<string>; ownerFields: string[] } {
  const shape = twoAccountShape(body);
  const rowFields = shape.rows.flatMap(row => Object.keys(row));
  const ownerFields = OWNER_FIELDS.filter(field =>
    new Set([...shape.columns, ...rowFields]).has(field)
  );
  if (!ownerFields.length) return { ids: new Set(), ownerFields };
  const ids = new Set<string>();
  for (const row of shape.rows) {
    const presentOwnerFields = ownerFields.filter(field =>
      Object.hasOwn(row, field)
    );
    if (
      !presentOwnerFields.length ||
      presentOwnerFields.some(
        field => scalarIdentity(row[field]) !== authenticatedIdentity
      )
    )
      continue;
    const recordId = RECORD_ID_FIELDS.map(field =>
      scalarIdentity(row[field])
    ).find(Boolean);
    if (recordId) ids.add(recordId);
  }
  return { ids, ownerFields };
}

async function lineEvidence(
  text: string,
  needle: string,
  sourceMap: BundleSourceMap | undefined,
  origin: string,
  scopePath: string
): Promise<Record<string, unknown>> {
  const index = Math.max(0, text.toLowerCase().indexOf(needle.toLowerCase()));
  const line = text.slice(0, index).split("\n").length;
  const column = index - text.lastIndexOf("\n", index) - 1;
  const evidence: Record<string, unknown> = {
    line,
    column,
    maskedContext: redactResponseEvidence(
      text.slice(Math.max(0, index - 80), index + needle.length + 80),
      180
    ),
  };
  if (sourceMap) {
    const resolution = sourceMap.url
      ? await resolveSourceMapPosition({
          map: sourceMap.map,
          mapUrl: sourceMap.url,
          origin,
          scopePath,
          generatedLine: line,
          generatedColumn: column,
        })
      : {
          generatedLine: line,
          generatedColumn: column,
          unresolvedReason:
            sourceMap.unresolvedReason ??
            ("missing" as SourceMapUnresolvedReason),
        };
    if (resolution.sourceMapUrl)
      evidence.sourceMapUrl = resolution.sourceMapUrl;
    if (resolution.original) {
      evidence.originalSource = resolution.original.source;
      evidence.originalLine = resolution.original.line;
      evidence.originalColumn = resolution.original.column;
      if (resolution.original.name)
        evidence.originalName = resolution.original.name;
    } else {
      evidence.sourceMap =
        "source map present or expected; original position unresolved";
      evidence.sourceMapUnresolved = true;
      evidence.sourceMapUnresolvedReason =
        resolution.unresolvedReason ?? sourceMap.unresolvedReason ?? "unmapped";
    }
  }
  return evidence;
}

function decodedJwtRole(value: string): string | null {
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(
        parts[1].replace(/-/g, "+").replace(/_/g, "/"),
        "base64url"
      ).toString("utf8")
    );
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

function robotsDisallows(body: string, pathname: string): boolean {
  let applies = false;
  let sawUserAgent = false;
  const disallows: string[] = [];
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      applies = value === "*";
      sawUserAgent = true;
    } else if (key === "disallow" && applies && value) disallows.push(value);
  }
  return sawUserAgent && disallows.some(prefix => pathname.startsWith(prefix));
}

async function crawlWithPlaywright(
  origin: string,
  scopePath: string,
  allowBuiltInDemo: boolean,
  budget: ScanBudget,
  onRequest: (request: ScanRequest) => Promise<void>,
  isCancelled: () => Promise<boolean>
): Promise<string[]> {
  if (!allowBuiltInDemo) return [];
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  let context: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  try {
    context = await browser.newContext({
      acceptDownloads: false,
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    const discovered = new Set<string>();
    let crawlError: unknown;
    const rememberError = (error: unknown): void => {
      if (crawlError === undefined) crawlError = error;
    };
    await page.route("**/*", async route => {
      const request = route.request();
      const method = request.method().toUpperCase();
      const url = request.url();
      let transportLogged = false;
      const logBlocked = async (purpose: string): Promise<void> => {
        if (transportLogged) return;
        transportLogged = true;
        await onRequest({
          method,
          url: redactRequestUrl(url),
          purpose,
          statusCode: null,
          bytes: 0,
          durationMs: 0,
        });
      };
      try {
        if (await isCancelled()) {
          await logBlocked("browser crawl request cancelled");
          await route.abort();
          rememberError(new Error("SCAN_CANCELLED"));
          return;
        }
        if (!inExactScope(url, origin, scopePath)) {
          await logBlocked("browser crawl request blocked: out of scope");
          await route.abort();
          return;
        }
        if (!ALLOWED_METHODS.has(method)) {
          await logBlocked("browser crawl request blocked: method not allowed");
          await route.abort();
          return;
        }
        discovered.add(url);
        const browserHeaders = request.headers();
        const forwardedHeaders: Record<string, string> = {};
        for (const name of ["accept", "accept-language", "referer"])
          if (browserHeaders[name])
            forwardedHeaders[name] = browserHeaders[name];
        const logTransport = async (entry: ScanRequest): Promise<void> => {
          transportLogged = true;
          await onRequest(entry);
        };
        const response =
          method === "GET"
            ? await safeGet(
                url,
                origin,
                scopePath,
                `browser crawl ${request.resourceType()}`,
                logTransport,
                allowBuiltInDemo,
                { budget, headers: forwardedHeaders }
              )
            : await safeRequest(
                method,
                url,
                origin,
                scopePath,
                `browser crawl ${request.resourceType()}`,
                logTransport,
                allowBuiltInDemo,
                { budget, headers: forwardedHeaders }
              );
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers.entries()),
          body: response.body,
        });
      } catch (error) {
        rememberError(error);
        if (!transportLogged) {
          try {
            await logBlocked("browser crawl request failed before transport");
          } catch (logError) {
            rememberError(logError);
          }
        }
        try {
          await route.abort();
        } catch {
          /* the browser may already have closed the route */
        }
      }
    });
    page.on("dialog", dialog => void dialog.dismiss());
    const target = `${origin.replace(/\/$/, "")}${scopePath.startsWith("/") ? scopePath : `/${scopePath}`}`;
    try {
      await page.goto(target, {
        waitUntil: "domcontentloaded",
        timeout: SCAN_LIMITS.requestTimeoutMs,
      });
    } catch (error) {
      if (crawlError !== undefined) throw crawlError;
      throw error;
    }
    if (crawlError !== undefined) throw crawlError;
    for (const value of await page
      .locator("a[href],script[src],link[href]")
      .evaluateAll(nodes =>
        nodes
          .map(
            node =>
              (node as HTMLAnchorElement).href ||
              (node as HTMLScriptElement).src
          )
          .filter(Boolean)
      )) {
      if (inExactScope(value, origin, scopePath)) discovered.add(value);
    }
    if (crawlError !== undefined) throw crawlError;
    return [...discovered];
  } finally {
    try {
      if (context) await context.close();
    } finally {
      await browser.close();
    }
  }
}

export async function scanDemoApp(
  origin: string,
  scopePath: string,
  demoKey: string,
  onPhase: (phase: string) => Promise<void>,
  onRequest: (request: ScanRequest) => Promise<void>,
  isCancelled: () => Promise<boolean>,
  options: ScanOptions = {}
): Promise<ScanResult> {
  const allowBuiltInDemo = demoKey === "chai-corner" || demoKey === "tutorly";
  const budget = options.budget ?? new ScanBudget();
  const requests: ScanRequest[] = [];
  const responses: ResponseRecord[] = [];
  const findings: ScanFinding[] = [];
  const checkedRules: string[] = [];
  const checkStates: Record<string, TwoAccountCheckState> = {};
  const confirmedAbsentFingerprints: string[] = [];
  const responseCache = new Map<string, ResponseRecord>();
  const base = new URL(origin);
  const scope = scopePath.startsWith("/") ? scopePath : `/${scopePath}`;
  const ruleId = options.ruleId;
  let pages = 0;

  const recordRequest = async (entry: ScanRequest): Promise<void> => {
    requests.push(entry);
    await onRequest(entry);
  };
  const request = async (
    pathOrUrl: string,
    purpose: string,
    headers?: Record<string, string>
  ): Promise<ResponseRecord> => {
    if (await isCancelled()) throw new Error("SCAN_CANCELLED");
    const url = new URL(pathOrUrl, base).toString();
    const cacheKey = requestCacheKey(url, headers);
    const cached = responseCache.get(cacheKey);
    if (cached) return cached;
    const response = await safeGet(
      url,
      origin,
      scope,
      purpose,
      recordRequest,
      allowBuiltInDemo,
      { budget, headers }
    );
    const record = {
      url,
      status: response.status,
      headers: response.headers,
      body: response.body,
      purpose,
    };
    responseCache.set(cacheKey, record);
    responses.push(record);
    return record;
  };

  await onPhase("verify");
  if (await isCancelled()) throw new Error("SCAN_CANCELLED");
  if (!options.ownershipAlreadyVerified)
    await request(
      `${scope.replace(/\/$/, "")}/.well-known/kote-verify.txt`,
      "verify ownership"
    );

  const robotsOptOut =
    !Array.isArray(options.consents) && options.consents?.robots === false;
  if (!robotsOptOut) {
    const robots = await request(
      `${scope.replace(/\/$/, "")}/robots.txt`,
      "respect robots.txt"
    );
    if (
      robots.status >= 200 &&
      robots.status < 300 &&
      robotsDisallows(robots.body, scope)
    )
      throw new Error("ROBOTS_DISALLOWED");
  }

  await onPhase("discover");
  const home = await request(scope, "discover home page");
  pages += home.status >= 200 && home.status < 400 ? 1 : 0;
  const browserUrls = await crawlWithPlaywright(
    origin,
    scope,
    allowBuiltInDemo,
    budget,
    recordRequest,
    isCancelled
  );
  const discovered = [
    ...new Set([...extractUrls(home.body, base, scope), ...browserUrls]),
  ];
  const scriptUrls = discovered.filter(url => /\.m?js(?:\?|$)/i.test(url));
  for (const url of discovered
    .filter(value => !scriptUrls.includes(value))
    .slice(0, SCAN_LIMITS.maxPages - pages)) {
    if (await isCancelled()) throw new Error("SCAN_CANCELLED");
    if (/^https?:\/\//i.test(url)) await request(url, "discover linked page");
  }

  await onPhase("bundles");
  const bundles: Array<{ url: string; body: string; map?: BundleSourceMap }> =
    [];
  for (const scriptUrl of scriptUrls.slice(0, SCAN_LIMITS.maxPages)) {
    const script = await request(
      scriptUrl,
      "download discovered JavaScript bundle"
    );
    const sourceMapReferenceResult = sourceMapReference(
      scriptUrl,
      script.body,
      origin,
      scope
    );
    let sourceMap: BundleSourceMap = {
      unresolvedReason: sourceMapReferenceResult.reason ?? "missing",
    };
    if (sourceMapReferenceResult.url) {
      try {
        const mapResponse = await request(
          sourceMapReferenceResult.url,
          "download public source map"
        );
        if (mapResponse.status >= 200 && mapResponse.status < 300) {
          const map = parseSourceMapBody(mapResponse.body);
          sourceMap = {
            map,
            url: sourceMapReferenceResult.url,
            unresolvedReason: map ? undefined : "malformed",
          };
        } else {
          sourceMap = {
            url: sourceMapReferenceResult.url,
            unresolvedReason: "missing",
          };
        }
        // The map may contain sourcesContent. It is not retained after metadata parsing.
        mapResponse.body = "";
      } catch {
        /* source maps are optional */
      }
    }
    bundles.push({ url: scriptUrl, body: script.body, map: sourceMap });
  }

  await onPhase("secrets");
  for (const bundle of bundles) {
    try {
      parse(bundle.body, { ecmaVersion: "latest", sourceType: "script" });
    } catch {
      /* text detection still applies to minified bundles */
    }
    if (markChecked(checkedRules, ruleId, "KT-SEC-001")) {
      const jwtMatches =
        bundle.body.match(
          /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g
        ) ?? [];
      const serviceJwt = jwtMatches.find(
        value => decodedJwtRole(value) === "service_role"
      );
      const secretMatch = bundle.body.match(
        /\bsb_secret_[A-Za-z0-9_-]+\b|\b(service_role)\b/i
      );
      if (serviceJwt)
        addIfTargeted(
          findings,
          makeFinding(
            "KT-SEC-001",
            "Critical",
            new URL(bundle.url).pathname,
            "A legacy JWT with a service_role claim is downloadable in browser code. Rotate it at the provider first, then move access to a server-side function and redeploy.",
            {
              ...(await lineEvidence(
                bundle.body,
                serviceJwt,
                bundle.map,
                origin,
                scope
              )),
              redacted: redactResponseEvidence(serviceJwt),
              hash: createHash("sha256").update(serviceJwt).digest("hex"),
            }
          ),
          ruleId
        );
      else if (secretMatch)
        addIfTargeted(
          findings,
          makeFinding(
            "KT-SEC-001",
            "Critical",
            new URL(bundle.url).pathname,
            "A full-access service key marker is downloadable in browser code. Rotate it at the provider first, then move access to a server-side function and redeploy.",
            {
              ...(await lineEvidence(
                bundle.body,
                secretMatch[0],
                bundle.map,
                origin,
                scope
              )),
              redacted: redactResponseEvidence(secretMatch[0]),
              hash: createHash("sha256").update(secretMatch[0]).digest("hex"),
            }
          ),
          ruleId
        );
    }
    if (markChecked(checkedRules, ruleId, "KT-SEC-002")) {
      const aiMatch = bundle.body.match(/\bsk-[A-Za-z0-9_-]{8,}\b/);
      if (aiMatch)
        addIfTargeted(
          findings,
          makeFinding(
            "KT-SEC-002",
            "High",
            new URL(bundle.url).pathname,
            "An AI provider key is downloadable in browser code. Rotate the key at the provider first, move calls to a server-side function, and redeploy.",
            {
              ...(await lineEvidence(
                bundle.body,
                aiMatch[0],
                bundle.map,
                origin,
                scope
              )),
              redacted: redactResponseEvidence(aiMatch[0]),
              hash: createHash("sha256").update(aiMatch[0]).digest("hex"),
            }
          ),
          ruleId
        );
    }
  }

  await onPhase("headers");
  const headerResponse = home;
  if (
    markChecked(checkedRules, ruleId, "KT-HD-001") &&
    !headerResponse.headers.get("content-security-policy")
  )
    addIfTargeted(
      findings,
      makeFinding(
        "KT-HD-001",
        "Medium",
        new URL(home.url).pathname,
        "The home response does not define a Content-Security-Policy header.",
        {
          header: "Content-Security-Policy",
          present: false,
          checkedFrom: home.url,
        }
      ),
      ruleId
    );
  if (
    markChecked(checkedRules, ruleId, "KT-HD-003") &&
    !headerResponse.headers.get("x-content-type-options")
  )
    addIfTargeted(
      findings,
      makeFinding(
        "KT-HD-003",
        "Low",
        new URL(home.url).pathname,
        "The response does not set X-Content-Type-Options to nosniff.",
        {
          header: "X-Content-Type-Options",
          present: false,
          checkedFrom: home.url,
        }
      ),
      ruleId
    );
  if (
    markChecked(checkedRules, ruleId, "KT-HD-004") &&
    !headerResponse.headers.get("referrer-policy")
  )
    addIfTargeted(
      findings,
      makeFinding(
        "KT-HD-004",
        "Low",
        new URL(home.url).pathname,
        "The response does not define a Referrer-Policy.",
        { header: "Referrer-Policy", present: false, checkedFrom: home.url }
      ),
      ruleId
    );
  if (
    markChecked(checkedRules, ruleId, "KT-HD-005") &&
    !headerResponse.headers.get("permissions-policy")
  )
    addIfTargeted(
      findings,
      makeFinding(
        "KT-HD-005",
        "Low",
        new URL(home.url).pathname,
        "The response does not define a Permissions-Policy.",
        { header: "Permissions-Policy", present: false, checkedFrom: home.url }
      ),
      ruleId
    );
  if (
    markChecked(checkedRules, ruleId, "KT-HD-002") &&
    base.protocol === "http:" &&
    !allowBuiltInDemo
  )
    addIfTargeted(
      findings,
      makeFinding(
        "KT-HD-002",
        "Medium",
        "/",
        "The verified origin uses plain HTTP; transport is not encrypted.",
        { protocol: base.protocol }
      ),
      ruleId
    );

  await onPhase("exposure");
  if (markChecked(checkedRules, ruleId, "KT-EX-001"))
    for (const response of responses)
      if (
        response.url.endsWith(".map") &&
        response.status >= 200 &&
        response.status < 300
      )
        addIfTargeted(
          findings,
          makeFinding(
            "KT-EX-001",
            "Medium",
            new URL(response.url).pathname,
            "A public source map is reachable and may disclose original source paths and code.",
            { url: response.url, statusCode: response.status }
          ),
          ruleId
        );

  await onPhase("access");
  const endpoints = new Set<string>();
  for (const bundle of bundles)
    for (const url of extractUrls(bundle.body, base, scope))
      if (/\/api\//.test(url)) endpoints.add(url);
  for (const response of responses)
    for (const url of extractUrls(response.body, base, scope))
      if (/\/api\//.test(url)) endpoints.add(url);
  if (markChecked(checkedRules, ruleId, "KT-AC-001"))
    for (const endpoint of endpoints) {
      const response = await request(
        endpoint,
        "check discovered API endpoint without a session"
      );
      if (response.status < 200 || response.status >= 300) continue;
      const shape = bodyColumnsAndCount(response.body);
      const personal = shape.columns.filter(column =>
        PERSONAL_COLUMNS.test(column)
      );
      if (personal.length || /admin|export/i.test(new URL(endpoint).pathname)) {
        const isBulk =
          (shape.count ?? shape.rows.length) > 1 || /export/i.test(endpoint);
        addIfTargeted(
          findings,
          makeFinding(
            "KT-AC-001",
            isBulk ? "Critical" : "High",
            new URL(endpoint).pathname,
            "An API endpoint returned data without a session. This check does not prove all business flows are protected, but visitors can reach this response directly.",
            {
              endpoint: new URL(endpoint).pathname,
              statusCode: response.status,
              count: shape.count,
              columns: shape.columns,
              personalColumns: personal,
            }
          ),
          ruleId
        );
      }
    }

  if (shouldRun(options, "supabase")) {
    await onPhase("supabase");
    const sourceText = bundles.map(bundle => bundle.body).join("\n");
    const project =
      extractSupabaseProject(sourceText) ??
      (allowBuiltInDemo ? origin.replace(/\/$/, "") : null);
    const tableNames = [
      ...new Set(
        [
          ...sourceText.matchAll(
            /(?:from|table)\s*\(\s*["']([A-Za-z0-9_]+)["']/gi
          ),
        ]
          .map(match => match[1])
          .concat(
            [...sourceText.matchAll(/\/rest\/v1\/([A-Za-z0-9_]+)/gi)].map(
              match => match[1]
            )
          )
      ),
    ];
    const publicKeyMatch = sourceText.match(
      /sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+/i
    );
    if (
      project &&
      publicKeyMatch &&
      (!ruleId || ruleId.startsWith("KT-SB-")) &&
      markChecked(checkedRules, ruleId, "KT-SB-001")
    ) {
      for (const table of tableNames.slice(0, 50)) {
        const tableUrl =
          project === origin.replace(/\/$/, "")
            ? `${origin.replace(/\/$/, "")}${scope.replace(/\/$/, "")}/api/${table}?select=*`
            : `${project}/rest/v1/${table}?select=*`;
        try {
          if (await isCancelled()) throw new Error("SCAN_CANCELLED");
          const countResponse = await safeGet(
            tableUrl,
            project,
            "/",
            `Supabase count check for ${table}`,
            recordRequest,
            allowBuiltInDemo && project === origin.replace(/\/$/, ""),
            {
              budget,
              headers: {
                apikey: publicKeyMatch[0],
                Prefer: "count=exact",
                Range: "0-0",
              },
            }
          );
          const shape = bodyColumnsAndCount(countResponse.body);
          if ((shape.count ?? 0) > 0)
            addIfTargeted(
              findings,
              makeFinding(
                "KT-SB-001",
                shape.columns.some(column => PERSONAL_COLUMNS.test(column))
                  ? "Critical"
                  : "High",
                new URL(tableUrl).pathname,
                "A read-only request using the app's public key returned rows from an exposed table. Values were discarded after extracting the count and column names.",
                {
                  table,
                  count: shape.count,
                  columns: shape.columns,
                  request: "Prefer: count=exact; Range: 0-0",
                }
              ),
              ruleId
            );
        } catch {
          /* project safety or availability failures are recorded in the request log, not guessed as findings */
        }
      }
    }
    evaluatePolicyExport(options.policyExport, findings, ruleId, checkedRules);
  } else if (options.policyExport !== undefined) {
    // A pasted export is only evaluated when the explicit Supabase consent/profile is active.
    await onPhase("supabase");
    evaluatePolicyExport(options.policyExport, findings, ruleId, checkedRules);
  }

  if (shouldRun(options, "two-account")) {
    await onPhase("two-account");
    if (!ruleId || ruleId === "KT-AC-002")
      await runTwoAccountCheck(
        origin,
        scope,
        options.testAccounts,
        endpoints,
        request,
        findings,
        ruleId,
        budget,
        allowBuiltInDemo,
        recordRequest,
        checkedRules,
        isCancelled,
        checkStates,
        confirmedAbsentFingerprints
      );
  }

  await onPhase("dependencies");
  if (markChecked(checkedRules, ruleId, "KT-DEP-001"))
    for (const bundle of bundles) {
      const dependency = bundle.body.match(/jquery(?:@|['":\s]+)(3\.4\.1)/i);
      if (dependency)
        addIfTargeted(
          findings,
          makeFinding(
            "KT-DEP-001",
            "Medium",
            new URL(bundle.url).pathname,
            "The bundled jQuery 3.4.1 version matches CVE-2020-11022. Upgrade the dependency and rebuild; this is a published advisory, not a generic version guess.",
            {
              package: "jquery",
              version: dependency[1],
              advisory: "CVE-2020-11022",
              reference: "https://nvd.nist.gov/vuln/detail/CVE-2020-11022",
            }
          ),
          ruleId
        );
    }

  await onPhase("report");
  return {
    findings,
    requests,
    pages,
    bytes: budget.bytes,
    phase: "complete",
    limits: SCAN_LIMITS,
    checkedRules,
    checkStates,
    confirmedAbsentFingerprints,
  };
}

function evaluatePolicyExport(
  input: unknown,
  findings: ScanFinding[],
  ruleId: string | undefined,
  checkedRules: string[]
): void {
  let policy: any = input;
  if (typeof policy === "string") {
    try {
      policy = JSON.parse(policy);
    } catch {
      return;
    }
  }
  if (!policy || typeof policy !== "object") return;
  const tables = Array.isArray(policy.tables) ? policy.tables : [];
  if (tables.length) markChecked(checkedRules, ruleId, "KT-SB-002");
  for (const table of tables) {
    const name =
      typeof table.name === "string"
        ? table.name
        : typeof table.table === "string"
          ? table.table
          : "unknown";
    if (table.rls_enabled === false || table.rls === false)
      addIfTargeted(
        findings,
        makeFinding(
          "KT-SB-002",
          "High",
          `policy:${name}`,
          `Row level security is disabled on exposed table ${name}.`,
          { table: name, rlsEnabled: false, source: "owner policy export" }
        ),
        ruleId
      );
  }
  const policies = Array.isArray(policy.policies) ? policy.policies : [];
  if (policies.length) {
    markChecked(checkedRules, ruleId, "KT-SB-003");
    markChecked(checkedRules, ruleId, "KT-SB-004");
  }
  for (const item of policies) {
    const name = typeof item.table === "string" ? item.table : "unknown";
    const expression = `${item.using ?? ""} ${item.with_check ?? item.withCheck ?? ""}`;
    const roles = Array.isArray(item.roles)
      ? item.roles
      : typeof item.role === "string"
        ? [item.role]
        : [];
    if (/user_metadata/i.test(expression))
      addIfTargeted(
        findings,
        makeFinding(
          "KT-SB-003",
          "High",
          `policy:${name}`,
          "The policy trusts user-editable user_metadata for authorization; use server-controlled app_metadata or an ownership check instead.",
          {
            table: name,
            command: item.command ?? null,
            roles,
            expression: redactResponseEvidence(expression),
          }
        ),
        ruleId
      );
    if (
      roles.some((role: unknown) => String(role).toLowerCase() === "anon") &&
      /^(insert|update|delete|all)$/i.test(String(item.command ?? ""))
    )
      addIfTargeted(
        findings,
        makeFinding(
          "KT-SB-004",
          "High",
          `policy:${name}`,
          "A write policy grants an anonymous role access according to the owner-supplied policy export. Kote did not attempt a write.",
          { table: name, command: item.command, roles }
        ),
        ruleId
      );
  }
  if (Array.isArray(policy.views)) {
    if (policy.views.length) markChecked(checkedRules, ruleId, "KT-SB-005");
    for (const view of policy.views)
      if (view.security_invoker === false || view.securityInvoker === false)
        addIfTargeted(
          findings,
          makeFinding(
            "KT-SB-005",
            "High",
            `policy:${view.name ?? "view"}`,
            "An exposed view is not security-invoker according to the owner-supplied policy export.",
            { view: view.name ?? "unknown", securityInvoker: false }
          ),
          ruleId
        );
  }
  if (Array.isArray(policy.grants)) {
    markChecked(checkedRules, ruleId, "KT-SB-006");
    if (
      policy.grants.some(
        (grant: any) =>
          String(grant.table ?? "").toLowerCase() === "auth.users" &&
          String(grant.role ?? "").toLowerCase() === "anon"
      )
    )
      addIfTargeted(
        findings,
        makeFinding(
          "KT-SB-006",
          "Critical",
          "policy:auth.users",
          "The owner-supplied policy export grants anonymous access to auth.users.",
          { table: "auth.users", role: "anon" }
        ),
        ruleId
      );
  }
}

async function runTwoAccountCheck(
  origin: string,
  scope: string,
  accounts: ScanOptions["testAccounts"],
  endpoints: Set<string>,
  request: (
    pathOrUrl: string,
    purpose: string,
    headers?: Record<string, string>
  ) => Promise<ResponseRecord>,
  findings: ScanFinding[],
  ruleId?: string,
  budget?: ScanBudget,
  allowBuiltInDemo = false,
  onRequest?: (request: ScanRequest) => Promise<void>,
  checkedRules: string[] = [],
  isCancelled: () => Promise<boolean> = async () => false,
  checkStates: Record<string, TwoAccountCheckState> = {},
  confirmedAbsentFingerprints: string[] = []
): Promise<void> {
  const setState = (
    status: TwoAccountCheckState["status"],
    reason: string
  ): void => {
    checkStates["KT-AC-002"] = { status, reason };
  };
  const pair = Array.isArray(accounts)
    ? accounts
    : accounts
      ? [accounts.accountA, accounts.accountB]
      : [];
  if (pair.length < 2 || !pair[0] || !pair[1]) {
    setState("not-checked", "two test accounts were not supplied");
    return;
  }
  const accountA = pair[0];
  const accountB = pair[1];
  const signInPath = [...endpoints].find(value =>
    /\/api\/.*(?:sign[-_/]?in|login)(?:[/?]|$)/i.test(
      new URL(value, origin).pathname
    )
  );
  if (!signInPath) {
    setState("not-checked", "no in-scope sign-in endpoint was discovered");
    return;
  }
  const logSignIn = async (entry: ScanRequest): Promise<void> => {
    if (onRequest) await onRequest(entry);
  };
  if (await isCancelled()) throw new Error("SCAN_CANCELLED");
  let b: Awaited<ReturnType<typeof safeSignIn>>;
  let a: Awaited<ReturnType<typeof safeSignIn>>;
  try {
    b = await safeSignIn(
      new URL(signInPath, origin).toString(),
      origin,
      scope,
      accountB,
      logSignIn,
      { budget, allowBuiltInDemo }
    );
    if (await isCancelled()) throw new Error("SCAN_CANCELLED");
    a = await safeSignIn(
      new URL(signInPath, origin).toString(),
      origin,
      scope,
      accountA,
      logSignIn,
      { budget, allowBuiltInDemo }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "SCAN_CANCELLED")
      throw error;
    setState("not-checked", "one or both test-account sign-ins failed");
    return;
  }
  if (!b.identity || !a.identity) {
    setState("not-checked", "authenticated sign-in identity was missing");
    return;
  }
  if (a.identity === b.identity) {
    setState("not-checked", "the two sign-ins resolved to the same identity");
    return;
  }
  const recordEndpoints = [...endpoints].filter(value =>
    /order|booking|record|profile|me/i.test(value)
  );
  if (!recordEndpoints.length) {
    setState("not-checked", "no in-scope record endpoint was discovered");
    return;
  }
  let checked = false;
  let unresolvedReason = "no B-owned record had a known owner field";
  for (const endpoint of recordEndpoints.slice(0, 20)) {
    if (await isCancelled()) throw new Error("SCAN_CANCELLED");
    let bResponse: ResponseRecord;
    try {
      bResponse = await request(
        endpoint,
        "record B-owned GET for two-account check",
        { authorization: `Bearer ${b.token}` }
      );
    } catch {
      unresolvedReason = "B record GET was unavailable";
      continue;
    }
    if (bResponse.status < 200 || bResponse.status >= 300) continue;
    const bOwned = ownedRecordIds(bResponse.body, b.identity);
    if (!bOwned.ids.size) {
      unresolvedReason = bOwned.ownerFields.length
        ? "B response contained no record owned by authenticated B"
        : "B response had no known owner field metadata";
      continue;
    }
    if (await isCancelled()) throw new Error("SCAN_CANCELLED");
    let aResponse: ResponseRecord;
    try {
      aResponse = await request(
        endpoint,
        "replay B-owned GET with account A session",
        { authorization: `Bearer ${a.token}` }
      );
    } catch {
      unresolvedReason =
        "A replay was unavailable and did not confirm access control";
      continue;
    }
    if ([401, 403, 404].includes(aResponse.status)) {
      checked = true;
      const absent = fingerprint("KT-AC-002", new URL(endpoint).pathname);
      if (!confirmedAbsentFingerprints.includes(absent))
        confirmedAbsentFingerprints.push(absent);
      continue;
    }
    if (aResponse.status < 200 || aResponse.status >= 300) {
      unresolvedReason = "A replay did not return a confirmable denial";
      continue;
    }
    const aShape = twoAccountShape(aResponse.body);
    const leakedIds = new Set(
      aShape.rows
        .map(row =>
          RECORD_ID_FIELDS.map(field => scalarIdentity(row[field])).find(
            Boolean
          )
        )
        .filter((id): id is string => typeof id === "string")
        .filter(id => bOwned.ids.has(id))
    );
    if (leakedIds.size) {
      checked = true;
      addIfTargeted(
        findings,
        makeFinding(
          "KT-AC-002",
          "Critical",
          new URL(endpoint).pathname,
          "Account A received a record observed while signed in as account B. This is a read-only proof of cross-account access; Kote did not create or change data.",
          {
            endpoint: new URL(endpoint).pathname,
            ownerFields: bOwned.ownerFields,
            matchedRecordCount: leakedIds.size,
            matchedRecordHashes: [...leakedIds].map(id =>
              createHash("sha256").update(id).digest("hex")
            ),
          }
        ),
        ruleId
      );
    } else {
      unresolvedReason =
        "A successful replay did not prove denial or ownership isolation";
    }
  }
  if (checked) {
    markChecked(checkedRules, ruleId, "KT-AC-002");
    setState("checked", "B-owned record replay was denied or leaked");
  } else setState("unresolved", unresolvedReason);
}

export { redactResponseEvidence };
