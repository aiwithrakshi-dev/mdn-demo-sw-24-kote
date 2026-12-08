/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ExternalLink, Plus, RefreshCw, ScanLine } from "lucide-react";
import { Link } from "react-router-dom";
import { Severity } from "./brand";
import { formatDate, formatNumber, isOpenFindingStatus, request, severityLabel, type DashboardPayload, type AppRecord, type FindingRecord } from "./WorkspaceData";
import { QueryError, SectionHeader, SkeletonBlock } from "./WorkspaceShell";

function valueFromStats(stats: Record<string, unknown> | undefined, key: string) {
  const value = stats?.[key];
  return typeof value === "number" || typeof value === "string" ? value : "Not reported";
}

function appRisk(app: AppRecord) {
  return app.riskLevel || "Clear";
}

function groupApps(apps: AppRecord[]) {
  return apps.reduce<Record<string, AppRecord[]>>((groups, app) => {
    const risk = appRisk(app);
    groups[risk] = [...(groups[risk] || []), app];
    return groups;
  }, {});
}

function riskOrder(risk: string) {
  return ["Critical", "High", "Medium", "Low", "Info", "Clear"].indexOf(risk);
}

function findingCount(findings: FindingRecord[], severity: string) {
  return findings.filter((finding) => severityLabel(finding.severity) === severity && isOpenFindingStatus(finding.status)).length;
}

export default function WorkspaceOverview() {
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => request<DashboardPayload>("/api/v1/dashboard"),
    retry: 1,
  });

  if (dashboard.isPending) return <OverviewSkeleton />;
  if (dashboard.isError) return <QueryError error={dashboard.error} onRetry={() => dashboard.refetch()} />;

  const data = dashboard.data || {};
  const apps = Array.isArray(data.apps) ? data.apps : [];
  const findings = Array.isArray(data.findings) ? data.findings : [];
  const scans = Array.isArray(data.scans) ? data.scans : [];
  const activity = Array.isArray(data.activity) ? data.activity : [];
  const groups = groupApps(apps);
  const riskGroups = Object.entries(groups).sort(([left], [right]) => riskOrder(left) - riskOrder(right));
  const stats = data.stats;

  return <div className="workspace-page">
    <SectionHeader
      eyebrow="Workspace overview"
      title="Know what needs attention"
      description="A clear view of your registered apps, open findings, and the latest checks. Kote only reports what it actually checked."
      action={<Link className="btn btn-primary" to="/app/apps/new"><Plus size={16} aria-hidden="true" />Add an app</Link>}
    />

    <section className="workspace-kpi-grid" aria-label="Workspace summary">
      <Kpi label="Registered apps" value={valueFromStats(stats, "totalApps")} detail="Returned by the workspace API" tone="neutral" />
      <Kpi label="Open findings" value={valueFromStats(stats, "openFindings")} detail="Open and reopened" tone="attention" />
      <Kpi label="Critical and high" value={typeof stats?.criticalFindings === "number" && typeof stats?.highFindings === "number" ? stats.criticalFindings + stats.highFindings : "Not reported"} detail="Open issues only" tone="critical" />
      <Kpi label="Scans this month" value={valueFromStats(stats, "scansThisMonth")} detail="Returned by the workspace API" tone="neutral" />
    </section>

    <div className="workspace-overview-grid">
      <section className="workspace-section-block workspace-apps-section" aria-labelledby="apps-heading">
        <div className="workspace-section-title-row"><div><span className="workspace-eyebrow">Portfolio</span><h2 id="apps-heading" className="section-title">Apps by risk level</h2></div><Link className="workspace-inline-link" to="/app/apps/new">Add app <ArrowRight size={15} aria-hidden="true" /></Link></div>
        {apps.length === 0 ? <div className="workspace-empty-state"><div className="workspace-empty-mark"><ScanLine size={20} aria-hidden="true" /></div><h3>No apps registered yet</h3><p>Register an app you own, verify its origin, then run a read-only scan.</p><Link className="btn btn-primary" to="/app/apps/new">Register your first app</Link></div> : <div className="workspace-risk-groups">{riskGroups.map(([risk, records]) => <div className="workspace-risk-group" key={risk}><div className="workspace-risk-group-head"><Severity level={risk} /><span>{records.length} {records.length === 1 ? "app" : "apps"}</span></div><div className="workspace-app-list">{records.map((app) => <AppCard app={app} key={app.id} />)}</div></div>)}</div>}
      </section>

      <aside className="workspace-side-column">
        <section className="workspace-section-block" aria-labelledby="activity-heading"><div className="workspace-section-title-row"><div><span className="workspace-eyebrow">Workspace trail</span><h2 id="activity-heading" className="section-title">Recent activity</h2></div><Link className="workspace-icon-link" to="/app/activity" aria-label="Open all activity"><ArrowRight size={16} aria-hidden="true" /></Link></div>{activity.length === 0 ? <div className="workspace-empty-compact"><p>No activity has been recorded yet.</p><Link to="/app/apps/new">Start with an app <ArrowRight size={14} aria-hidden="true" /></Link></div> : <ol className="workspace-activity-list">{activity.slice(0, 6).map((entry, index) => <li key={String(entry.id || index)}><span className="workspace-activity-dot" aria-hidden="true" /><div><strong>{String(entry.label || entry.action || entry.event || "Workspace change")}</strong><small>{formatDate(String(entry.createdAt || entry.created_at || ""))}</small></div></li>)}</ol>}</section>
        <section className="workspace-section-block workspace-proof-card" aria-labelledby="proof-heading"><span className="workspace-eyebrow">What Kote checks</span><h2 id="proof-heading" className="section-title">Read-only by design</h2><p>Kote checks only verified origins and keeps evidence redacted. It never calls a found secret or writes to the app it scans.</p><Link className="workspace-inline-link" to="/scanner">Read the scanner rules <ExternalLink size={14} aria-hidden="true" /></Link></section>
      </aside>
    </div>
  </div>;
}

