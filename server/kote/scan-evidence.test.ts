/*!
 * Kote scan evidence contract tests · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 */
import { describe, expect, it } from "vitest";
import {
  buildScanEvidence,
  isSeededHistoryMetadata,
  isSeededHistoryScan,
  invalidatedScanRules,
  normalizeCheckedRules,
} from "./scan-evidence";

describe("scan evidence classification", () => {
  it("recognizes only the exact v1 seeded-history marker family", () => {
    expect(
      isSeededHistoryMetadata({
        seededHistory: true,
        demo: true,
        seedMarker: "seeded-history-v1",
      })
    ).toBe(true);
    expect(
      isSeededHistoryMetadata({
        seededHistory: true,
        demo: true,
        seedMarker: "seeded-history-v1-workspace-2",
      })
    ).toBe(true);
    expect(
      isSeededHistoryMetadata({
        seededHistory: true,
        demo: true,
        seedMarker: "seeded-history-v10",
      })
    ).toBe(false);
    expect(
      isSeededHistoryMetadata({
        seededHistory: true,
        demo: false,
        seedMarker: "seeded-history-v1",
      })
    ).toBe(false);
    expect(
      isSeededHistoryMetadata({
        seededHistory: true,
        seedMarker: "seeded-history-v1",
      })
    ).toBe(false);
  });

  it("classifies seeded rows as not executed and strips checked rules", () => {
    const scan = {
      consents: JSON.stringify({
        seededHistory: true,
        demo: true,
        seedMarker: "seeded-history-v1",
      }),
    };
    expect(isSeededHistoryScan(scan)).toBe(true);
    expect(buildScanEvidence(scan, ["KT-SEC-001"])).toEqual({
      origin: "seeded-history",
      executed: false,
      seededHistory: true,
      seedMarker: "seeded-history-v1",
      checkedRules: [],
    });
  });

  it("keeps actual checked rules for live scans and de-duplicates them", () => {
    const scan = {
      status: "completed",
      consents: JSON.stringify({ ownership: true, demo: true }),
    };
    expect(buildScanEvidence(scan, ["KT-HD-001", "KT-HD-001", 4, ""])).toEqual({
      origin: "live",
      executed: true,
      seededHistory: false,
      seedMarker: null,
      checkedRules: ["KT-HD-001"],
    });
    expect(normalizeCheckedRules(null)).toEqual([]);
    expect(
      buildScanEvidence({ status: "queued" }, ["KT-HD-001"])
    ).toMatchObject({ executed: false, checkedRules: [] });
    expect(
      buildScanEvidence({ status: "failed" }, ["KT-HD-001"])
    ).toMatchObject({ executed: false, checkedRules: [] });
  });

  it("withdraws only explicitly invalidated rule evidence without hiding other executed checks", () => {
    const scan = {
      status: "completed",
      consents: JSON.stringify({
        ownership: true,
        auditInvalidatedRules: ["KT-AC-002", "KT-AC-002", "not-a-rule", 3],
      }),
    };
    expect(invalidatedScanRules(scan)).toEqual(["KT-AC-002"]);
    expect(buildScanEvidence(scan, ["KT-AC-002", "KT-HD-001"])).toMatchObject({
      executed: true,
      checkedRules: ["KT-HD-001"],
      invalidatedRules: ["KT-AC-002"],
    });
    expect(invalidatedScanRules({ consents: "invalid JSON" })).toEqual([]);
    expect(invalidatedScanRules(null)).toEqual([]);
  });
});
