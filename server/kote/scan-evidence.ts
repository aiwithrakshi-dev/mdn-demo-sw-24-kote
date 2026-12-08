/*!
 * Kote scan evidence helpers · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { isDuplicateColumnError } from "./schema-errors";

const SEEDED_HISTORY_MARKER = /^seeded-history-v1(?:-workspace-[1-2])?$/;

export type ScanEvidenceOrigin = "live" | "seeded-history";

export type ScanEvidence = {
  origin: ScanEvidenceOrigin;
  executed: boolean;
  seededHistory: boolean;
  seedMarker: string | null;
  checkedRules: string[];
  invalidatedRules?: string[];
  checkStates?: Record<string, { status: string; reason: string }>;
};

type ObjectRow = Record<string, unknown>;

function objectValue(value: unknown): ObjectRow {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as ObjectRow;
  if (typeof value !== "string" || value.length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as ObjectRow)
      : {};
  } catch {
    return {};
  }
}

/** Return only rule IDs actually emitted by the live scanner. */
export function normalizeCheckStates(
  value: unknown
): Record<string, { status: string; reason: string }> {
  const allowedReasons = new Set([
    "two test accounts were not supplied",
    "no in-scope sign-in endpoint was discovered",
    "one or both test-account sign-ins failed",
    "authenticated sign-in identity was missing",
    "the two sign-ins resolved to the same identity",
    "no in-scope record endpoint was discovered",
    "no B-owned record had a known owner field",
    "B record GET was unavailable",
    "B response contained no record owned by authenticated B",
    "B response had no known owner field metadata",
    "A replay was unavailable and did not confirm access control",
    "A replay did not return a confirmable denial",
    "A successful replay did not prove denial or ownership isolation",
    "B-owned record replay was denied or leaked",
  ]);
  const result: Record<string, { status: string; reason: string }> = {};
  for (const [rule, raw] of Object.entries(objectValue(value))) {
    const state = objectValue(raw);
    if (
      !/^KT-[A-Z]+-\d{3}$/.test(rule) ||
      !["checked", "unresolved", "not-checked"].includes(String(state.status))
    )
      continue;
    result[rule] = {
      status: String(state.status),
      reason: allowedReasons.has(String(state.reason))
        ? String(state.reason)
        : "Diagnostic text withheld.",
    };
  }
  return result;
}

/** A checked neighbouring endpoint cannot confirm an unresolved record fixed. */
export function canConfirmFindingAbsent(
  ruleId: string,
  fingerprint: string,
  checkedRules: unknown,
  confirmedAbsentFingerprints: unknown
): boolean {
  if (!normalizeCheckedRules(checkedRules).includes(ruleId)) return false;
  if (ruleId !== "KT-AC-002") return true;
  return (
    /^[a-f0-9]{64}$/.test(fingerprint) &&
    Array.isArray(confirmedAbsentFingerprints) &&
    confirmedAbsentFingerprints.includes(fingerprint)
  );
}

export function normalizeCheckedRules(value: unknown): string[] {
  const input = Array.isArray(value) ? value : [];
  return [
    ...new Set(
      input.filter(
        (rule): rule is string => typeof rule === "string" && rule.length > 0
      )
    ),
  ];
}

/**
 * Seeded history is deliberately narrow: an arbitrary demo/seed flag is not
 * enough to hide data from a real scan. The JSON marker must be one of the
 * markers written by seed-history.ts for v1.
 */
export function isSeededHistoryMetadata(value: unknown): boolean {
  const metadata = objectValue(value);
  return (
    metadata.seededHistory === true &&
    metadata.demo === true &&
    typeof metadata.seedMarker === "string" &&
    SEEDED_HISTORY_MARKER.test(metadata.seedMarker)
  );
}

export function isSeededHistoryScan(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const row = value as ObjectRow;
  return isSeededHistoryMetadata(
    row.consents ?? row.scan_consents ?? row.scanConsents ?? row
  );
}

export function scanSeedMarker(value: unknown): string | null {
  const metadata = objectValue(
    value && typeof value === "object" && !Array.isArray(value)
      ? ((value as ObjectRow).consents ?? value)
      : value
  );
  return typeof metadata.seedMarker === "string" &&
    SEEDED_HISTORY_MARKER.test(metadata.seedMarker)
    ? metadata.seedMarker
    : null;
}

/** Server audit metadata withdraws a check without erasing its scan history. */
export function invalidatedScanRules(scan: unknown): string[] {
  if (!scan || typeof scan !== "object") return [];
  const row = scan as ObjectRow;
  const metadata = objectValue(row.consents ?? row.scan_consents ?? row);
  return normalizeCheckedRules(metadata.auditInvalidatedRules).filter(rule =>
    /^KT-[A-Z]+-\d{3}$/.test(rule)
  );
}

/** Shape consumed by API/resource/report layers to distinguish live evidence from fixtures. */
export function buildScanEvidence(
  scan: unknown,
  checkedRules: unknown = []
): ScanEvidence {
  const seededHistory = isSeededHistoryScan(scan);
  const completed =
    typeof scan === "object" &&
    scan !== null &&
    "status" in scan &&
    scan.status === "completed";
  const invalidatedRules = invalidatedScanRules(scan);
  const metadata = objectValue(
    typeof scan === "object" && scan !== null
      ? (scan as ObjectRow).consents
      : null
  );
  const checkStates = Object.fromEntries(
    Object.entries(normalizeCheckStates(metadata.executionCheckStates)).filter(
      ([rule]) => !invalidatedRules.includes(rule)
    )
  );
  return {
    origin: seededHistory ? "seeded-history" : "live",
    executed: !seededHistory && completed,
    seededHistory,
    seedMarker: seededHistory ? scanSeedMarker(scan) : null,
    checkedRules:
      seededHistory || !completed
        ? []
        : normalizeCheckedRules(checkedRules).filter(
            rule => !invalidatedRules.includes(rule)
          ),
    ...(invalidatedRules.length ? { invalidatedRules } : {}),
    ...(!seededHistory && completed && Object.keys(checkStates).length
      ? { checkStates }
      : {}),
  };
}

/** Add the evidence column without rewriting or backfilling seeded history. */
export async function ensureScanEvidenceSchema(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  try {
    await db.execute(
      sql.raw("ALTER TABLE kote_scans ADD COLUMN checked_rules JSON NULL")
    );
  } catch (error) {
    if (!isDuplicateColumnError(error)) throw error;
  }
}

export { SEEDED_HISTORY_MARKER };
