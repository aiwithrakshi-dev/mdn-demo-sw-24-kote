/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { api } from "./brand";

export type Role =
  | "platformAdmin"
  | "platform_admin"
  | "owner"
  | "admin"
  | "member"
  | "clientViewer"
  | "client_viewer"
  | string;
export type SeverityName = "Critical" | "High" | "Medium" | "Low" | "Info";

export interface WorkspaceUser {
  id?: number | string;
  name?: string;
  email?: string;
  role?: Role;
  theme?: string;
}

export interface WorkspaceInfo {
  id?: number | string;
  name?: string;
  plan?: string;
  agency?: boolean;
  watermarkOn?: boolean;
}

export interface VerificationRecord {
  id?: number | string;
  appId?: number | string;
  method?: "dns" | "meta" | "file" | string;
  tokenHint?: string;
  status?: "pending" | "verified" | "failed" | string;
  lastCheckedAt?: string;
  expiresAt?: string;
}

export interface VerificationPayload {
  verification?: VerificationRecord;
  instructions?: string;
  verified?: boolean;
}

export interface AppRecord {
  id: number | string;
  workspaceId?: number | string;
  clientId?: number | string | null;
  name?: string;
  origin?: string;
  scopePath?: string;
  platform?: string;
  platformConfidence?: number;
  repoUrl?: string | null;
  tags?: string[];
  riskLevel?: string;
  lastScanId?: number | string | null;
  verified?: boolean;
  verification?: VerificationRecord | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface FindingRecord {
  id: number | string;
  title?: string;
  explanation?: string;
  explanationMd?: string;
  severity?: string;
  status?:
    | "open"
    | "fixed"
    | "acceptedRisk"
    | "falsePositive"
    | "reopened"
    | string;
  statusReason?: string | null;
  acceptedUntil?: string | null;
  ruleId?: string;
  category?: string;
  location?: Record<string, unknown> | string | null;
  evidenceRedacted?: Record<string, unknown> | string | null;
  confidence?: number | string;
  appId?: number | string;
  scanId?: number | string;
  firstSeenScanId?: number | string;
  lastSeenScanId?: number | string;
  fixedScanId?: number | string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScanRecord {
  id: number | string;
  appId?: number | string;
  profile?: "standard" | "supabase" | "two-account" | "full" | string;
  consents?: { ownership?: boolean; supabase?: boolean; twoAccount?: boolean };
  checkedRules?: string[];
  evidence?: {
    origin: string;
    executed: boolean;
    seededHistory: boolean;
    checkedRules: string[];
  };
  status?: "queued" | "running" | "completed" | "failed" | "cancelled" | string;
  phase?: string;
  progress?: number;
  pages?: number;
  requests?: number;
  bytes?: number;
  startedAt?: string;
  finishedAt?: string;
  createdAt?: string;
  error?: string | null;
}

export interface DashboardPayload {
  workspace?: WorkspaceInfo;
  user?: WorkspaceUser;
  apps?: AppRecord[];
  findings?: FindingRecord[];
  scans?: ScanRecord[];
  monitors?: Array<Record<string, unknown>>;
  alerts?: Array<Record<string, unknown>>;
  clients?: Array<Record<string, unknown>>;
  activity?: Array<Record<string, unknown>>;
  stats?: {
    totalApps?: number;
    openFindings?: number;
    criticalFindings?: number;
    highFindings?: number;
    scansThisMonth?: number;
    monitoredApps?: number;
    [key: string]: unknown;
  };
}

export interface AppDetailPayload {
  app?: AppRecord;
  findings?: FindingRecord[];
  scans?: ScanRecord[];
  monitors?: Array<Record<string, unknown>>;
}

export interface FindingDetailPayload {
  finding?: FindingRecord;
  app?: AppRecord;
  rule?: {
    id?: string;
    title?: string;
    category?: string;
    explanation?: string;
    explanationMd?: string;
    howChecked?: string;
    references?: unknown;
  } & Record<string, unknown>;
  fixes?: Array<Record<string, unknown>>;
}

export interface ComparePayload {
  app?: AppRecord;
  from?: ScanRecord | null;
  to?: ScanRecord | null;
  changes?: Array<Record<string, unknown>>;
}

export interface ShareLinkRecord {
  id: number | string;
  scope?: "app" | "scan" | "report" | string;
  appId?: number | string | null;
  scanId?: number | string | null;
  expiresAt?: string;
  revokedAt?: string | null;
  createdAt?: string;
  passwordProtected?: boolean;
  url?: string;
}

export interface ScanDetailPayload {
  scan?: ScanRecord;
  app?: AppRecord | null;
  findings?: FindingRecord[];
}

export interface RequestRecord {
  id?: number | string;
  method?: string;
  url?: string;
  purpose?: string;
  statusCode?: number | string;
  bytes?: number;
  durationMs?: number;
  createdAt?: string;
}

export interface RequestLogPayload {
  requests?: RequestRecord[];
  nextCursor?: string | null;
}
export interface SettingsPayload {
  workspace?: WorkspaceInfo;
  retentionDays?: number;
  notifications?: Record<string, unknown> | boolean;
}
export interface MePayload {
  user?: WorkspaceUser;
  workspace?: WorkspaceInfo;
}
export interface ApiOptions extends RequestInit {
  json?: unknown;
}

/** The shared brand helper owns credentials and envelope errors. */
export async function request<T>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const { json, headers, ...init } = options;
  const normalizedPath = path.replace(/^\/api\/v1/, "") || "/";
  const response = await api(normalizedPath, {
    ...init,
    credentials: "include",
    headers: {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
  const body = (response as { data?: T } | T) ?? null;
  return (
    typeof body === "object" && body !== null && "data" in body
      ? (body as { data?: T }).data
      : body
  ) as T;
}

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}
export function displayName(user?: WorkspaceUser): string {
  return user?.name || user?.email?.split("@")[0] || "Owner";
}
export function roleLabel(role?: string): string {
  return (role || "owner")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, letter => letter.toUpperCase());
}
export function severityLabel(value?: string): SeverityName {
  const normalized = (value || "Info").toLowerCase();
  if (normalized === "critical") return "Critical";
  if (normalized === "high") return "High";
  if (normalized === "medium") return "Medium";
  if (normalized === "low") return "Low";
  return "Info";
}
export function isOpenFindingStatus(value?: string): boolean {
  return ["open", "reopened"].includes((value || "open").toLowerCase());
}
export function isScanRunning(value?: string): boolean {
  return ["queued", "running"].includes((value || "").toLowerCase());
}
export function formatDate(value?: string): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
export function formatNumber(value: unknown): string {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat().format(number)
    : "Not reported";
}
export function locationText(location: FindingRecord["location"]): string {
  if (!location) return "Location not provided";
  if (typeof location === "string") return location;
  const record = location as Record<string, unknown>;
  return (
    [
      record.file,
      record.path,
      record.endpoint,
      record.line ? `line ${record.line}` : undefined,
    ]
      .filter(Boolean)
      .join(" · ") || "Location not provided"
  );
}
export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string") return error;
  return "We couldn't load this view. Check your connection and try again.";
}

export function normalizeRole(role?: string): string {
  return String(role || "owner")
    .replace(/_/g, "")
    .toLowerCase();
}

export function canMutateWorkspace(role?: string): boolean {
  return ["owner", "admin", "member"].includes(normalizeRole(role));
}

export function canManageWorkspace(role?: string): boolean {
  return ["owner", "admin"].includes(normalizeRole(role));
}

export function isClientViewer(role?: string): boolean {
  return normalizeRole(role) === "clientviewer";
}
