/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { javascript } from "@codemirror/lang-javascript";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Filter,
  Play,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Severity } from "./brand";
import {
  asArray,
  canManageWorkspace,
  errorMessage,
  formatDate,
  formatNumber,
  isClientViewer,
  isOpenFindingStatus,
  isScanRunning,
  locationText,
  normalizeRole,
  request,
  roleLabel,
  severityLabel,
  type AppDetailPayload,
  type AppRecord,
  type ComparePayload,
  type FindingDetailPayload,
  type FindingRecord,
  type MePayload,
  type RequestLogPayload,
  type ScanDetailPayload,
  type ScanRecord,
  type SettingsPayload,
  type ShareLinkRecord,
} from "./WorkspaceData";
import {
  InlineError,
  QueryError,
  SectionHeader,
  SkeletonBlock,
} from "./WorkspaceShell";

import { SharePanel } from "./SharePanel";
import SettingsOperations from "./SettingsOperations";
import { AdminSystem } from "./AdminSystem";
import StyleGuide from "./StyleGuide";
import PasswordStepUp from "./PasswordStepUp";

type ResourceKind =
  | "findings"
  | "fixes"
  | "monitors"
  | "alerts"
  | "clients"
  | "activity";
const resourceMeta: Record<
  ResourceKind,
  {
    title: string;
    description: string;
    endpoint: string;
    key: string;
    empty: string;
  }
> = {
  findings: {
    title: "Findings",
    description:
      "Issues grouped by severity, with evidence and next steps attached.",
    endpoint: "/api/v1/findings",
    key: "findings",
    empty: "No findings have been returned for this workspace.",
  },
  fixes: {
    title: "Fixes",
    description:
      "Builder prompts, SQL, configuration, and patches generated from real findings.",
    endpoint: "/api/v1/fixes",
    key: "fixes",
    empty: "No fixes have been returned for this workspace.",
  },
  monitors: {
    title: "Monitors",
    description:
      "Scheduled checks for verified apps and the alerts they produce.",
    endpoint: "/api/v1/monitors",
    key: "monitors",
    empty: "No monitors have been configured yet.",
  },
  alerts: {
    title: "Alerts",
    description:
      "Changes that may need a look, with the source app and current state visible.",
    endpoint: "/api/v1/alerts",
    key: "alerts",
    empty: "You are all caught up. New scan changes will appear here.",
  },
  clients: {
    title: "Clients",
    description: "Client viewers and the apps they can see in this workspace.",
    endpoint: "/api/v1/clients",
    key: "clients",
    empty: "No clients have been added yet.",
  },
  activity: {
    title: "Activity",
    description: "A record of workspace changes and scan events.",
    endpoint: "/api/v1/activity",
    key: "activity",
    empty: "No workspace activity has been recorded yet.",
  },
};

