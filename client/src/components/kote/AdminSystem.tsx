/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { asArray, formatDate, request } from "./WorkspaceData";
import { QueryError } from "./WorkspaceShell";
type Row = Record<string, unknown>;
export function AdminSystem({
  data,
  onRefresh,
}: {
  data: Row;
  onRefresh: () => void;
}) {
  const outbox = useQuery({
    queryKey: ["admin-outbox"],
    queryFn: () => request<{ outbox?: Row[] }>("/admin/outbox"),
    retry: 1,
  });
  const jobs = asArray<Row>(data.jobs),
    runs = asArray<Row>(data.jobRuns),
    videos = asArray<Row>(data.videos);
  const timed = runs.filter(r => Number(r.duration_ms) > 0);
  const average = timed.length
    ? Math.round(
        timed.reduce((sum, r) => sum + Number(r.duration_ms), 0) / timed.length
      )
    : null;
  return (
    <div className="workspace-admin-content">
      <div className="workspace-kpi-grid">
        <Stat label="Queued jobs" value={Number(data.queueDepth || 0)} />
        <Stat label="Queued outbox" value={Number(data.outboxDepth || 0)} />
        <Stat label="Recent job runs" value={runs.length} />
        <Stat
          label="Average job duration"
          value={average === null ? "No measured run" : `${average} ms`}
        />
      </div>
      <p className="muted">
        The scanner is read-only. GitHub pull requests and email delivery are
        simulated. Film readiness below reflects actual sync flags, not file
        preparation.
      </p>
      <button
        className="btn btn-outline"
        onClick={() => {
          onRefresh();
          outbox.refetch();
        }}
      >
        <RefreshCw size={16} />
        Refresh system
      </button>
      <Data
        title="Queue jobs"
        rows={jobs}
        fields={[
          "id",
          "workspace_id",
          "kind",
          "status",
          "attempts",
          "run_after",
        ]}
      />
      <Data
        title="Job runs"
        rows={runs}
        fields={[
          "id",
          "job_id",
          "kind",
          "status",
          "duration_ms",
          "finished_at",
        ]}
      />
      <Data
        title="Video readiness"
        rows={videos.map(v => ({
          ...v,
          syncPassed: v.syncPassed ? "Passed" : "Not passed",
        }))}
        fields={["kind", "durationS", "syncPassed", "updatedAt"]}
      />
      {outbox.isError ? (
        <QueryError error={outbox.error} onRetry={() => outbox.refetch()} />
      ) : (
        <Data
          title="Simulated outbox"
          rows={outbox.data?.outbox || []}
          fields={["id", "kind", "status", "created_at", "sent_at"]}
        />
      )}
    </div>
  );
}
function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <section className="card workspace-section-block">
      <span className="workspace-eyebrow">{label}</span>
      <strong className="section-title">{value}</strong>
    </section>
  );
}
function Data({
  title,
  rows,
  fields,
}: {
  title: string;
  rows: Row[];
  fields: string[];
}) {
  return (
    <section className="card workspace-section-block">
      <h2 className="section-title">{title}</h2>
      {rows.length ? (
        <div className="workspace-table-card" role="region" aria-label={`${title} table`} tabIndex={0}>
          <table className="workspace-table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                {fields.map(field => (
                  <th key={field} scope="col">
                    {field.replace(/_/g, " ").replace(/([A-Z])/g, " $1")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={String(row.id || i)}>
                  {fields.map(field => (
                    <td key={field}>
                      {/(?:_at|At)$/.test(field)
                        ? formatDate(String(row[field] || ""))
                        : String(row[field] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No {title.toLowerCase()} are recorded yet.</p>
      )}
    </section>
  );
}
