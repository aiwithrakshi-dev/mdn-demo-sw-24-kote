/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { describe, expect, it } from "vitest";
import {
  buildScanEvidence,
  canConfirmFindingAbsent,
  normalizeCheckStates,
} from "./scan-evidence";

const first = "a".repeat(64);
const neighbour = "b".repeat(64);

describe("per-record absence confirmation", () => {
  it("requires the exact B-owned record denial fingerprint", () => {
    expect(
      canConfirmFindingAbsent("KT-AC-002", first, ["KT-AC-002"], [first])
    ).toBe(true);
    expect(
      canConfirmFindingAbsent("KT-AC-002", neighbour, ["KT-AC-002"], [first])
    ).toBe(false);
    expect(
      canConfirmFindingAbsent("KT-AC-002", first, ["KT-AC-002"], undefined)
    ).toBe(false);
    expect(canConfirmFindingAbsent("KT-AC-002", first, [], [first])).toBe(
      false
    );
  });
  it("retains the standard checked-rule boundary", () => {
    expect(
      canConfirmFindingAbsent("KT-HD-001", first, ["KT-HD-001"], undefined)
    ).toBe(true);
    expect(canConfirmFindingAbsent("KT-HD-001", first, [], [first])).toBe(
      false
    );
  });
});

describe("safe execution diagnostics", () => {
  it("keeps only recognized state/constant reason, never arbitrary values", () => {
    expect(
      normalizeCheckStates({
        "KT-AC-002": {
          status: "unresolved",
          reason: "B response had no known owner field metadata",
          credential: "do-not-retain",
        },
        "KT-HD-001": { status: "checked", reason: "password=do-not-retain" },
        invalid: { status: "checked", reason: "ignored" },
        "KT-HD-002": { status: "arbitrary", reason: "ignored" },
      })
    ).toEqual({
      "KT-AC-002": {
        status: "unresolved",
        reason: "B response had no known owner field metadata",
      },
      "KT-HD-001": { status: "checked", reason: "Diagnostic text withheld." },
    });
  });
  it("exposes completed live diagnostics but never seed or unfinished diagnostics", () => {
    const state = {
      "KT-AC-002": {
        status: "not-checked",
        reason: "two test accounts were not supplied",
      },
    };
    const metadata = { executionCheckStates: state };
    expect(
      buildScanEvidence({ status: "completed", consents: metadata }).checkStates
    ).toEqual(state);
    expect(
      buildScanEvidence({ status: "running", consents: metadata }).checkStates
    ).toBeUndefined();
    expect(
      buildScanEvidence({
        status: "completed",
        consents: {
          ...metadata,
          seededHistory: true,
          demo: true,
          seedMarker: "seeded-history-v1",
        },
      }).checkStates
    ).toBeUndefined();
  });
  it("does not advertise a withdrawn check state", () => {
    expect(
      buildScanEvidence({
        status: "completed",
        consents: {
          auditInvalidatedRules: ["KT-AC-002"],
          executionCheckStates: {
            "KT-AC-002": {
              status: "checked",
              reason: "B-owned record replay was denied or leaked",
            },
          },
        },
      }).checkStates
    ).toBeUndefined();
  });
});
