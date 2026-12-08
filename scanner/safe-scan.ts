/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { URL } from "node:url";

export const ALLOWED_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
export const SCAN_LIMITS = Object.freeze({
  maxPages: 200,
  maxRequests: 600,
  maxDurationMs: 15 * 60 * 1000,
  maxBytes: 50 * 1024 * 1024,
  maxResponseBytes: 1024 * 1024,
  maxConcurrent: 2,
  minIntervalMs: 500,
  requestTimeoutMs: 15_000,
});

const LOOPBACK_V4 = new Set(["0.0.0.0", "127.0.0.0"]);

function privateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)
  )
    return true;
  const [a, b, c] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function privateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:")
  )
    return true;
  // IPv4-mapped and IPv4-compatible IPv6 are explicitly treated as their IPv4 address.
  const mapped = normalized.match(/^(?:::ffff:|::)(\d+\.\d+\.\d+\.\d+)$/);
  return Boolean(mapped && privateIpv4(mapped[1]));
}

export function isPrivateAddress(ip: string): boolean {
  return net.isIP(ip) === 4
    ? privateIpv4(ip)
    : net.isIP(ip) === 6
      ? privateIpv6(ip)
      : true;
}

function isBuiltInLoopback(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    lower === "localhost" ||
    lower === "::1" ||
    LOOPBACK_V4.has(lower) ||
    lower === "127.0.0.1"
  );
}

function rejectAmbiguousPath(pathname: string): void {
  // Encoded separators/dot segments and doubled encodings are common scope-bypass forms.
  if (/%(?:25|2f|2F|5c|5C|2e|2E)/.test(pathname) || pathname.includes("\\"))
    throw new Error("PATH_ENCODING_UNSAFE");
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new Error("PATH_ENCODING_INVALID");
  }
  if (
    decoded !== pathname ||
    decoded.includes("\\") ||
    decoded.split("/").some(part => part === "." || part === "..")
  )
    throw new Error("PATH_ENCODING_UNSAFE");
}

async function resolveSafeAddresses(
  hostname: string,
  allowBuiltInDemo: boolean
): Promise<Array<{ address: string; family: 4 | 6 }>> {
  const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length) throw new Error("ORIGIN_DNS_EMPTY");
  if (
    !allowBuiltInDemo &&
    addresses.some(({ address }) => isPrivateAddress(address))
  )
    throw new Error("ORIGIN_PRIVATE_ADDRESS");
  if (
    allowBuiltInDemo &&
    addresses.some(
      ({ address }) => !isBuiltInLoopback(hostname) && isPrivateAddress(address)
    )
  )
    throw new Error("ORIGIN_PRIVATE_ADDRESS");
  return addresses.map(({ address, family }) => ({
    address,
    family: family as 4 | 6,
  }));
}

export async function assertSafeOrigin(
  origin: string,
  allowBuiltInDemo = false
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error("ORIGIN_INVALID");
  }
  if (!(parsed.protocol === "http:" || parsed.protocol === "https:"))
    throw new Error("ORIGIN_PROTOCOL_UNSUPPORTED");
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.pathname !== "/"
  )
    throw new Error("ORIGIN_MUST_BE_CLEAN");
  rejectAmbiguousPath(parsed.pathname);
  await resolveSafeAddresses(
    parsed.hostname,
    allowBuiltInDemo && isBuiltInLoopback(parsed.hostname)
  );
  return parsed;
}

export async function assertSafeOriginForScan(
  origin: string,
  allowBuiltInDemo = false
): Promise<URL> {
  return assertSafeOrigin(origin, allowBuiltInDemo);
}

export function inExactScope(
  target: string,
  origin: string,
  scopePath = "/"
): boolean {
  try {
    const left = new URL(target);
    const right = new URL(origin);
    rejectAmbiguousPath(left.pathname);
    rejectAmbiguousPath(right.pathname);
    const scope = scopePath.startsWith("/") ? scopePath : `/${scopePath}`;
    rejectAmbiguousPath(scope);
    const normalizedScope = scope.length > 1 ? scope.replace(/\/+$/, "") : "/";
    const targetPath =
      left.pathname.length > 1 ? left.pathname.replace(/\/+$/, "") : "/";
    const pathMatches =
      normalizedScope === "/"
        ? true
        : targetPath === normalizedScope ||
          targetPath.startsWith(`${normalizedScope}/`);
    return (
      left.protocol === right.protocol &&
      left.host.toLowerCase() === right.host.toLowerCase() &&
      pathMatches
    );
  } catch {
    return false;
  }
}

