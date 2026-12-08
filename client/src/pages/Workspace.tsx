/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { lazy, Suspense, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import WorkspaceOverview from "@/components/kote/WorkspaceOverview";
import { request, type MePayload } from "@/components/kote/WorkspaceData";
import WorkspaceShell from "@/components/kote/WorkspaceShell";
import { Credit, WhatsAppButton } from "@/components/kote/brand";
import "@/components/kote/workspace.css";

const AddAppPage = lazy(() =>
  import("@/components/kote/WorkspaceForms").then(({ AddAppPage }) => ({
    default: AddAppPage,
  }))
);
const ScanConfigPage = lazy(() =>
  import("@/components/kote/WorkspaceForms").then(({ ScanConfigPage }) => ({
    default: ScanConfigPage,
  }))
);
const VerifyAppPage = lazy(() =>
  import("@/components/kote/WorkspaceForms").then(({ VerifyAppPage }) => ({
    default: VerifyAppPage,
  }))
);
const AboutPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(({ AboutPage }) => ({
    default: AboutPage,
  }))
);
const AppDetailPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(({ AppDetailPage }) => ({
    default: AppDetailPage,
  }))
);
const AdminPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(({ AdminPage }) => ({
    default: AdminPage,
  }))
);
const ComparePage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(({ ComparePage }) => ({
    default: ComparePage,
  }))
);
const DesignSystemPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(
    ({ DesignSystemPage }) => ({ default: DesignSystemPage })
  )
);
const FindingDetailPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(
    ({ FindingDetailPage }) => ({ default: FindingDetailPage })
  )
);
const RequestsPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(({ RequestsPage }) => ({
    default: RequestsPage,
  }))
);
const ResourceListPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(
    ({ ResourceListPage }) => ({ default: ResourceListPage })
  )
);
const ScanReportPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(({ ScanReportPage }) => ({
    default: ScanReportPage,
  }))
);
const SettingsPage = lazy(() =>
  import("@/components/kote/WorkspaceResources").then(({ SettingsPage }) => ({
    default: SettingsPage,
  }))
);

function routeTitle(pathname: string) {
  if (pathname.startsWith("/admin")) return "Admin console";
  if (pathname.includes("/findings/")) return "Finding detail";
  if (pathname.includes("/scans/"))
    return pathname.endsWith("/requests") ? "Request log" : "Scan report";
  if (pathname.includes("/compare")) return "Compare scans";
  if (pathname.includes("/apps/new")) return "Register app";
  if (pathname.includes("/verify")) return "Verify ownership";
  if (pathname.includes("/scan")) return "New scan";
  if (pathname.includes("/settings")) return "Settings";
  if (pathname.includes("/findings")) return "Findings";
  if (pathname.includes("/fixes")) return "Fixes";
  if (pathname.includes("/monitors")) return "Monitors";
  if (pathname.includes("/alerts")) return "Alerts";
  if (pathname.includes("/clients")) return "Clients";
  if (pathname.includes("/activity")) return "Activity";
  if (pathname === "/app/design-system") return "Design system";
  if (pathname === "/app/about") return "About Kote";
  return "Apps";
}

function getAdminSection(pathname: string) {
  const segment = pathname.replace(/^\/admin\/?/, "").split("/")[0];
  return segment || "overview";
}

function getResource(
  pathname: string
):
  | "findings"
  | "fixes"
  | "monitors"
  | "alerts"
  | "clients"
  | "activity"
  | null {
  if (pathname === "/app/findings" || pathname === "/app/findings/")
    return "findings";
  if (pathname === "/app/fixes" || pathname === "/app/fixes/") return "fixes";
  if (pathname === "/app/monitors" || pathname === "/app/monitors/")
    return "monitors";
  if (pathname === "/app/alerts" || pathname === "/app/alerts/")
    return "alerts";
  if (pathname === "/app/clients" || pathname === "/app/clients/")
    return "clients";
  if (pathname === "/app/activity" || pathname === "/app/activity/")
    return "activity";
  return null;
}

