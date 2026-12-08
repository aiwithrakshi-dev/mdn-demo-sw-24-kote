/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { describe, expect, it } from "vitest";
import {
  canDeleteRuntimeFixture,
  runtimeRequestMetadataIssues,
} from "../scripts/two-account-recheck-audit";

describe("runtime audit fixture cleanup safety", () => {
  it("retains the fixture when a changed global demo issue has not been restored", () => {
    expect(canDeleteRuntimeFixture(true, false, true)).toBe(false);
    expect(canDeleteRuntimeFixture(false, false, true)).toBe(false);
  });

  it("retains the fixture if job cancellation cannot be confirmed", () => {
    expect(canDeleteRuntimeFixture(true, true, false)).toBe(false);
    expect(canDeleteRuntimeFixture(null, false, false)).toBe(false);
  });

  it("allows cleanup after a confirmed restore and cancellation", () => {
    expect(canDeleteRuntimeFixture(true, true, true)).toBe(true);
    expect(canDeleteRuntimeFixture(false, true, true)).toBe(true);
  });

  it("allows cleanup of a setup failure before any global issue was touched", () => {
    expect(canDeleteRuntimeFixture(null, false, true)).toBe(true);
  });
});

describe("runtime audit exact demo request metadata", () => {
  const origin = "http://127.0.0.1:3000";
  const base = `${origin}/demo-apps/chai-corner`;

  it("accepts the exact scope base with or without a trailing slash and its descendants", () => {
    expect(runtimeRequestMetadataIssues(base, origin)).toEqual([]);
    expect(runtimeRequestMetadataIssues(`${base}/`, origin)).toEqual([]);
    expect(
      runtimeRequestMetadataIssues(`${base}/api/orders/2`, origin)
    ).toEqual([]);
  });

  it("accepts only the known public Supabase projection on the exact demo table endpoint", () => {
    expect(
      runtimeRequestMetadataIssues(`${base}/api/orders?select=*`, origin)
    ).toEqual([]);
    expect(
      runtimeRequestMetadataIssues(`${base}/api/orders?select=%2A`, origin)
    ).toEqual([]);
  });

  it("rejects credentials, unexpected queries, duplicate projections and fragments", () => {
    for (const suffix of [
      "?token=private",
      "?select=*&password=private",
      "?select=*&select=*",
      "?select=email",
      "#private",
    ]) {
      expect(
        runtimeRequestMetadataIssues(`${base}/api/orders${suffix}`, origin)
          .length
      ).toBeGreaterThan(0);
    }
    expect(
      runtimeRequestMetadataIssues(`${base}/api/orders/2?select=*`, origin)
    ).toContain("unexpected-query");
    expect(
      runtimeRequestMetadataIssues(
        base.replace("127.0.0.1", "user:pass@127.0.0.1"),
        origin
      )
    ).toContain("userinfo");
  });

  it("rejects sibling paths, other origins, traversal and invalid URLs", () => {
    expect(
      runtimeRequestMetadataIssues(`${base}-other/api/orders`, origin)
    ).toContain("scope");
    expect(
      runtimeRequestMetadataIssues(base.replace(":3000", ":3001"), origin)
    ).toContain("origin");
    expect(
      runtimeRequestMetadataIssues(`${base}/../tutorly`, origin)
    ).toContain("scope");
    expect(runtimeRequestMetadataIssues("not a URL", origin)).toEqual([
      "invalid-url",
    ]);
  });
});