export function redactSecret(value: string): string {
  if (value.length <= 8) return "[REDACTED]";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

const SENSITIVE_QUERY_KEY =
  /(?:token|secret|password|passwd|authorization|auth|api[_-]?key|apikey|access[_-]?key|credential|session|signature|sig)/i;
const SENSITIVE_QUERY_VALUE =
  /(?:^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$|^sk-[A-Za-z0-9_-]{8,}$|^sb_secret_[A-Za-z0-9_-]{6,}$|^gh[pousr]_[A-Za-z0-9_]{8,}$)/;

/** Return a log-safe URL while preserving the route, query keys, and non-sensitive values. */
export function redactRequestUrl(value: string): string {
  try {
    const parsed = new URL(value);
    parsed.username = "";
    parsed.password = "";
    for (const [key, queryValue] of parsed.searchParams) {
      if (
        SENSITIVE_QUERY_KEY.test(key) ||
        SENSITIVE_QUERY_VALUE.test(queryValue)
      )
        parsed.searchParams.set(key, "[REDACTED]");
    }
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return "[REDACTED_URL]";
  }
}

export function redactResponseEvidence(body: string, max = 180): string {
  let redacted = body
    .replace(
      /\b(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g,
      value => redactSecret(value)
    )
    .replace(
      /\b(sk-[A-Za-z0-9_-]{8,}|sb_secret_[A-Za-z0-9_-]{6,}|gh[pousr]_[A-Za-z0-9_]{8,})\b/g,
      value => redactSecret(value)
    )
    .replace(
      /(["']?[A-Za-z0-9_.-]*(?:key|token|secret|password|authorization)[A-Za-z0-9_.-]*["']?\s*[:=]\s*["']?)([^"'\s,;}]*)/gi,
      "$1[REDACTED]"
    );
  return redacted.slice(0, max);
}

export type RequestLogEntry = {
  method: string;
  url: string;
  purpose: string;
  statusCode: number | null;
  bytes: number;
  durationMs: number;
};

export class ScanBudget {
  readonly startedAt = Date.now();
  private active = 0;
  private requestCount = 0;
  private totalBytes = 0;
  private lastStart = 0;
  private failures = 0;
  private lock: Promise<void> = Promise.resolve();

  get requests(): number {
    return this.requestCount;
  }
  get bytes(): number {
    return this.totalBytes;
  }

  private async wait(ms: number): Promise<void> {
    if (ms > 0) await new Promise<void>(resolve => setTimeout(resolve, ms));
  }

  async enter(): Promise<void> {
    let release!: () => void;
    const previous = this.lock;
    this.lock = new Promise<void>(resolve => {
      release = resolve;
    });
    await previous;
    try {
      while (
        this.active >= SCAN_LIMITS.maxConcurrent ||
        Date.now() - this.lastStart < SCAN_LIMITS.minIntervalMs
      ) {
        this.assertWithinLimits();
        await this.wait(
          Math.max(
            10,
            this.active >= SCAN_LIMITS.maxConcurrent
              ? 20
              : SCAN_LIMITS.minIntervalMs - (Date.now() - this.lastStart)
          )
        );
      }
      this.assertWithinLimits();
      this.active += 1;
      this.requestCount += 1;
      this.lastStart = Date.now();
    } finally {
      release();
    }
  }

  leave(): void {
    this.active = Math.max(0, this.active - 1);
  }

  recordBytes(bytes: number): void {
    this.totalBytes += bytes;
    this.assertWithinLimits();
  }

  noteStatus(status: number): void {
    if (status === 429 || status >= 500) this.failures += 1;
    else if (status < 400) this.failures = 0;
    if (this.failures >= 3) throw new Error("SCAN_BACKOFF_STOP");
  }

  private assertWithinLimits(): void {
    if (this.requestCount >= SCAN_LIMITS.maxRequests)
      throw new Error("SCAN_REQUEST_LIMIT");
    if (this.totalBytes >= SCAN_LIMITS.maxBytes)
      throw new Error("SCAN_BYTE_LIMIT");
    if (Date.now() - this.startedAt >= SCAN_LIMITS.maxDurationMs)
      throw new Error("SCAN_TIME_LIMIT");
  }
}

export interface SafeGetOptions {
  allowBuiltInDemo?: boolean;
  budget?: ScanBudget;
  headers?: Record<string, string>;
}

async function pinnedRequest(
  url: URL,
  addresses: Array<{ address: string; family: 4 | 6 }>,
  method: string,
  headers: Record<string, string>,
  body?: string
): Promise<{ status: number; headers: Headers; body: string; bytes: number }> {
  const address = addresses[0];
  const transport = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const request = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        // Returning the just-resolved address prevents a DNS rebinding between validation and connect.
        lookup: ((
          _: string,
          __: unknown,
          callback: (
            error: Error | null,
            address: string,
            family: number
          ) => void
        ) => callback(null, address.address, address.family)) as any,
        ...(url.protocol === "https:"
          ? { servername: url.hostname, rejectUnauthorized: true }
          : {}),
      },
      response => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        response.on("data", (chunk: Buffer) => {
          if (bytes >= SCAN_LIMITS.maxResponseBytes) return;
          const remaining = SCAN_LIMITS.maxResponseBytes - bytes;
          const part = Buffer.isBuffer(chunk)
            ? chunk.subarray(0, remaining)
            : Buffer.from(String(chunk)).subarray(0, remaining);
          chunks.push(part);
          bytes += part.length;
        });
        response.on("end", () => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          const responseHeaders = new Headers();
          for (const [key, value] of Object.entries(response.headers))
            if (value !== undefined)
              responseHeaders.set(
                key,
                Array.isArray(value) ? value.join(", ") : String(value)
              );
          resolve({
            status: response.statusCode ?? 0,
            headers: responseHeaders,
            body: Buffer.concat(chunks).toString("utf8"),
            bytes,
          });
        });
        response.on("error", error => {
          if (!settled) {
            settled = true;
            reject(error);
          }
        });
      }
    );
    timer = setTimeout(() => {
      request.destroy(new Error("SCAN_REQUEST_TIMEOUT"));
    }, SCAN_LIMITS.requestTimeoutMs);
    request.on("error", error => {
      if (!settled) {
        settled = true;
        if (timer) clearTimeout(timer);
        reject(error);
      }
    });
    request.end(body);
  });
}

