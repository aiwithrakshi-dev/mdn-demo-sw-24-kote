/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { sql } from "drizzle-orm";
import { getDb } from "../server/db";
import {
  invalidatedScanRules,
  normalizeCheckedRules,
} from "../server/kote/scan-evidence";
import { mkdir, writeFile } from "node:fs/promises";

const WORKSPACE_ID = 1;
const APP_ID = 1;
const SCAN_ID = 60074;
const RULE_ID = "KT-AC-002";
const REASON_CODE = "B_RECORD_OWNERSHIP_NOT_ESTABLISHED";
const REASON =
  "Evidence withdrawn: this scanner version compared all records returned to account B without establishing which records belonged to B. Fresh authenticated reads were logged, but the reported match count is not valid B-owned proof. Run the repaired ownership-aware two-account check.";
type Row = Record<string, unknown>;
function rows(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return (Array.isArray(value[0]) ? value[0] : value) as Row[];
}
function object(value: unknown): Row {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Row;
  if (typeof value === "string") {
    try {
      return object(JSON.parse(value));
    } catch {
      return {};
    }
  }
  return {};
}
async function main() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  const result = await db.transaction(async tx => {
    const scan = rows(
      await tx.execute(
        sql`SELECT id,workspace_id,app_id,status,profile,consents,checked_rules FROM kote_scans WHERE id=${SCAN_ID} AND workspace_id=${WORKSPACE_ID} AND app_id=${APP_ID} FOR UPDATE`
      )
    )[0];
    if (!scan || scan.status !== "completed" || scan.profile !== "full")
      throw new Error("EXACT_AFFECTED_SCAN_NOT_FOUND");
    const requestRows = rows(
      await tx.execute(
        sql`SELECT purpose FROM kote_scan_requests WHERE scan_id=${SCAN_ID} AND workspace_id=${WORKSPACE_ID}`
      )
    );
    if (
      !requestRows.some(row =>
        /record B-owned GET|replay B-owned GET/.test(String(row.purpose))
      )
    )
      throw new Error("EXPECTED_AFFECTED_AUTHENTICATED_READS_MISSING");
    const findings = rows(
      await tx.execute(
        sql`SELECT id,evidence_redacted FROM kote_findings WHERE scan_id=${SCAN_ID} AND workspace_id=${WORKSPACE_ID} AND app_id=${APP_ID} AND rule_id=${RULE_ID} FOR UPDATE`
      )
    );
    const alreadyWithdrawn = invalidatedScanRules(scan).includes(RULE_ID);
    const metadata = object(scan.consents);
    metadata.auditInvalidatedRules = [
      ...new Set([...invalidatedScanRules(scan), RULE_ID]),
    ];
    metadata.auditInvalidationCode = REASON_CODE;
    const checked = normalizeCheckedRules(
      Array.isArray(scan.checked_rules)
        ? scan.checked_rules
        : typeof scan.checked_rules === "string"
          ? JSON.parse(scan.checked_rules)
          : []
    );
    await tx.execute(
      sql`UPDATE kote_scans SET consents=${JSON.stringify(metadata)},checked_rules=${JSON.stringify(checked.filter(rule => rule !== RULE_ID))} WHERE id=${SCAN_ID} AND workspace_id=${WORKSPACE_ID} AND app_id=${APP_ID}`
    );
    for (const finding of findings) {
      const evidence = object(finding.evidence_redacted);
      const matchedRecordCount = Array.isArray(evidence.matchedRecordIds)
        ? evidence.matchedRecordIds.length
        : Number(evidence.matchedRecordCount ?? 0);
      delete evidence.matchedRecordIds;
      evidence.matchedRecordCount = matchedRecordCount;
      evidence.invalidated = true;
      evidence.invalidationCode = REASON_CODE;
      evidence.explanation = REASON;
      await tx.execute(
        sql`UPDATE kote_findings SET status='falsePositive',status_reason=${REASON},evidence_redacted=${JSON.stringify(evidence)} WHERE id=${Number(finding.id)} AND scan_id=${SCAN_ID} AND workspace_id=${WORKSPACE_ID} AND app_id=${APP_ID} AND rule_id=${RULE_ID}`
      );
    }
    if (!alreadyWithdrawn)
      await tx.execute(
        sql`INSERT INTO kote_audit_log (workspace_id,action,resource,resource_id,meta) VALUES (${WORKSPACE_ID},'scan.evidence_withdrawn','scan',${SCAN_ID},${JSON.stringify({ appId: APP_ID, ruleId: RULE_ID, reasonCode: REASON_CODE, findingCount: findings.length })})`
      );
    return {
      scanId: SCAN_ID,
      workspaceId: WORKSPACE_ID,
      appId: APP_ID,
      ruleId: RULE_ID,
      reasonCode: REASON_CODE,
      findingIds: findings.map(row => Number(row.id)),
      checkedRuleWithdrawn: true,
      preservedScanHistory: true,
      alreadyWithdrawn,
    };
  });
  await mkdir("output/reports/integration-v4", { recursive: true });
  await writeFile(
    "output/reports/integration-v4/withdrawn-check.json",
    JSON.stringify(result, null, 2) + "\n"
  );
  console.log(JSON.stringify(result));
}
main()
  .then(() => process.exit(0))
  .catch(() => {
    console.error(
      "Evidence withdrawal failed; review exact scoped scan metadata."
    );
    process.exit(1);
  });
