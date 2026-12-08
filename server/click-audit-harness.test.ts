/*! Kote click-audit harness contracts · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { describe, expect, it } from "vitest";
import {
  ROUTES,
  canResumeReport,
  expectedAuthorizationDenial,
  parseRouteFilter,
  redactText,
  resolveRoutes,
  selectRoutes,
  statusIsUnexpected,
  type FixtureRouteIds,
  type RoleName,
} from "../scripts/click-audit";

const fixture: FixtureRouteIds = {
  appIds: { chai: 41, tutorly: 42 },
  scanIds: { chai: 501, tutorly: 502 },
  findingIds: { chai: 901, tutorly: 902 },
  badgeSlugs: { chai: "qa-fixture-chai", tutorly: "qa-fixture-tutorly" },
};

const identity = {
  version: "1.0.0",
  buildFingerprint: "build-a",
  baseUrl: "http://127.0.0.1:3000",
  mode: "readonly" as const,
  roles: ["owner"] as RoleName[],
  routeFilter: [] as string[],
};

describe("click-audit harness safety contracts", () => {
  it("keeps the default inventory at all 47 routes and supports targeted IDs/paths", () => {
    expect(ROUTES).toHaveLength(47);
    expect(parseRouteFilter("P-07,/app/apps/1")).toEqual(["P-07", "/app/apps/1"]);
    expect(selectRoutes(["P-07", "/app/apps/1"]).map(route => route.id)).toEqual(["P-07", "A-03"]);
    expect(() => selectRoutes(["not-a-route"])).toThrow("Unknown audit route filter");
  });

  it("rewrites every full-mode seeded identifier to fixture-owned IDs", () => {
    const routes = resolveRoutes(ROUTES, "full", fixture);
    expect(routes.find(route => route.id === "P-07")?.path).toBe("/checked/qa-fixture-chai");
    expect(routes.find(route => route.id === "A-03")?.path).toBe("/app/apps/41");
    expect(routes.find(route => route.id === "A-07")?.path).toBe("/app/scans/501");
    expect(routes.find(route => route.id === "A-08")?.path).toBe("/app/scans/501/requests");
    expect(routes.find(route => route.id === "A-09")?.path).toBe("/app/findings/901");
    expect(routes.some(route => /(?:apps|scans|findings)\/1(?:\/|$)/.test(route.path))).toBe(false);
    expect(() => resolveRoutes(ROUTES, "full")).toThrow("fixture-owned route IDs");
  });

  it("allows only exact invalid-token and non-platform-admin authorization denials", () => {
    const tokenRoute = ROUTES.find(route => route.id === "P-08")!;
    const adminRoute = ROUTES.find(route => route.id === "M-01")!;
    expect(expectedAuthorizationDenial(401, tokenRoute, "owner")).toBe(true);
    expect(statusIsUnexpected(500, tokenRoute, "owner")).toBe(true);
    expect(expectedAuthorizationDenial(403, adminRoute, "owner", "/api/v1/admin/system")).toBe(true);
    expect(expectedAuthorizationDenial(403, adminRoute, "platformAdmin", "/api/v1/admin/system")).toBe(false);
    expect(expectedAuthorizationDenial(404, adminRoute, "owner", "/api/v1/admin/system")).toBe(false);
    expect(statusIsUnexpected(404, adminRoute, "owner", "/api/v1/admin/system")).toBe(true);
  });

  it("redacts credentials, token paths, bearer tokens, and emails from persisted evidence", () => {
    const safe = redactText("https://u@example.com/r/real-token?access_token=secret Bearer abc.def.ghi");
    expect(safe).not.toContain("example.com");
    expect(safe).not.toContain("real-token");
    expect(safe).not.toContain("secret");
    expect(safe).not.toContain("abc.def.ghi");
    expect(safe).toContain("[REDACTED]");
  });

  it("resumes only an identical read-only build identity and run selection", () => {
    const report = { schemaVersion: 2, ...identity };
    expect(canResumeReport(report, identity)).toBe(true);
    expect(canResumeReport({ ...report, buildFingerprint: "build-b" }, identity)).toBe(false);
    expect(canResumeReport({ ...report, mode: "full" }, identity)).toBe(false);
    expect(canResumeReport({ ...report, roles: ["admin"] }, identity)).toBe(false);
    expect(canResumeReport({ ...report, routeFilter: ["P-07"] }, identity)).toBe(false);
  });
});