export async function safeRequest(
  method: string,
  url: string,
  origin: string,
  scopePath: string,
  purpose: string,
  onRequest: (entry: RequestLogEntry) => Promise<void>,
  allowBuiltInDemo = false,
  options: SafeGetOptions = {}
): Promise<{ status: number; headers: Headers; body: string }> {
  const budget = options.budget ?? new ScanBudget();
  const normalizedMethod = method.toUpperCase();
  if (!ALLOWED_METHODS.has(normalizedMethod))
    throw new Error("REQUEST_METHOD_NOT_ALLOWED");
  if (!inExactScope(url, origin, scopePath))
    throw new Error("REQUEST_OUT_OF_SCOPE");
  const parsedOrigin = await assertSafeOriginForScan(
    origin,
    allowBuiltInDemo || options.allowBuiltInDemo === true
  );
  const requested = new URL(url);
  if (
    requested.hostname.toLowerCase() !== parsedOrigin.hostname.toLowerCase() ||
    requested.protocol !== parsedOrigin.protocol ||
    requested.port !== parsedOrigin.port
  )
    throw new Error("REQUEST_HOST_MISMATCH");
  rejectAmbiguousPath(requested.pathname);
  const addresses = await resolveSafeAddresses(
    requested.hostname,
    allowBuiltInDemo || options.allowBuiltInDemo === true
  );
  await budget.enter();
  const started = Date.now();
  let statusCode: number | null = null;
  let bytes = 0;
  let logged = false;
  const logOnce = async (): Promise<void> => {
    if (logged) return;
    logged = true;
    await onRequest({
      method: normalizedMethod,
      url: redactRequestUrl(requested.toString()),
      purpose,
      statusCode,
      bytes,
      durationMs: Date.now() - started,
    });
  };
  try {
    const response = await pinnedRequest(
      requested,
      addresses,
      normalizedMethod,
      {
        "user-agent": "KoteScanner/1.0 (+https://kote.app/scanner)",
        accept: "text/html,application/javascript,application/json,text/plain",
        ...(options.headers ?? {}),
      }
    );
    statusCode = response.status;
    bytes = response.bytes;
    budget.recordBytes(bytes);
    budget.noteStatus(response.status);
    if (response.status === 429)
      await new Promise<void>(resolve => setTimeout(resolve, 500));
    await logOnce();
    return {
      status: response.status,
      headers: response.headers,
      body: response.body,
    };
  } catch (error) {
    await logOnce();
    throw error;
  } finally {
    budget.leave();
  }
}