export default function Workspace() {
  const location = useLocation();
  const auth = useQuery({
    queryKey: ["workspace-auth-guard"],
    queryFn: () => request<MePayload>("/api/v1/auth/me"),
    retry: false,
    staleTime: 60_000,
  });
  const pathname = location.pathname.replace(/\/$/, "") || "/";
  const title = useMemo(() => routeTitle(pathname), [pathname]);
  useEffect(() => {
    if (
      auth.isError &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/login"
    ) {
      window.location.assign(
        `/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`
      );
    }
  }, [auth.isError]);
  if (auth.isPending)
    return (
      <main className="workspace-auth-loading" aria-busy="true">
        <div
          className="workspace-section-block card"
          role="status"
          aria-live="polite"
        >
          <span className="workspace-eyebrow">Workspace</span>
          <h1 className="page-heading">Loading your workspace</h1>
          <div className="workspace-skeleton" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>
        <footer className="workspace-loading-credit">
          <Credit />
          <WhatsAppButton />
        </footer>
      </main>
    );
  if (auth.isError || !auth.data?.user) return null;
  let content: React.ReactNode;
  if (pathname.startsWith("/admin")) {
    content = <AdminPage section={getAdminSection(pathname)} />;
  } else if (pathname === "/app" || pathname === "") {
    content = <WorkspaceOverview />;
  } else if (pathname === "/app/apps/new") {
    content = <AddAppPage />;
  } else if (/^\/app\/apps\/[^/]+\/verify$/.test(pathname)) {
    content = <VerifyAppPage />;
  } else if (/^\/app\/apps\/[^/]+\/scan$/.test(pathname)) {
    content = <ScanConfigPage />;
  } else if (/^\/app\/apps\/[^/]+\/compare$/.test(pathname)) {
    content = <ComparePage />;
  } else if (/^\/app\/apps\/[^/]+$/.test(pathname)) {
    content = <AppDetailPage />;
  } else if (/^\/app\/scans\/[^/]+\/requests$/.test(pathname)) {
    content = <RequestsPage />;
  } else if (/^\/app\/scans\/[^/]+$/.test(pathname)) {
    content = <ScanReportPage />;
  } else if (/^\/app\/findings\/[^/]+$/.test(pathname)) {
    content = <FindingDetailPage />;
  } else if (
    pathname === "/app/settings" ||
    pathname.startsWith("/app/settings/")
  ) {
    const section = pathname.split("/")[3] || "workspace";
    content = <SettingsPage section={section} />;
  } else if (pathname === "/app/design-system") {
    content = <DesignSystemPage />;
  } else if (pathname === "/app/about") {
    content = <AboutPage />;
  } else {
    const resource = getResource(pathname);
    content = resource ? (
      <ResourceListPage kind={resource} />
    ) : (
      <WorkspaceNotFound />
    );
  }
  return (
    <WorkspaceShell title={title}>
      <Suspense fallback={<WorkspaceRouteLoading title={title} />}>
        {content}
      </Suspense>
    </WorkspaceShell>
  );
}

function WorkspaceRouteLoading({ title }: { title: string }) {
  return (
    <div
      className="workspace-section-block card"
      role="status"
      aria-live="polite"
    >
      <span className="workspace-eyebrow">Workspace</span>
      <h1 className="page-heading">Loading {title.toLowerCase()}</h1>
      <div className="workspace-skeleton" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

function WorkspaceNotFound() {
  return (
    <div className="workspace-not-found card">
      <span className="workspace-eyebrow">Workspace</span>
      <h1 className="page-heading">That workspace route is not available</h1>
      <p className="muted">
        The page may have moved, or your role may not have access to it. Return
        to the apps overview to continue.
      </p>
      <a className="btn btn-primary" href="/app">
        Go to apps
      </a>
    </div>
  );
}
