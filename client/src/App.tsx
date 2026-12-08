/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "sonner";
import { APP_NAME } from "@shared/credits";
import ErrorBoundary from "./components/ErrorBoundary";
import Landing from "./pages/Landing";
const Workspace = lazy(() => import("./pages/Workspace"));
const Auth = lazy(() => import("./pages/Auth"));
const PublicPage = lazy(() => import("./pages/PublicPage"));
function RouteEffects() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = `${APP_NAME} — ${pathname === "/" ? "Check it. Fix it. Keep building." : pathname.startsWith("/app") ? "Your workspace" : pathname.startsWith("/login") ? "Sign in" : "Ownership-first security checks"}`;
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
export default function App() {
  useEffect(() => {
    if (localStorage.getItem("kt-theme") === "dark")
      document.documentElement.classList.add("dark");
  }, []);
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <RouteEffects />
        <Suspense
          fallback={
            <main className="landing-wrap public-content">
              <div
                className="loading-block"
                role="status"
                aria-label="Loading page"
              />
            </main>
          }
        >
          <Routes>
            <Route path="/" element={<Landing />} />
            {[
              "/login",
              "/signup",
              "/forgot-password",
              "/reset-password/:token",
              "/invite/:token",
            ].map(p => (
              <Route key={p} path={p} element={<Auth />} />
            ))}
            {["/app/apps/:id/*", "/app/scans/:id/*", "/app/findings/:id"].map(
              p => (
                <Route key={p} path={p} element={<Workspace />} />
              )
            )}
            <Route path="/app/*" element={<Workspace />} />
            <Route path="/admin/*" element={<Workspace />} />
            {[
              "/rules",
              "/scanner",
              "/guides",
              "/privacy",
              "/terms",
              "/checked/:slug",
              "/r/:token",
            ].map(p => (
              <Route key={p} path={p} element={<PublicPage />} />
            ))}
            <Route path="*" element={<PublicPage notFound />} />
          </Routes>
        </Suspense>
        <Toaster position="bottom-right" richColors closeButton />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