export async function safeGet(
  url: string,
  origin: string,
  scopePath: string,
  purpose: string,
  onRequest: (entry: RequestLogEntry) => Promise<void>,
  allowBuiltInDemo = false,
  options: SafeGetOptions = {}
): Promise<{ status: number; headers: Headers; body: string }> {
  return safeRequest(
    "GET",
    url,
    origin,
    scopePath,
    purpose,
    onRequest,
    allowBuiltInDemo,
    options
  );
}

export async function safeSignIn(
  url: string,
  origin: string,
  scopePath: string,
  account: { email: string; password: string },
  onRequest: (entry: RequestLogEntry) => Promise<void>,
  options: { allowBuiltInDemo?: boolean; budget?: ScanBudget } = {}
): Promise<{ token: string; body: string; identity: string | null }> {
  const requested = new URL(url);
  if (
    !inExactScope(url, origin, scopePath) ||
    !/\/(?:sign[-_]?in|login)$/i.test(requested.pathname)
  )
    throw new Error("SIGN_IN_OUT_OF_SCOPE");
  const allowBuiltInDemo = options.allowBuiltInDemo === true;
  const parsedOrigin = await assertSafeOriginForScan(origin, allowBuiltInDemo);
  if (
    requested.hostname.toLowerCase() !== parsedOrigin.hostname.toLowerCase() ||
    requested.protocol !== parsedOrigin.protocol ||
    requested.port !== parsedOrigin.port
  )
    throw new Error("SIGN_IN_HOST_MISMATCH");
  const addresses = await resolveSafeAddresses(
    requested.hostname,
    allowBuiltInDemo
  );
  const budget = options.budget ?? new ScanBudget();
  await budget.enter();
  const started = Date.now();
  let statusCode: number | null = null;
  let bytes = 0;
  const payload = JSON.stringify({
    email: account.email,
    password: account.password,
  });
  try {
    const response = await pinnedRequest(
      requested,
      addresses,
      "POST",
      {
        "user-agent": "KoteScanner/1.0 (+https://kote.app/scanner)",
        accept: "application/json",
        "content-type": "application/json",
        "content-length": String(Buffer.byteLength(payload)),
      },
      payload
    );
    statusCode = response.status;
    bytes = response.bytes;
    budget.recordBytes(bytes);
    budget.noteStatus(response.status);
    await onRequest({
      method: "POST",
      url: redactRequestUrl(requested.toString()),
      purpose: "owner-supplied test-account sign-in",
      statusCode,
      bytes,
      durationMs: Date.now() - started,
    });
    if (response.status < 200 || response.status >= 300)
      throw new Error("TEST_ACCOUNT_SIGN_IN_FAILED");
    const parsed = JSON.parse(response.body) as {
      token?: unknown;
      access_token?: unknown;
      session?: { access_token?: unknown };
      user?: { id?: unknown };
    };
    const token =
      typeof parsed.token === "string"
        ? parsed.token
        : typeof parsed.access_token === "string"
          ? parsed.access_token
          : typeof parsed.session?.access_token === "string"
            ? parsed.session.access_token
            : "";
    if (!token) throw new Error("TEST_ACCOUNT_TOKEN_MISSING");
    const identity =
      (typeof parsed.user?.id === "string" && parsed.user.id.trim()) ||
      (typeof parsed.user?.id === "number" && Number.isFinite(parsed.user.id)
        ? String(parsed.user.id)
        : null);
    return { token, body: response.body, identity };
  } catch (error) {
    if (statusCode === null)
      await onRequest({
        method: "POST",
        url: redactRequestUrl(requested.toString()),
        purpose: "owner-supplied test-account sign-in",
        statusCode,
        bytes,
        durationMs: Date.now() - started,
      });
    throw error;
  } finally {
    budget.leave();
  }
}