export function ResourceListPage({ kind }: { kind: ResourceKind }) {
  const meta = resourceMeta[kind];
  const [queryText, setQueryText] = useState("");
  const [severity, setSeverity] = useState("all");
  const [status, setStatus] = useState("all");
  const query = useQuery({
    queryKey: ["resource", kind],
    queryFn: () => request<Record<string, unknown>>(meta.endpoint),
    retry: 1,
  });
  const me = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/api/v1/auth/me"),
    staleTime: 60_000,
  });
  if (query.isPending) return <ResourceSkeleton title={meta.title} />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const source = asArray<Record<string, unknown>>(query.data?.[meta.key]);
  const displayed = source
    .filter(row =>
      JSON.stringify(row).toLowerCase().includes(queryText.toLowerCase())
    )
    .filter(
      row =>
        severity === "all" ||
        severityLabel(String(row.severity || "")) === severity
    )
    .filter(
      row =>
        status === "all" ||
        String(
          row.status || row.state || (row.readAt ? "read" : "unread")
        ).toLowerCase() === status
    );
  const canManage = canManageWorkspace(me.data?.user?.role);
  const action =
    kind === "clients" && canManage ? (
      <ClientCreate onCreated={() => query.refetch()} />
    ) : kind === "monitors" && canManage ? (
      <MonitorCreate onCreated={() => query.refetch()} />
    ) : undefined;
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Workspace"
        title={meta.title}
        description={meta.description}
        action={action}
      />
      <div className="workspace-toolbar">
        <label className="workspace-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search {meta.title.toLowerCase()}</span>
          <input
            value={queryText}
            onChange={event => setQueryText(event.target.value)}
            placeholder={`Search ${meta.title.toLowerCase()}`}
          />
        </label>
        {kind === "findings" && (
          <label className="workspace-filter-select">
            <Filter size={15} aria-hidden="true" />
            <span className="sr-only">Severity</span>
            <select
              value={severity}
              onChange={event => setSeverity(event.target.value)}
            >
              <option value="all">All severities</option>
              {["Critical", "High", "Medium", "Low", "Info"].map(value => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="workspace-filter-select">
          <Filter size={15} aria-hidden="true" />
          <span className="sr-only">Status</span>
          <select
            value={status}
            onChange={event => setStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="fixed">Fixed</option>
            <option value="reopened">Reopened</option>
            <option value="read">Read</option>
            <option value="unread">Unread</option>
          </select>
        </label>
        <button
          className="btn btn-outline"
          type="button"
          onClick={() => query.refetch()}
        >
          <RefreshCw size={15} aria-hidden="true" />
          Refresh
        </button>
      </div>
      {displayed.length === 0 ? (
        <div className="workspace-empty-state card">
          <div className="workspace-empty-mark">
            <FileCode2 size={20} aria-hidden="true" />
          </div>
          <h2>
            {queryText || severity !== "all" || status !== "all"
              ? "No matching records"
              : meta.empty}
          </h2>
          <p>
            {queryText || severity !== "all" || status !== "all"
              ? "Try a shorter search or clear the filters."
              : "The workspace API has not returned records for this view."}
          </p>
          {(queryText || severity !== "all" || status !== "all") && (
            <button
              className="btn btn-outline"
              type="button"
              onClick={() => {
                setQueryText("");
                setSeverity("all");
                setStatus("all");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <VirtualResourceTable
          rows={displayed}
          kind={kind}
          onChanged={() => query.refetch()}
        />
      )}
    </div>
  );
}
function VirtualResourceTable({
  rows,
  kind,
  onChanged,
}: {
  rows: Array<Record<string, unknown>>;
  kind: ResourceKind;
  onChanged: () => void;
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 62,
    overscan: 8,
  });
  return (
    <div
      className="workspace-table-card card workspace-virtual-table"
      ref={parentRef}
    >
      <table className="workspace-table">
        <caption className="sr-only">{resourceMeta[kind].title}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Status</th>
            <th scope="col">Details</th>
            <th scope="col">Updated</th>
            <th scope="col">
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            position: "relative",
            display: "block",
          }}
        >
          {virtualizer.getVirtualItems().map(item => (
            <ResourceRow
              key={String(rows[item.index].id || item.index)}
              row={rows[item.index]}
              kind={kind}
              onChanged={onChanged}
              style={{
                position: "absolute",
                top: 0,
                transform: `translateY(${item.start}px)`,
                width: "100%",
              }}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
function ResourceRow({
  row,
  kind,
  onChanged,
  style,
}: {
  row: Record<string, unknown>;
  kind: ResourceKind;
  onChanged: () => void;
  style?: React.CSSProperties;
}) {
  const me = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/auth/me"),
    staleTime: 60000,
  });
  const canManage = canManageWorkspace(me.data?.user?.role);
  const id = String(row.id || "");
  const severity = row.severity
    ? severityLabel(String(row.severity))
    : undefined;
  const name = String(
    row.name ||
      row.title ||
      row.label ||
      row.action ||
      row.kind ||
      row.issueKey ||
      "Untitled record"
  );
  const status = String(
    row.status ||
      row.state ||
      (typeof row.enabled === "boolean"
        ? row.enabled
          ? "Enabled"
          : "Disabled"
        : row.readAt
          ? "Read"
          : "Recorded")
  );
  const detail = String(
    row.origin ||
      row.appName ||
      row.category ||
      row.message ||
      row.description ||
      row.email ||
      row.cadence ||
      row.demoKey ||
      "Details available in the record"
  );
  const target = kind === "findings" && id ? `/app/findings/${id}` : "/app";
  const toggle = useMutation({
    mutationFn: () =>
      request<unknown>(`/api/v1/monitors/${id}`, {
        method: "PATCH",
        json: { enabled: !(row.enabled === true) },
      }),
    onSuccess: onChanged,
  });
  const run = useMutation({
    mutationFn: () =>
      request<unknown>(`/api/v1/monitors/${id}/run`, { method: "POST" }),
    onSuccess: onChanged,
  });
  const read = useMutation({
    mutationFn: () =>
      request<unknown>(`/api/v1/alerts/${id}/read`, { method: "POST" }),
    onSuccess: onChanged,
  });
  return (
    <tr style={style}>
      <td>
        <Link className="workspace-table-primary" to={target}>
          {name}
        </Link>
        {severity && (
          <span className="workspace-table-sub">
            <Severity level={severity} />
          </span>
        )}
      </td>
      <td>
        <span className="workspace-status-text">
          <span aria-hidden="true" />
          {status}
        </span>
      </td>
      <td>{detail}</td>
      <td>
        {formatDate(
          String(
            row.updatedAt ||
              row.createdAt ||
              row.created_at ||
              row.nextRunAt ||
              ""
          )
        )}
      </td>
      <td>
        {kind === "monitors" && id && canManage ? (
          <span className="workspace-row-actions">
            <button
              className="workspace-table-action"
              type="button"
              onClick={() => toggle.mutate()}
              disabled={toggle.isPending}
              aria-label={`${row.enabled === true ? "Disable" : "Enable"} ${name}`}
            >
              {row.enabled === true ? (
                <ToggleRight size={20} aria-hidden="true" />
              ) : (
                <ToggleLeft size={20} aria-hidden="true" />
              )}
            </button>
            <button
              className="workspace-table-action"
              type="button"
              onClick={() => run.mutate()}
              disabled={run.isPending || row.enabled !== true}
              aria-label={`Run ${name} now`}
            >
              <Play size={15} aria-hidden="true" />
            </button>
          </span>
        ) : kind === "alerts" && id && !row.readAt ? (
          <button
            className="workspace-table-action"
            type="button"
            onClick={() => read.mutate()}
            disabled={read.isPending}
          >
            Mark read
          </button>
        ) : (
          <Link
            className="workspace-table-action"
            to={target}
            aria-label={`Open ${name}`}
          >
            <ExternalLink size={15} aria-hidden="true" />
          </Link>
        )}
      </td>
    </tr>
  );
}
function ClientCreate({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const create = useMutation({
    mutationFn: () =>
      request<unknown>("/api/v1/clients", {
        method: "POST",
        json: { name, contact: contact || undefined },
      }),
    onSuccess: () => {
      setName("");
      setContact("");
      onCreated();
    },
  });
  return (
    <form
      className="workspace-create-inline"
      onSubmit={event => {
        event.preventDefault();
        if (name.trim()) create.mutate();
      }}
    >
      <input
        aria-label="New client name"
        value={name}
        onChange={event => setName(event.target.value)}
        placeholder="Client name"
      />
      <input
        aria-label="Client contact"
        value={contact}
        onChange={event => setContact(event.target.value)}
        placeholder="Contact (optional)"
      />
      <button
        className="btn btn-primary"
        type="submit"
        disabled={!name.trim() || create.isPending}
      >
        <UserPlus size={15} aria-hidden="true" />
        {create.isPending ? "Adding…" : "Add client"}
      </button>
      {create.isError && <InlineError message={errorMessage(create.error)} />}
    </form>
  );
}
function MonitorCreate({ onCreated }: { onCreated: () => void }) {
  const apps = useQuery({
    queryKey: ["apps"],
    queryFn: () => request<{ apps?: AppRecord[] }>("/api/v1/apps"),
    retry: 1,
  });
  const [appId, setAppId] = useState("");
  const [cadence, setCadence] = useState("weekly");
  const create = useMutation({
    mutationFn: () =>
      request<unknown>("/api/v1/monitors", {
        method: "POST",
        json: {
          appId: Number(appId),
          cadence,
          checks: { certificate: true, headers: true },
        },
      }),
    onSuccess: onCreated,
  });
  return (
    <form
      className="workspace-monitor-create"
      onSubmit={event => {
        event.preventDefault();
        if (appId) create.mutate();
      }}
    >
      <select
        aria-label="App for new monitor"
        value={appId}
        onChange={event => setAppId(event.target.value)}
      >
        <option value="">Choose app</option>
        {(apps.data?.apps || []).map(app => (
          <option key={String(app.id)} value={String(app.id)}>
            {app.name || app.origin || String(app.id)}
          </option>
        ))}
      </select>
      <select
        aria-label="Monitor cadence"
        value={cadence}
        onChange={event => setCadence(event.target.value)}
      >
        <option value="daily">Daily</option>
        <option value="weekly">Weekly</option>
      </select>
      <button
        className="btn btn-primary"
        type="submit"
        disabled={!appId || create.isPending}
      >
        {create.isPending ? "Creating…" : "Add monitor"}
      </button>
      {create.isError && <InlineError message={errorMessage(create.error)} />}
    </form>
  );
}

export function AppDetailPage() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ["app", id],
    queryFn: () => request<AppDetailPayload>(`/api/v1/apps/${id}`),
    enabled: Boolean(id),
    retry: 1,
  });
  const verification = useQuery({
    queryKey: ["verification", id],
    queryFn: () =>
      request<{ verification?: Record<string, unknown> }>(
        `/api/v1/apps/${id}/verification`
      ),
    enabled: Boolean(id),
    retry: false,
  });
  const me = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/api/v1/auth/me"),
    staleTime: 60_000,
  });
  const navigate = useNavigate();
  if (query.isPending) return <ResourceSkeleton title="Loading app" />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const app = query.data?.app;
  if (!app)
    return (
      <InlineError
        message="This app was not returned by the workspace."
        onRetry={() => query.refetch()}
      />
    );
  const findings = query.data?.findings || [];
  const scans = query.data?.scans || [];
  const open = findings.filter(finding => isOpenFindingStatus(finding.status));
  const role = me.data?.user?.role;
  const canStart =
    !isClientViewer(role) && normalizeRole(role) !== "platformadmin";
  return (
    <div className="workspace-page">
      <button
        className="workspace-back-link"
        type="button"
        onClick={() => navigate("/app")}
      >
        <ArrowLeft size={15} aria-hidden="true" />
        All apps
      </button>
      <div className="workspace-detail-heading">
        <div>
          <span className="workspace-eyebrow">App overview</span>
          <h1 className="page-heading">{app.name || "Unnamed app"}</h1>
          <span className="mono workspace-detail-origin">
            {app.origin || "Origin not provided"}
          </span>
        </div>
        <div className="workspace-detail-actions">
          <Severity level={app.riskLevel || "Clear"} />
          {scans.length > 1 && (
            <Link
              className="btn btn-outline"
              to={`/app/apps/${app.id}/compare`}
            >
              Compare scans
            </Link>
          )}
          {canStart && (
            <Link className="btn btn-outline" to={`/app/apps/${app.id}/verify`}>
              Verify ownership
            </Link>
          )}
          {canStart && (
            <Link className="btn btn-primary" to={`/app/apps/${app.id}/scan`}>
              <Play size={15} aria-hidden="true" />
              New scan
            </Link>
          )}
        </div>
      </div>
      <div className="workspace-detail-grid">
        <section className="workspace-section-block card">
          <div className="workspace-section-title-row">
            <div>
              <span className="workspace-eyebrow">Current signal</span>
              <h2 className="section-title">
                {open.length
                  ? `${open.length} open ${open.length === 1 ? "finding" : "findings"}`
                  : "No open findings"}
              </h2>
            </div>
            <Link className="workspace-inline-link" to="/app/findings">
              View all findings <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {open.length === 0 ? (
            <div className="workspace-empty-compact">
              <Check size={18} aria-hidden="true" />
              <p>
                Kote has no open findings in the data returned by this app. It
                does not turn that into a claim that the app is secure.
              </p>
            </div>
          ) : (
            <div className="workspace-finding-list">
              {open.slice(0, 8).map(finding => (
                <FindingRow key={String(finding.id)} finding={finding} />
              ))}
            </div>
          )}
        </section>
        <aside className="workspace-side-column">
          <section className="workspace-section-block card">
            <span className="workspace-eyebrow">Verification</span>
            <div className="workspace-detail-stat">
              <strong>
                {String(
                  verification.data?.verification?.status ||
                    (app.verified ? "verified" : "not verified")
                )}
              </strong>
              <small>
                {verification.data?.verification?.expiresAt
                  ? `Expires ${formatDate(String(verification.data.verification.expiresAt))}`
                  : "Checked status returned by the verification endpoint."}
              </small>
            </div>
            {canStart && (
              <Link
                className="workspace-inline-link"
                to={`/app/apps/${app.id}/verify`}
              >
                Manage proof <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </section>
          <section className="workspace-section-block card">
            <span className="workspace-eyebrow">Scan history</span>
            {scans.length === 0 ? (
              <p className="muted">No scans have been returned yet.</p>
            ) : (
              <ul className="workspace-scan-list">
                {scans.slice(0, 5).map(scan => (
                  <li key={String(scan.id)}>
                    <Link to={`/app/scans/${scan.id}`}>
                      <span>
                        <strong>{scan.profile || "Standard"}</strong>
                        <small>
                          {formatDate(scan.startedAt || scan.createdAt)}
                        </small>
                      </span>
                      <span className="workspace-status-text">
                        <span aria-hidden="true" />
                        {scan.status || "Recorded"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {canStart && (
              <Link
                className="workspace-inline-link"
                to={`/app/apps/${app.id}/scan`}
              >
                Run another scan <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </section>
          <BadgePanel appId={String(app.id)} />
        </aside>
      </div>
    </div>
  );
}
function FindingRow({ finding }: { finding: FindingRecord }) {
  return (
    <Link className="workspace-finding-row" to={`/app/findings/${finding.id}`}>
      <Severity level={finding.severity || "Info"} />
      <div>
        <strong>{finding.title || "Finding without a title"}</strong>
        <span>
          {finding.explanation ||
            "Open the finding for the returned explanation."}
        </span>
        <small className="mono">
          {finding.ruleId || "Rule ID not returned"} ·{" "}
          {locationText(finding.location)}
        </small>
      </div>
      <ExternalLink size={15} aria-hidden="true" />
    </Link>
  );
}

export function ScanReportPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["scan", id],
    queryFn: () => request<ScanDetailPayload>(`/api/v1/scans/${id}`),
    enabled: Boolean(id),
    refetchInterval: current =>
      isScanRunning(current.state.data?.scan?.status) ? 2500 : false,
    retry: 1,
  });
  const scan = query.data?.scan;
  const [sseState, setSseState] = useState("connecting");
  const [severity, setSeverity] = useState("all");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const cancel = useMutation({
    mutationFn: () =>
      request<{ scan?: ScanRecord }>(`/api/v1/scans/${id}/cancel`, {
        method: "POST",
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["scan", id] }),
  });
  useEffect(() => {
    if (!id || !scan || !isScanRunning(scan.status)) return;
    const source = new EventSource(`/api/v1/scans/${id}/stream`);
    source.onopen = () => setSseState("live");
    source.onmessage = () => query.refetch();
    source.addEventListener("scan.progress", () => query.refetch());
    ["scan.completed", "scan.failed", "scan.cancelled"].forEach(event =>
      source.addEventListener(event, () => {
        query.refetch();
        source.close();
      })
    );
    source.onerror = () => {
      setSseState("polling");
      source.close();
    };
    return () => source.close();
  }, [id, scan?.status]);
  if (query.isPending) return <ResourceSkeleton title="Loading scan report" />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  if (!scan)
    return (
      <InlineError
        message="This scan was not returned by the workspace."
        onRetry={() => query.refetch()}
      />
    );
  const findings = query.data?.findings || [];
  const running = isScanRunning(scan.status);
  const phases = [
    { id: "verify", label: "Verify" },
    { id: "discover", label: "Discover" },
    { id: "bundles", label: "Bundles" },
    { id: "secrets", label: "Secrets" },
    { id: "headers", label: "Headers and transport" },
    { id: "exposure", label: "Exposed files" },
    { id: "access", label: "Access" },
    ...(scan.consents?.supabase ? [{ id: "supabase", label: "Supabase" }] : []),
    ...(scan.consents?.twoAccount
      ? [{ id: "two-account", label: "Two-account" }]
      : []),
    { id: "dependencies", label: "Dependencies" },
    { id: "report", label: "Report" },
  ];
  const phaseNames = phases.map(phase => phase.label);
  const activePhase = Math.max(
    0,
    phases.findIndex(phase => phase.id === scan.phase)
  );
  const filtered = findings
    .filter(f => severity === "all" || severityLabel(f.severity) === severity)
    .filter(
      f =>
        category === "all" ||
        String(f.category || "").toLowerCase() === category.toLowerCase()
    )
    .filter(
      f => status === "all" || String(f.status || "").toLowerCase() === status
    );
  const categories = [
    ...new Set(findings.map(f => String(f.category || "Other"))),
  ];
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Scan report"
        title={running ? "Scan in progress" : "Scan report"}
        description={
          scan.error ||
          (running
            ? `The live stream is ${sseState}; polling keeps this view current if the stream closes.`
            : "A report of what Kote checked and what it found on the verified origin.")
        }
        action={
          <div className="workspace-report-actions">
            <Link
              className="btn btn-outline"
              to={`/app/scans/${scan.id}/requests`}
            >
              What Kote sent
            </Link>
            {running && (
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => cancel.mutate()}
                disabled={cancel.isPending}
              >
                {cancel.isPending ? "Cancelling…" : "Cancel scan"}
              </button>
            )}
            <a
              className="btn btn-outline"
              href={`/api/v1/reports/${scan.id}.json`}
            >
              JSON
            </a>
            <a
              className="btn btn-outline"
              href={`/api/v1/reports/${scan.id}.csv`}
            >
              CSV
            </a>
            <a
              className="btn btn-outline"
              href={`/api/v1/reports/${scan.id}.sarif`}
            >
              SARIF
            </a>
            <a
              className="btn btn-outline"
              href={`/api/v1/reports/${scan.id}.pdf`}
            >
              PDF
            </a>
          </div>
        }
      />
      <div className="workspace-scan-summary card">
        <div>
          <span className="workspace-eyebrow">Status</span>
          <strong className="workspace-scan-status">
            <span
              className={`workspace-scan-status-dot${running ? " is-running" : ""}`}
              aria-hidden="true"
            />
            {scan.status || "Recorded"}
          </strong>
        </div>
        <div>
          <span className="workspace-eyebrow">Phase</span>
          <strong>{scan.phase || "Queued"}</strong>
        </div>
        <div>
          <span className="workspace-eyebrow">Requests logged</span>
          <strong>{formatNumber(scan.requests)}</strong>
        </div>
        <div>
          <span className="workspace-eyebrow">Pages</span>
          <strong>{formatNumber(scan.pages)}</strong>
        </div>
      </div>
      {running && (
        <div className="workspace-phase-card card">
          <div className="workspace-phase-head">
            <div>
              <span className="workspace-eyebrow">Live phases</span>
              <h2 className="section-title">Read-only work in progress</h2>
            </div>
            <span className="mono">
              {sseState === "live"
                ? "Live stream connected"
                : "Polling scan status"}
            </span>
          </div>
          <ol className="workspace-phase-list">
            {phaseNames.map((phase, index) => (
              <li
                className={
                  index < activePhase
                    ? "is-complete"
                    : index === activePhase
                      ? "is-active"
                      : ""
                }
                key={phase}
              >
                <span>
                  {index < activePhase ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    index + 1
                  )}
                </span>
                {phase}
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="workspace-report-layout">
        <section className="workspace-section-block card">
          <div className="workspace-section-title-row">
            <div>
              <span className="workspace-eyebrow">Report</span>
              <h2 className="section-title">
                {filtered.length} of {findings.length} finding
                {findings.length === 1 ? "" : "s"}
              </h2>
            </div>
            <div className="workspace-report-filters">
              <select
                aria-label="Filter severity"
                value={severity}
                onChange={event => setSeverity(event.target.value)}
              >
                <option value="all">All severity</option>
                {["Critical", "High", "Medium", "Low", "Info"].map(value => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter category"
                value={category}
                onChange={event => setCategory(event.target.value)}
              >
                <option value="all">All categories</option>
                {categories.map(value => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter status"
                value={status}
                onChange={event => setStatus(event.target.value)}
              >
                <option value="all">All status</option>
                <option value="open">Open</option>
                <option value="fixed">Fixed</option>
                <option value="reopened">Reopened</option>
              </select>
            </div>
          </div>
          {filtered.length === 0 ? (
            <div className="workspace-empty-compact">
              <Check size={18} aria-hidden="true" />
              <p>
                {findings.length
                  ? "No findings match these filters."
                  : "The API returned no findings for this scan."}
              </p>
            </div>
          ) : (
            <div className="workspace-finding-list">
              {filtered.map(finding => (
                <FindingRow key={String(finding.id)} finding={finding} />
              ))}
            </div>
          )}
        </section>
        <aside className="workspace-side-column">
          <SharePanel scope="scan" scanId={String(scan.id)} />
          <section className="workspace-section-block card">
            <h2 className="section-title">What was checked</h2>
            {scan.evidence?.seededHistory ? (
              <p className="muted">
                Fictional seeded history, not an executed scan. Run a new scan
                for current evidence.
              </p>
            ) : scan.checkedRules?.length ? (
              <ul>
                {scan.checkedRules.map(rule => (
                  <li key={rule} className="mono">
                    {rule}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                No completed check metadata is available for this scan.
              </p>
            )}
            <p className="muted">
              Automated checks cannot prove business logic or the safety of
              flows they could not reach.
            </p>
          </section>
          <section className="workspace-section-block card">
            <span className="workspace-eyebrow">How to read this</span>
            <h2 className="section-title">Evidence is redacted</h2>
            <p className="muted">
              Secrets keep only their first and last four characters. Database
              checks keep counts and column names, never row values.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

type FindingStatusAction = {
  kind: "status";
  nextStatus: string;
  payload: {
    status: string;
    reason?: string;
    acceptedUntil?: string;
  };
};
type FindingAction = FindingStatusAction | { kind: "recheck" };
type FindingActionResponse = {
  finding?: FindingRecord;
  scan?: ScanRecord;
  scanId?: number | string | null;
};

function findingActionErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && code) return code.toUpperCase();
  const message = errorMessage(error);
  if (/STEP_UP_REQUIRED|confirm your password before an opt-in recheck/i.test(message))
    return "STEP_UP_REQUIRED";
  if (/NEEDS_INPUT|current test accounts|scan-input/i.test(message))
    return "NEEDS_INPUT";
  return "";
}

export function FindingDetailPage() {
  const { id } = useParams();
  const me = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/auth/me"),
    staleTime: 60000,
  });
  const edit = ["owner", "admin", "member"].includes(
    normalizeRole(me.data?.user?.role)
  );
  const manage = canManageWorkspace(me.data?.user?.role);
  const query = useQuery({
    queryKey: ["finding", id],
    queryFn: () => request<FindingDetailPayload>(`/api/v1/findings/${id}`),
    enabled: Boolean(id),
    retry: 1,
  });
  const [tab, setTab] = useState("prompt");
  const [copied, setCopied] = useState(false);
  const [builder, setBuilder] = useState("");
  const [reason, setReason] = useState("");
  const [expiry, setExpiry] = useState("");
  const [statusError, setStatusError] = useState("");
  const [statusSuccess, setStatusSuccess] = useState("");
  const [copyError, setCopyError] = useState("");
  const [actionError, setActionError] = useState("");
  const [needsInputMessage, setNeedsInputMessage] = useState("");
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [stepUpAction, setStepUpAction] = useState<FindingAction | null>(null);
  const [stepUpError, setStepUpError] = useState("");
  const lastActionTriggerRef = useRef<HTMLElement | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const generate = useMutation({
    mutationFn: (kind: string) =>
      request<{ fix?: Record<string, unknown> }>(
        `/api/v1/findings/${id}/fixes`,
        {
          method: "POST",
          json: {
            kind,
            builder: builder || String(query.data?.app?.platform || "other"),
          },
        }
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["finding", id] }),
  });
  const requestFindingAction = (action: FindingAction) => {
    if (action.kind === "status")
      return request<FindingActionResponse>(`/api/v1/findings/${id}/status`, {
        method: "POST",
        json: action.payload,
      });
    return request<FindingActionResponse>(`/api/v1/findings/${id}/recheck`, {
      method: "POST",
    });
  };
  const completeFindingAction = (
    result: FindingActionResponse,
    action: FindingAction
  ) => {
    setActionError("");
    setNeedsInputMessage("");
    setStatusError("");
    if (action.kind === "status" && action.nextStatus === "fixed") {
      const scanId = result.scan?.id ?? result.scanId;
      if (!scanId) {
        setActionError(
          "The API did not return the queued scan id, so Fixed is not shown. Refresh and try again."
        );
        return;
      }
      setReason("");
      navigate(`/app/scans/${scanId}`);
      return;
    }
    if (action.kind === "recheck") {
      const scanId = result.scan?.id ?? result.scanId;
      if (!scanId) {
        setActionError(
          "The API did not return the queued scan id. No scan view was opened. Refresh and try again."
        );
        return;
      }
      navigate(`/app/scans/${scanId}`);
      return;
    }
    setStatusSuccess("Finding status saved.");
    setReason("");
    queryClient.invalidateQueries({ queryKey: ["finding", id] });
  };
  const handleFindingActionError = (error: unknown, action: FindingAction) => {
    const code = findingActionErrorCode(error);
    if (code === "STEP_UP_REQUIRED") {
      setActionError("");
      setStepUpError("");
      setStepUpAction(action);
      setStepUpOpen(true);
      return;
    }
    if (code === "NEEDS_INPUT") {
      setActionError("");
      setNeedsInputMessage(errorMessage(error));
      return;
    }
    setActionError(errorMessage(error));
  };
  const findingAction = useMutation({
    mutationFn: requestFindingAction,
    onSuccess: completeFindingAction,
    onError: handleFindingActionError,
  });
  const stepUpRetry = useMutation({
    mutationFn: async ({ password, action }: { password: string; action: FindingAction }) => {
      await request<unknown>("/api/v1/auth/step-up", {
        method: "POST",
        json: { password },
      });
      return requestFindingAction(action);
    },
    onSuccess: (result, variables) => {
      setStepUpError("");
      setStepUpAction(null);
      setStepUpOpen(false);
      completeFindingAction(result, variables.action);
    },
    onError: error => {
      const code = findingActionErrorCode(error);
      if (code === "NEEDS_INPUT") {
        setStepUpError("");
        setStepUpAction(null);
        setStepUpOpen(false);
        setNeedsInputMessage(errorMessage(error));
        return;
      }
      if (code === "STEP_UP_REQUIRED") {
        setStepUpError(
          "The password confirmation expired before the requested action completed. Try again."
        );
        return;
      }
      setStepUpError(errorMessage(error));
    },
  });
  if (query.isPending) return <ResourceSkeleton title="Loading finding" />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const finding = query.data?.finding;
  if (!finding)
    return (
      <InlineError
        message="This finding was not returned by the workspace."
        onRetry={() => query.refetch()}
      />
    );
  const fixes = query.data?.fixes || [];
  const rule = query.data?.rule;
  const selectedBuilder =
    builder || String(query.data?.app?.platform || "other");
  const activeFix = fixes.find(
    fix =>
      String(fix.kind || "prompt").replace("pull_request", "pullRequest") ===
        tab &&
      (tab !== "prompt" || String(fix.builder || "other") === selectedBuilder)
  );
  const content = activeFix
    ? String(activeFix.content || "")
    : "No fix has been generated for this type yet.";
  const title = rule?.title || finding.title || "Finding without a title";
  const explanation =
    rule?.explanation ||
    rule?.explanationMd ||
    finding.explanation ||
    finding.explanationMd ||
    "The API has not returned an explanation for this finding yet.";
  const appPlatform = String(
    (query.data?.app as AppRecord | undefined)?.platform || ""
  );
  const copy = async () => {
    if (!activeFix) return;
    setCopyError("");
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setCopyError(
        "Copy was blocked by this browser. Select the fix text and copy it manually."
      );
    }
  };
  const changeStatus = (nextStatus: string) => {
    setStatusSuccess("");
    setStatusError("");
    setActionError("");
    setNeedsInputMessage("");
    if (
      ["acceptedRisk", "falsePositive"].includes(nextStatus) &&
      !reason.trim()
    )
      return setStatusError(
        "Add a reason before changing this finding status."
      );
    if (
      nextStatus === "acceptedRisk" &&
      (!expiry || new Date(`${expiry}T23:59:59`).getTime() <= Date.now())
    )
      return setStatusError(
        "Choose a future expiry date before accepting risk."
      );
    const action: FindingStatusAction = {
      kind: "status",
      nextStatus,
      payload: {
        status: nextStatus,
        reason: reason || undefined,
        acceptedUntil:
          nextStatus === "acceptedRisk" && expiry
            ? new Date(`${expiry}T23:59:59`).toISOString()
            : undefined,
      },
    };
    findingAction.mutate(action);
  };
  const downloadPatch = () => {
    if (!activeFix) return;
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${finding.ruleId || "kote-fix"}.patch`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const tabItems = edit
    ? ["prompt", "sql", "config", "patch", "pullRequest"]
    : ["prompt"];
  return (
    <div className="workspace-page">
      <button
        className="workspace-back-link"
        type="button"
        onClick={() => window.history.back()}
      >
        <ArrowLeft size={15} aria-hidden="true" />
        Back to report
      </button>
      <div className="workspace-detail-heading">
        <div>
          <span className="workspace-eyebrow">Finding detail</span>
          <h1 className="page-heading">{title}</h1>
          <span className="mono workspace-detail-origin">
            {finding.ruleId || "Rule ID not returned"} ·{" "}
            {locationText(finding.location)}
          </span>
        </div>
        <div className="workspace-detail-actions">
          <Severity level={finding.severity || "Info"} />
          {edit && (
            <button
              className="btn btn-outline"
              type="button"
              onClick={event => {
                lastActionTriggerRef.current = event.currentTarget;
                setActionError("");
                setNeedsInputMessage("");
                findingAction.mutate({ kind: "recheck" });
              }}
              disabled={findingAction.isPending || stepUpRetry.isPending}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {findingAction.isPending || stepUpRetry.isPending
                ? "Rechecking…"
                : "Queue targeted recheck"}
            </button>
          )}
        </div>
      </div>
      <div className="workspace-finding-detail-grid">
        <section className="workspace-section-block card">
          <span className="workspace-eyebrow">In plain words</span>
          <h2 className="section-title">Why this matters</h2>
          <p className="workspace-explanation">{explanation}</p>
          <div className="workspace-detail-facts">
            <div>
              <span>How it was checked</span>
              <strong>
                {String(
                  rule?.howChecked ||
                    rule?.how_checked ||
                    "Returned by the scan rule"
                )}
              </strong>
            </div>
            <div>
              <span>Confidence</span>
              <strong>{finding.confidence ?? "Not returned"}</strong>
            </div>
            <div>
              <span>Location</span>
              <strong className="mono">{locationText(finding.location)}</strong>
            </div>
          </div>
          <div className="workspace-evidence">
            <div className="workspace-section-title-row">
              <div>
                <span className="workspace-eyebrow">Evidence</span>
                <h2 className="section-title">Read-only redacted evidence</h2>
              </div>
              <span className="pill">Never stored in full</span>
            </div>
            <CodeEvidence
              value={
                typeof finding.evidenceRedacted === "string"
                  ? finding.evidenceRedacted
                  : JSON.stringify(
                      finding.evidenceRedacted || {
                        message: "Evidence was not returned by the API.",
                      },
                      null,
                      2
                    )
              }
            />
          </div>
          <div className="workspace-status-panel">
            <span className="workspace-eyebrow">Status</span>
            <strong>{finding.status || "open"}</strong>
            {edit && (
              <div className="workspace-status-actions">
                <button
                  className="btn btn-outline"
                  type="button"
                  onClick={event => {
                    lastActionTriggerRef.current = event.currentTarget;
                    changeStatus("fixed");
                  }}
                  disabled={findingAction.isPending || stepUpRetry.isPending}
                >
                  Mark fixed
                </button>
                <button
                  className="btn btn-outline"
                  type="button"
                  onClick={() => changeStatus("falsePositive")}
                  disabled={findingAction.isPending || stepUpRetry.isPending}
                >
                  False positive
                </button>
                {manage && (
                  <button
                    className="btn btn-outline"
                    type="button"
                    onClick={() => changeStatus("acceptedRisk")}
                    disabled={findingAction.isPending || stepUpRetry.isPending}
                  >
                    Accept risk
                  </button>
                )}
              </div>
            )}
            {edit && (
              <div className="workspace-status-fields">
                <input
                  value={reason}
                  onChange={event => setReason(event.target.value)}
                  placeholder="Reason for accepted risk or false positive"
                  aria-label="Status reason"
                />
                <input
                  type="date"
                  value={expiry}
                  onChange={event => setExpiry(event.target.value)}
                  aria-label="Accepted risk expiry"
                />{" "}
              </div>
            )}
            {statusError && <InlineError message={statusError} />}
            {statusSuccess && (
              <p role="status" aria-live="polite">
                {statusSuccess}
              </p>
            )}
            {actionError && <InlineError message={actionError} />}
            {needsInputMessage && (
              <div className="workspace-recheck-input-needed" role="alert">
                <p>{needsInputMessage}</p>
                {query.data?.app?.id && (
                  <Link
                    className="workspace-inline-link"
                    to={`/app/apps/${query.data.app.id}/scan`}
                  >
                    Open this app&apos;s scan-input setup <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
          </div>
        </section>
        <aside className="workspace-section-block card workspace-fix-card">
          <div className="workspace-section-title-row">
            <div>
              <span className="workspace-eyebrow">Remediation</span>
              <h2 className="section-title">Make the next change safely</h2>
            </div>
            <Sparkles size={18} aria-hidden="true" />
          </div>
          <label className="workspace-field">
            <span>Builder</span>
            <select
              value={builder || appPlatform}
              onChange={event => {
                setBuilder(event.target.value);
                setCopied(false);
                setCopyError("");
              }}
            >
              <option value="">Choose builder</option>
              <option value="lovable">Lovable</option>
              <option value="bolt">Bolt</option>
              <option value="replit">Replit</option>
              <option value="v0">v0</option>
              <option value="base44">Base44</option>
              <option value="cursor">Cursor</option>
              <option value="claude-code">Claude Code</option>
              <option value="other">Other</option>
            </select>
          </label>
          <div
            className="workspace-fix-tabs"
            role="tablist"
            aria-label="Fix types"
          >
            {tabItems.map((item, index) => (
              <button
                key={item}
                type="button"
                role="tab"
                id={`fix-tab-${item}`}
                aria-controls="fix-panel"
                aria-selected={tab === item}
                tabIndex={tab === item ? 0 : -1}
                className={tab === item ? "is-active" : ""}
                onClick={() => {
                  setTab(item);
                  setCopied(false);
                }}
                onKeyDown={event => {
                  const next =
                    event.key === "ArrowRight"
                      ? (index + 1) % tabItems.length
                      : event.key === "ArrowLeft"
                        ? (index - 1 + tabItems.length) % tabItems.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? tabItems.length - 1
                            : -1;
                  if (next >= 0) {
                    event.preventDefault();
                    setTab(tabItems[next]);
                    document
                      .getElementById(`fix-tab-${tabItems[next]}`)
                      ?.focus();
                  }
                }}
              >
                {item === "prompt"
                  ? "Builder prompt"
                  : item === "pullRequest"
                    ? "Simulated PR"
                    : item.toUpperCase()}
              </button>
            ))}
          </div>
          <div
            className="workspace-fix-content"
            id="fix-panel"
            role="tabpanel"
            aria-labelledby={`fix-tab-${tab}`}
            tabIndex={0}
          >
            <p className="muted">
              {activeFix
                ? tab === "prompt"
                  ? `Copy this prompt into ${builder || appPlatform || "your builder"}, then redeploy before rechecking.`
                  : "Review this API-provided change with your team before applying it."
                : "Generate this fix from the returned finding. Kote does not invent remediation content in the browser."}
            </p>
            <CodeEvidence value={content} label={`${tab} fix — read only`} />
          </div>
          <div className="workspace-fix-actions">
            {edit && !activeFix && (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => generate.mutate(tab)}
                disabled={generate.isPending}
              >
                <Sparkles size={15} aria-hidden="true" />
                {generate.isPending ? "Generating…" : "Generate fix"}
              </button>
            )}
            {activeFix && (
              <button className="btn btn-primary" type="button" onClick={copy}>
                <Copy size={15} aria-hidden="true" />
                {copied
                  ? `Copied for ${builder || appPlatform || "Lovable"}`
                  : "Copy fix"}
              </button>
            )}
            {activeFix && tab === "patch" && (
              <button
                className="btn btn-outline"
                type="button"
                onClick={downloadPatch}
              >
                <Download size={15} aria-hidden="true" />
                Download patch
              </button>
            )}
          </div>
          {copied && (
            <p role="status" aria-live="polite">
              Fix copied for {selectedBuilder}.
            </p>
          )}
          {copyError && (
            <p role="alert" className="field-error">
              {copyError}
            </p>
          )}
          {generate.isError && (
            <InlineError message={errorMessage(generate.error)} />
          )}
        </aside>
      </div>
      <PasswordStepUp
        open={stepUpOpen}
        actionLabel={
          stepUpAction?.kind === "recheck"
            ? "queue this targeted recheck"
            : "mark this finding fixed and queue its targeted recheck"
        }
        pending={stepUpRetry.isPending}
        error={stepUpError}
        returnFocusRef={lastActionTriggerRef}
        onOpenChange={open => {
          setStepUpOpen(open);
          if (!open) {
            setStepUpAction(null);
            setStepUpError("");
          }
        }}
        onSubmit={password => {
          if (stepUpAction)
            stepUpRetry.mutate({ password, action: stepUpAction });
        }}
      />
    </div>
  );
}
function CodeEvidence({
  value,
  label = "Redacted scan evidence — read only",
}: {
  value: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        javascript(),
        keymap.of([]),
        EditorView.editable.of(false),
        EditorState.readOnly.of(true),
        EditorView.contentAttributes.of({
          "aria-label": label,
          "aria-readonly": "true",
        }),
        EditorView.lineWrapping,
      ],
    });
    const view = new EditorView({ state, parent: ref.current });
    return () => view.destroy();
  }, [value, label]);
  return (
    <div
      className="workspace-code-editor"
      ref={ref}
      role="region"
      tabIndex={0}
      aria-label={label}
    />
  );
}

export function RequestsPage() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ["scan-requests", id],
    queryFn: () => request<RequestLogPayload>(`/api/v1/scans/${id}/requests`),
    enabled: Boolean(id),
    retry: 1,
  });
  if (query.isPending) return <ResourceSkeleton title="Loading request log" />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const requests = query.data?.requests || [];
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Scan transparency"
        title="What Kote sent"
        description="Every request is logged with a purpose. The scanner uses only GET, HEAD, and OPTIONS, except owner-supplied test-account sign-in."
        action={
          <Link className="btn btn-outline" to={`/app/scans/${id}`}>
            Back to report
          </Link>
        }
      />
      {requests.length === 0 ? (
        <div className="workspace-empty-state card">
          <div className="workspace-empty-mark">
            <FileCode2 size={20} aria-hidden="true" />
          </div>
          <h2>No request log returned</h2>
          <p>The request-log endpoint returned no records for this scan.</p>
        </div>
      ) : (
        <div className="workspace-table-card card">
          <table className="workspace-table">
            <caption className="sr-only">Requests sent during scan</caption>
            <thead>
              <tr>
                <th>Method</th>
                <th>URL</th>
                <th>Purpose</th>
                <th>Status</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((row, index) => (
                <tr key={String(row.id || index)}>
                  <td>
                    <span className="mono">{String(row.method || "")}</span>
                  </td>
                  <td className="mono workspace-break-anywhere">
                    {String(row.url || "")}
                  </td>
                  <td>{String(row.purpose || "")}</td>
                  <td>{String(row.statusCode ?? "—")}</td>
                  <td>
                    {row.durationMs != null ? `${row.durationMs} ms` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function BadgePanel({ appId }: { appId: string }) {
  const badge = useQuery({
    queryKey: ["badge", appId],
    queryFn: () =>
      request<{ badge?: Record<string, unknown> }>(
        `/api/v1/apps/${appId}/badge`
      ),
    retry: false,
  });
  const slug = String(badge.data?.badge?.slug || "");
  return (
    <section className="workspace-section-block card">
      <span className="workspace-eyebrow">Badge</span>
      <h2 className="section-title">Honest status embed</h2>
      {badge.isError ? (
        <p className="muted">A badge has not been created for this app yet.</p>
      ) : (
        <>
          <p className="muted">
            Shows the last checked date and open-risk summary, never a security
            promise.
          </p>
          {slug && (
            <>
              <code className="workspace-embed-code">
                &lt;img src="{window.location.origin}/badge/{slug}.svg"
                alt="Checked by Kote" /&gt;
              </code>
              <a
                className="workspace-inline-link"
                href={`/badge/${slug}.svg`}
                target="_blank"
                rel="noreferrer"
              >
                Open badge <ExternalLink size={14} aria-hidden="true" />
              </a>
            </>
          )}
        </>
      )}
    </section>
  );
}

export function ComparePage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  const app = useQuery({
    queryKey: ["app", id],
    queryFn: () => request<AppDetailPayload>(`/api/v1/apps/${id}`),
    enabled: Boolean(id),
    retry: 1,
  });
  const compare = useQuery({
    queryKey: ["compare", id, from, to],
    queryFn: () =>
      request<ComparePayload>(
        `/api/v1/apps/${id}/compare?fromScanId=${encodeURIComponent(from)}&toScanId=${encodeURIComponent(to)}`
      ),
    enabled: Boolean(id && from && to),
    retry: 1,
  });
  if (app.isPending) return <ResourceSkeleton title="Loading comparison" />;
  if (app.isError)
    return <QueryError error={app.error} onRetry={() => app.refetch()} />;
  const records = app.data?.scans || [];
  const changes = compare.data?.changes || [];
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Scan comparison"
        title="See what changed"
        description="Compare two scan records to separate new, fixed, and reopened findings."
        action={
          <Link className="btn btn-outline" to={`/app/apps/${id}`}>
            Back to app
          </Link>
        }
      />
      <div className="workspace-compare-picker card">
        <label>
          From
          <select
            value={from}
            onChange={event => setParams({ from: event.target.value, to })}
          >
            <option value="">Choose scan</option>
            {records.map(scan => (
              <option key={String(scan.id)} value={String(scan.id)}>
                {String(scan.id)} · {scan.profile || "Standard"} ·{" "}
                {formatDate(scan.createdAt)}
              </option>
            ))}
          </select>
        </label>
        <ArrowRight size={17} aria-hidden="true" />
        <label>
          To
          <select
            value={to}
            onChange={event => setParams({ from, to: event.target.value })}
          >
            <option value="">Choose scan</option>
            {records.map(scan => (
              <option key={String(scan.id)} value={String(scan.id)}>
                {String(scan.id)} · {scan.profile || "Standard"} ·{" "}
                {formatDate(scan.createdAt)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!from || !to ? (
        <div className="workspace-empty-state card">
          <h2>Choose two scans</h2>
          <p>The comparison endpoint needs a previous and current scan.</p>
        </div>
      ) : compare.isPending ? (
        <ResourceSkeleton title="Comparing scans" />
      ) : compare.isError ? (
        <QueryError error={compare.error} onRetry={() => compare.refetch()} />
      ) : (
        <div className="workspace-table-card card">
          <table className="workspace-table">
            <thead>
              <tr>
                <th>Change</th>
                <th>Rule</th>
                <th>Severity</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((change, index) => {
                const after = (change.after || {}) as Record<string, unknown>;
                const before = (change.before || {}) as Record<string, unknown>;
                return (
                  <tr key={String(change.fingerprint || index)}>
                    <td>
                      <span
                        className={`workspace-change workspace-change-${String(change.change || "unchanged")}`}
                      >
                        {String(change.change || "unchanged")}
                      </span>
                    </td>
                    <td className="mono">
                      {String(after.ruleId || before.ruleId || "—")}
                    </td>
                    <td>{String(after.severity || before.severity || "—")}</td>
                    <td className="workspace-break-anywhere">
                      {locationText(
                        (after.location ||
                          before.location) as FindingRecord["location"]
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SettingsPage({ section = "workspace" }: { section?: string }) {
  if (section === "notifications")
    return <NotificationSettings section={section} />;
  return (
    <SettingsOperations
      section={section === "workspaces" ? "workspace-switch" : section}
    />
  );
}
function NotificationSettings({
  section = "notifications",
}: {
  section?: string;
}) {
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => request<SettingsPayload>("/api/v1/settings"),
    retry: 1,
  });
  const me = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/api/v1/auth/me"),
    staleTime: 60_000,
  });
  const [name, setName] = useState("");
  const [retention, setRetention] = useState("");
  const [notifications, setNotifications] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (settings.data?.workspace?.name) setName(settings.data.workspace.name);
    if (settings.data?.retentionDays != null)
      setRetention(String(settings.data.retentionDays));
    if (
      settings.data?.notifications &&
      typeof settings.data.notifications === "object"
    )
      setNotifications(settings.data.notifications.email === true);
  }, [settings.data]);
  const canManage = canManageWorkspace(me.data?.user?.role);
  const save = useMutation({
    mutationFn: () =>
      request<unknown>("/api/v1/settings", {
        method: "PATCH",
        json:
          section === "notifications"
            ? { notifications: { email: notifications } }
            : section === "data"
              ? { retentionDays: Number(retention) }
              : { name },
      }),
    onSuccess: () => {
      setSaved(true);
      settings.refetch();
    },
  });
  if (settings.isPending || me.isPending)
    return <ResourceSkeleton title="Loading settings" />;
  if (settings.isError)
    return (
      <QueryError error={settings.error} onRetry={() => settings.refetch()} />
    );
  const readOnly = !canManage;
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Settings"
        title={
          section === "team"
            ? "Team access"
            : section === "account"
              ? "Account settings"
              : section === "data"
                ? "Data settings"
                : "Workspace settings"
        }
        description={
          readOnly
            ? "Your role can view these values but cannot mutate workspace settings."
            : "Save deliberate changes; destructive actions stay separate and require explicit backend support."
        }
      />
      <div className="workspace-settings-layout">
        <nav className="workspace-settings-nav" aria-label="Settings sections">
          <Link
            className={section === "workspace" ? "is-active" : ""}
            to="/app/settings"
          >
            Workspace
          </Link>
          <Link
            className={section === "team" ? "is-active" : ""}
            to="/app/settings/team"
          >
            Team
          </Link>
          <Link
            className={section === "notifications" ? "is-active" : ""}
            to="/app/settings/notifications"
          >
            Notifications
          </Link>
          <Link
            className={section === "data" ? "is-active" : ""}
            to="/app/settings/data"
          >
            Data
          </Link>
          <Link
            className={section === "account" ? "is-active" : ""}
            to="/app/settings/account"
          >
            Account
          </Link>
        </nav>
        <section className="card workspace-settings-card">
          {section === "team" ? (
            <TeamInvite readOnly={readOnly} />
          ) : section === "account" ? (
            <AccountSettings user={me.data} />
          ) : section === "notifications" ? (
            <>
              <span className="workspace-eyebrow">Notifications</span>
              <h2 className="section-title">Workspace notifications</h2>
              <label className="workspace-consent-option is-selected">
                <input
                  type="checkbox"
                  checked={notifications}
                  onChange={event => {
                    setNotifications(event.target.checked);
                    setSaved(false);
                  }}
                  disabled={readOnly}
                />
                <span>
                  <strong>Email notifications</strong>
                  <small>Current value returned by the settings API.</small>
                </span>
              </label>
            </>
          ) : section === "data" ? (
            <>
              <span className="workspace-eyebrow">Retention</span>
              <h2 className="section-title">Data retention</h2>
              <div className="field workspace-field">
                <label htmlFor="retention-days">Retention days</label>
                <input
                  id="retention-days"
                  type="number"
                  min="1"
                  max="3650"
                  value={retention}
                  onChange={event => {
                    setRetention(event.target.value);
                    setSaved(false);
                  }}
                  disabled={readOnly}
                />
              </div>
              <p className="muted">
                Workspace export, reset, and deletion controls are not exposed
                by the current API, so no client-side fake controls are shown.
              </p>
            </>
          ) : (
            <>
              <span className="workspace-eyebrow">General</span>
              <h2 className="section-title">Workspace identity</h2>
              <div className="field workspace-field">
                <label htmlFor="workspace-name">Workspace name</label>
                <input
                  id="workspace-name"
                  value={name}
                  onChange={event => {
                    setName(event.target.value);
                    setSaved(false);
                  }}
                  disabled={readOnly}
                />
              </div>
            </>
          )}
          {["workspace", "notifications", "data"].includes(section) && (
            <div className="workspace-settings-actions">
              <span className={saved ? "workspace-save-success" : "muted"}>
                {saved
                  ? "Changes saved"
                  : readOnly
                    ? "Read only for your role"
                    : "Changes are not saved yet"}
              </span>
              {!readOnly && (
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    setSaved(false);
                    save.mutate();
                  }}
                  disabled={save.isPending}
                >
                  {save.isPending ? "Saving…" : "Save changes"}
                </button>
              )}
            </div>
          )}
          {save.isError && <InlineError message={errorMessage(save.error)} />}
        </section>
      </div>
    </div>
  );
}
function TeamInvite({ readOnly }: { readOnly: boolean }) {
  const clients = useQuery({
    queryKey: ["clients"],
    queryFn: () =>
      request<{ clients?: Array<Record<string, unknown>> }>("/api/v1/clients"),
    retry: 1,
  });
  const [clientId, setClientId] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const invite = useMutation({
    mutationFn: () =>
      request<{ invite?: Record<string, unknown>; demoLink?: string }>(
        `/api/v1/clients/${clientId}/invites`,
        { method: "POST", json: { email, role: "clientViewer" } }
      ),
    onSuccess: result =>
      setMessage(
        result.demoLink
          ? `Invitation created: ${result.demoLink}`
          : "Invitation created. The API will deliver the invite link."
      ),
  });
  return (
    <div className="workspace-inline-form">
      <span className="workspace-eyebrow">Invitations</span>
      <h2 className="section-title">Invite a client viewer</h2>
      <div className="field workspace-field">
        <label htmlFor="invite-client">Client</label>
        <select
          id="invite-client"
          value={clientId}
          onChange={event => setClientId(event.target.value)}
          disabled={readOnly}
        >
          <option value="">Choose client</option>
          {(clients.data?.clients || []).map(client => (
            <option key={String(client.id)} value={String(client.id)}>
              {String(client.name || client.id)}
            </option>
          ))}
        </select>
      </div>
      <div className="field workspace-field">
        <label htmlFor="invite-email">Email address</label>
        <input
          id="invite-email"
          type="email"
          value={email}
          onChange={event => setEmail(event.target.value)}
          disabled={readOnly}
          placeholder="client@example.com"
        />
      </div>
      <button
        className="btn btn-primary"
        type="button"
        onClick={() => invite.mutate()}
        disabled={readOnly || !clientId || !email || invite.isPending}
      >
        <UserPlus size={15} aria-hidden="true" />
        {invite.isPending ? "Sending…" : "Send invitation"}
      </button>
      {message && (
        <div className="workspace-success" role="status">
          <Check size={16} aria-hidden="true" />
          {message}
        </div>
      )}
      {invite.isError && <InlineError message={errorMessage(invite.error)} />}
    </div>
  );
}
function AccountSettings({ user }: { user?: MePayload }) {
  return (
    <div className="workspace-account-card">
      <div className="workspace-avatar">
        {(user?.user?.email || "O").slice(0, 1).toUpperCase()}
      </div>
      <div>
        <strong>{user?.user?.email || "Account email not returned"}</strong>
        <small>{roleLabel(user?.user?.role)}</small>
      </div>
    </div>
  );
}

export function AdminPage({ section = "overview" }: { section?: string }) {
  const endpoint = section === "overview" ? "system" : section;
  const config: Record<
    string,
    { key: string; title: string; description: string }
  > = {
    system: {
      key: "system",
      title: "System",
      description:
        "Queue depth, job runs, outbox, scanner mode, and film readiness from the admin API.",
    },
    rules: {
      key: "rules",
      title: "Rules",
      description: "Enable rules and edit severity, title, and wording.",
    },
    platforms: {
      key: "platforms",
      title: "Platforms",
      description: "Builder fingerprint records returned by the resource API.",
    },
    "vuln-data": {
      key: "vulnerabilities",
      title: "Vulnerability data",
      description: "Library advisories and their refresh timestamps.",
    },
    abuse: {
      key: "reports",
      title: "Abuse reports",
      description:
        "Verification failures, blocked origins, and submitted reports.",
    },
    "demo-apps": {
      key: "demoApps",
      title: "Demo apps",
      description:
        "Apply or reset each seeded demo issue through the real API.",
    },
    workspaces: {
      key: "workspaces",
      title: "Workspaces",
      description:
        "Workspace quotas and counts from the platform resource API.",
    },
    watermark: {
      key: "workspaces",
      title: "Watermark",
      description:
        "Edit watermark state per workspace through the platform API.",
    },
  };
  const meta = config[endpoint];
  const query = useQuery({
    queryKey: ["admin", endpoint],
    queryFn: () =>
      request<Record<string, unknown>>(`/api/v1/admin/${endpoint}`),
    retry: 1,
    enabled: Boolean(meta),
  });
  if (!meta)
    return (
      <div className="workspace-page">
        <SectionHeader
          eyebrow="Platform admin"
          title="Admin route unavailable"
          description="This route is not backed by a current platform resource endpoint."
        />
      </div>
    );
  if (query.isPending) return <ResourceSkeleton title={meta.title} />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const values = asArray<Record<string, unknown>>(query.data?.[meta.key]);
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Platform admin"
        title={meta.title}
        description={meta.description}
      />
      <div className="workspace-admin-layout">
        <nav className="workspace-settings-nav" aria-label="Admin sections">
          {Object.entries(config).map(([key, item]) => (
            <Link
              key={key}
              className={key === endpoint ? "is-active" : ""}
              to={key === "system" ? "/admin" : `/admin/${key}`}
            >
              {item.title}
            </Link>
          ))}
        </nav>
        <section className="workspace-admin-content">
          {endpoint === "system" ? (
            <AdminSystem
              data={query.data || {}}
              onRefresh={() => query.refetch()}
            />
          ) : endpoint === "rules" ? (
            <AdminRules rows={values} onChanged={() => query.refetch()} />
          ) : endpoint === "watermark" ? (
            <AdminWatermark rows={values} onChanged={() => query.refetch()} />
          ) : endpoint === "demo-apps" ? (
            <AdminDemoApps rows={values} onChanged={() => query.refetch()} />
          ) : values.length ? (
            <div className="workspace-table-card card">
              <table className="workspace-table">
                <thead>
                  <tr>
                    <th>Record</th>
                    <th>Value</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {values.map((row, index) => (
                    <tr key={String(row.id || row.workspaceId || index)}>
                      <td>
                        {String(
                          row.name ||
                            row.kind ||
                            row.library ||
                            row.origin ||
                            row.workspaceId ||
                            row.id ||
                            "Record"
                        )}
                      </td>
                      <td className="workspace-break-anywhere">
                        {JSON.stringify(row)}
                      </td>
                      <td>
                        {formatDate(
                          String(
                            row.updatedAt ||
                              row.fetchedAt ||
                              row.createdAt ||
                              ""
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="workspace-empty-state card">
              <h2>No records returned</h2>
              <p>The admin resource returned no records for this view.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
function AdminRules({
  rows,
  onChanged,
}: {
  rows: Array<Record<string, unknown>>;
  onChanged: () => void;
}) {
  return (
    <div className="workspace-admin-content">
      {rows.map(row => (
        <AdminRuleRow key={String(row.id)} row={row} onChanged={onChanged} />
      ))}
    </div>
  );
}
function AdminRuleRow({
  row,
  onChanged,
}: {
  row: Record<string, unknown>;
  onChanged: () => void;
}) {
  const [title, setTitle] = useState(String(row.title || ""));
  const [severity, setSeverity] = useState(String(row.severity || "Info"));
  const [enabled, setEnabled] = useState(Boolean(row.enabled));
  const update = useMutation({
    mutationFn: () =>
      request<unknown>(`/api/v1/admin/rules/${row.id}`, {
        method: "PATCH",
        json: { title, severity, enabled },
      }),
    onSuccess: onChanged,
  });
  return (
    <div className="card workspace-admin-row workspace-admin-editor">
      <div>
        <span className="workspace-eyebrow mono">{String(row.id)}</span>
        <input
          value={title}
          onChange={event => setTitle(event.target.value)}
          aria-label={`${row.id} title`}
        />
        <textarea
          value={String(row.explanationMd || "")}
          readOnly
          aria-label={`${row.id} wording`}
        />
        <div className="workspace-admin-edit-row">
          <select
            value={severity}
            onChange={event => setSeverity(event.target.value)}
            aria-label={`${row.id} severity`}
          >
            {["Critical", "High", "Medium", "Low", "Info"].map(value => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={event => setEnabled(event.target.checked)}
            />{" "}
            Enabled
          </label>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => update.mutate()}
            disabled={update.isPending}
          >
            {update.isPending ? "Saving…" : "Save rule"}
          </button>
        </div>
      </div>
    </div>
  );
}
function AdminDemoApps({
  rows,
  onChanged,
}: {
  rows: Array<Record<string, unknown>>;
  onChanged: () => void;
}) {
  return (
    <div className="workspace-admin-content">
      {rows.map(row => (
        <DemoIssueRow
          key={`${row.demoKey}:${row.issueKey}`}
          row={row}
          onChanged={onChanged}
        />
      ))}
    </div>
  );
}
function DemoIssueRow({
  row,
  onChanged,
}: {
  row: Record<string, unknown>;
  onChanged: () => void;
}) {
  const [enabled, setEnabled] = useState(Boolean(row.enabled));
  const mutation = useMutation({
    mutationFn: () =>
      request<unknown>(
        `/api/v1/admin/demo-apps/${row.demoKey}/${row.issueKey}`,
        { method: "PATCH", json: { enabled: !enabled } }
      ),
    onSuccess: () => {
      setEnabled(value => !value);
      onChanged();
    },
  });
  return (
    <div className="card workspace-admin-row">
      <div>
        <span className="workspace-eyebrow">{String(row.demoKey)}</span>
        <strong>
          {String(row.issueKey)} · {enabled ? "Enabled" : "Disabled"}
        </strong>
      </div>
      <button
        className="workspace-toggle"
        type="button"
        aria-label={`Toggle ${String(row.issueKey || row.name || "watermark")}`}
        aria-pressed={enabled}
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending}
      >
        {enabled ? (
          <ToggleRight size={28} aria-hidden="true" />
        ) : (
          <ToggleLeft size={28} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
function AdminWatermark({
  rows,
  onChanged,
}: {
  rows: Array<Record<string, unknown>>;
  onChanged: () => void;
}) {
  return (
    <div className="workspace-admin-content">
      {rows.map(row => (
        <WatermarkRow
          key={String(row.workspaceId)}
          row={row}
          onChanged={onChanged}
        />
      ))}
    </div>
  );
}
function WatermarkRow({
  row,
  onChanged,
}: {
  row: Record<string, unknown>;
  onChanged: () => void;
}) {
  const [enabled, setEnabled] = useState(Boolean(row.watermarkOn));
  const update = useMutation({
    mutationFn: () =>
      request<unknown>("/api/v1/admin/watermark", {
        method: "PATCH",
        json: { workspaceId: Number(row.workspaceId), watermarkOn: !enabled },
      }),
    onSuccess: () => {
      setEnabled(value => !value);
      onChanged();
    },
  });
  return (
    <div className="card workspace-admin-row">
      <div>
        <span className="workspace-eyebrow">
          Workspace {String(row.workspaceId)}
        </span>
        <strong>
          {String(row.name)} · {enabled ? "Watermark on" : "Watermark off"}
        </strong>
      </div>
      <button
        className="workspace-toggle"
        type="button"
        aria-label={`Toggle ${String(row.issueKey || row.name || "watermark")}`}
        aria-pressed={enabled}
        onClick={() => update.mutate()}
        disabled={update.isPending}
      >
        {enabled ? (
          <ToggleRight size={28} aria-hidden="true" />
        ) : (
          <ToggleLeft size={28} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

export function DesignSystemPage() {
  return <StyleGuide />;
}

export function AboutPage() {
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="About Kote"
        title="Ownership-first security checks"
        description="Kote checks only verified origins, records every request, redacts evidence, and gives builders practical next steps."
      />
      <div className="workspace-about-grid">
        <section className="workspace-section-block card">
          <span className="workspace-eyebrow">How it works</span>
          <h2 className="section-title">A clear boundary, an honest report</h2>
          <ol className="workspace-mini-steps">
            <li>
              <span>1</span>Verify control of the app origin
            </li>
            <li>
              <span>2</span>Scan with safe, read-only methods
            </li>
            <li>
              <span>3</span>Review evidence and fix guidance
            </li>
            <li>
              <span>4</span>Recheck and share a dated status
            </li>
          </ol>
        </section>
        <section className="workspace-section-block card">
          <span className="workspace-eyebrow">Credits</span>
          <h2 className="section-title">
            Designed and developed by mydesignnexus
          </h2>
          <p className="muted">
            Kote is a production-minded demo for teams shipping apps with AI
            builders. It does not say an app is secure; it reports what was
            checked and found.
          </p>
          <a
            className="workspace-inline-link"
            href="https://www.mydesignnexus.in/"
            target="_blank"
            rel="noreferrer"
          >
            Visit mydesignnexus.in <ExternalLink size={14} aria-hidden="true" />
          </a>
        </section>
      </div>
    </div>
  );
}
function ResourceSkeleton({ title }: { title: string }) {
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Workspace"
        title={title}
        description="Fetching the latest API response."
      />
      <div className="workspace-section-block card">
        <SkeletonBlock lines={8} />
      </div>
    </div>
  );
}