function Kpi({ label, value, detail, tone }: { label: string; value: string | number; detail: string; tone: "neutral" | "attention" | "critical" | "ok" }) {
  return <div className={`workspace-kpi workspace-kpi-${tone}`}><span className="workspace-kpi-label">{label}</span><strong>{formatNumber(value)}</strong><small>{detail}</small></div>;
}

function AppCard({ app }: { app: AppRecord }) {
  const verification = app.verification?.status || "Not checked";
  return <Link className="workspace-app-card" to={`/app/apps/${app.id}`}><div className="workspace-app-card-main"><span className="workspace-app-favicon" aria-hidden="true">{(app.name || "A").slice(0, 1).toUpperCase()}</span><div><h3>{app.name || "Unnamed app"}</h3><span className="mono workspace-app-origin">{app.origin || "Origin not provided"}</span></div></div><div className="workspace-app-card-meta"><span>{app.platform || "Platform not detected"}</span><span className={`workspace-verification workspace-verification-${verification.toLowerCase().replace(/\s+/g, "-")}`}><span aria-hidden="true" />{verification}</span></div><Severity level={app.riskLevel || "Clear"} /></Link>;
}

function OverviewSkeleton() {
  return <div className="workspace-page"><SectionHeader eyebrow="Workspace overview" title="Loading your workspace" description="Fetching the latest workspace data." /><div className="workspace-kpi-grid">{Array.from({ length: 4 }).map((_, index) => <div className="workspace-kpi workspace-skeleton-kpi" key={index}><SkeletonBlock lines={2} /></div>)}</div><div className="workspace-overview-grid"><div className="workspace-section-block"><SkeletonBlock lines={8} /></div><div className="workspace-side-column"><div className="workspace-section-block"><SkeletonBlock lines={5} /></div><div className="workspace-section-block"><SkeletonBlock lines={4} /></div></div></div></div>;
}
