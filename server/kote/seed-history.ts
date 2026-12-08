/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * Extended fictional demo history seeder. Never store customer rows, keys, or raw share tokens.
 */
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { hashToken } from "./db";
import { CREDIT } from "../../shared/credits";

const HISTORY_VERSION = "v1";
const MARKER_DEMO_KEY = "kote-demo-history";
const MARKER_ISSUE_KEY = `seeded-history-${HISTORY_VERSION}`;
const LOCK_NAME = `kote:${MARKER_DEMO_KEY}:${HISTORY_VERSION}`;

const WORKSPACES = [1, 2] as const;
const PIXELKATTE_WORKSPACE = 1;
const SOLO_WORKSPACE = 2;

const EXPECTED_APPS = [
  { workspaceId: 1, name: "Chai Corner Orders" },
  { workspaceId: 1, name: "Tutorly" },
  { workspaceId: 1, name: "Vastra Rentals" },
  { workspaceId: 1, name: "Hubli Hardware" },
  { workspaceId: 1, name: "Agency Portal" },
  { workspaceId: 1, name: "Invoice Desk" },
  { workspaceId: 1, name: "Workshop Booking" },
  { workspaceId: 1, name: "Portfolio CMS" },
  { workspaceId: 2, name: "Solo App" },
] as const;

const SCAN_DAYS = [89, 74, 59, 44, 29, 14] as const;
const SEVERITIES = ["Critical", "High", "Medium", "Low", "Info"] as const;
const FINDING_STATUSES = [
  "open",
  "fixed",
  "reopened",
  "acceptedRisk",
  "falsePositive",
] as const;

const FINDING_FIXTURES = [
  {
    ruleId: "KT-SEC-001",
    category: "Secrets",
    title: "Fictional service key marker in a browser bundle",
    maskedValue: "eyJh…9fQa",
  },
  {
    ruleId: "KT-SEC-002",
    category: "Secrets",
    title: "Fictional AI provider key marker in browser code",
    maskedValue: "sk_l…9fQa",
  },
  {
    ruleId: "KT-SB-001",
    category: "Supabase",
    title: "Fictional public table exposes personal-looking columns",
    maskedValue: "public…demo",
  },
  {
    ruleId: "KT-AC-001",
    category: "Access control",
    title: "Fictional admin route answered without a session",
    maskedValue: "route…demo",
  },
  {
    ruleId: "KT-EX-001",
    category: "Exposure",
    title: "Fictional source map is reachable",
    maskedValue: "map…demo",
  },
  {
    ruleId: "KT-HD-001",
    category: "Headers",
    title: "Fictional response is missing a security header",
    maskedValue: "header…demo",
  },
  {
    ruleId: "KT-DEP-001",
    category: "Dependencies",
    title: "Fictional dependency matches an advisory range",
    maskedValue: "dep…demo",
  },
] as const;

type SeedResult = {
  seeded: boolean;
  marker: string;
  workspaces: number[];
  apps: number;
  scans: number;
  findings: number;
  fixes: number;
  monitors: number;
  alerts: number;
  badges: number;
  shareLinks: number;
};

export type SeedDemoHistoryResult = SeedResult;

type SeedRow = Record<string, unknown>;

export type SeedHistoryExecutor = {
  execute(query: ReturnType<typeof sql>): Promise<unknown>;
};

export type SeedDemoHistoryOptions = {
  workspaceId?: number;
};

function rows<T extends SeedRow = SeedRow>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return (Array.isArray(result[0]) ? result[0] : result) as T[];
  }
  if (
    result &&
    typeof result === "object" &&
    Array.isArray((result as { rows?: unknown[] }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

function numberValue(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseJson(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function relativeDate(daysAgo: number) {
  return sql`DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${daysAgo} DAY)`;
}

function relativeFuture(daysFromNow: number) {
  return sql`DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ${daysFromNow} DAY)`;
}

function tuple(values: unknown[]) {
  return sql`(${sql.join(
    values.map(value => sql`${value}`),
    sql`,`
  )})`;
}

async function bulkInsert(
  executor: SeedHistoryExecutor,
  statement: string,
  valueRows: unknown[][]
): Promise<void> {
  if (valueRows.length === 0) return;
  await executor.execute(
    sql`${sql.raw(statement)} VALUES ${sql.join(
      valueRows.map(valueRow => tuple(valueRow)),
      sql`,`
    )}`
  );
}

function emptyResult(
  seeded = false,
  marker = `${MARKER_DEMO_KEY}:${MARKER_ISSUE_KEY}`
): SeedResult {
  return {
    seeded,
    marker,
    workspaces: [],
    apps: 0,
    scans: 0,
    findings: 0,
    fixes: 0,
    monitors: 0,
    alerts: 0,
    badges: 0,
    shareLinks: 0,
  };
}

function scanSeedKey(appId: number, daysAgo: number): string {
  return `history:${HISTORY_VERSION}:app:${appId}:days:${daysAgo}`;
}

function scanStatus(scanIndex: number): "completed" | "failed" | "cancelled" {
  if (scanIndex === 3) return "failed";
  if (scanIndex === 4) return "cancelled";
  return "completed";
}

function scanProfile(
  scanIndex: number
): "standard" | "supabase" | "two-account" | "full" {
  return [
    "standard",
    "supabase",
    "two-account",
    "full",
    "standard",
    "standard",
  ][scanIndex] as "standard" | "supabase" | "two-account" | "full";
}

function findingStatus(
  appIndex: number,
  scanIndex: number,
  fixtureIndex: number
) {
  return FINDING_STATUSES[
    (appIndex + scanIndex + fixtureIndex) % FINDING_STATUSES.length
  ];
}

function findingSeverity(
  appIndex: number,
  scanIndex: number,
  fixtureIndex: number
) {
  return SEVERITIES[
    (appIndex * 2 + scanIndex + fixtureIndex) % SEVERITIES.length
  ];
}

function fictionalEvidence(maskedValue: string, category: string) {
  return {
    fixture: true,
    demo: true,
    category,
    valueMasked: maskedValue,
    note: "Fictional seed evidence; customer values are never stored.",
  };
}

function fictionalLocation(appName: string, fixtureIndex: number) {
  return {
    file: `/demo-fixtures/${appName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.js`,
    line: 18 + fixtureIndex * 7,
    column: 4,
    scope: "fictional-demo-fixture",
  };
}

/**
 * Seed the extended fictional history after core, resource, and queue schemas and
 * seedKote are ready. The function is lazy: importing this module performs no DB call.
 */
export async function seedDemoHistory(
  options: SeedDemoHistoryOptions = {}
): Promise<SeedDemoHistoryResult> {
  const db = await getDb();
  if (!db) return emptyResult(false);
  return db.transaction(tx => seedDemoHistoryInTransaction(tx, options));
}

export async function seedDemoHistoryInTransaction(
  executor: SeedHistoryExecutor,
  options: SeedDemoHistoryOptions = {}
): Promise<SeedDemoHistoryResult> {
  const workspaces =
    options.workspaceId == null ? [...WORKSPACES] : [options.workspaceId];
  if (
    workspaces.some(workspaceId => !WORKSPACES.includes(workspaceId as 1 | 2))
  )
    throw new Error("SEED_HISTORY_WORKSPACE_UNSUPPORTED");
  const markerIssueKey =
    options.workspaceId == null
      ? MARKER_ISSUE_KEY
      : `${MARKER_ISSUE_KEY}-workspace-${options.workspaceId}`;
  const lockName =
    options.workspaceId == null
      ? LOCK_NAME
      : `${LOCK_NAME}:workspace:${options.workspaceId}`;

  {
    const lockRows = rows(
      await executor.execute(sql`SELECT GET_LOCK(${lockName},10) AS acquired`)
    );
    if (!numberValue(lockRows[0]?.acquired))
      throw new Error("SEED_HISTORY_LOCK_UNAVAILABLE");

    try {
      const markerRows = rows(
        await executor.execute(
          sql`SELECT id FROM kote_demo_issues WHERE demo_key=${MARKER_DEMO_KEY} AND issue_key=${markerIssueKey} LIMIT 1 FOR UPDATE`
        )
      );
      if (markerRows.length > 0)
        return emptyResult(false, `${MARKER_DEMO_KEY}:${markerIssueKey}`);

      const expectedApps = EXPECTED_APPS.filter(app =>
        workspaces.includes(app.workspaceId)
      );

      const expectedNames = sql.join(
        expectedApps.map(app => sql`${app.name}`),
        sql`,`
      );
      const appRows = rows<{
        id: number;
        workspace_id: number;
        name: string;
      }>(
        await executor.execute(
          sql`SELECT id,workspace_id,name FROM kote_apps WHERE workspace_id IN (${sql.join(
            workspaces.map(workspaceId => sql`${workspaceId}`),
            sql`,`
          )}) AND name IN (${expectedNames}) ORDER BY workspace_id,id`
        )
      );
      const apps = new Map(
        appRows.map(app => [
          `${Number(app.workspace_id)}:${String(app.name)}`,
          app,
        ])
      );
      const missingApps = expectedApps.filter(
        app => !apps.has(`${app.workspaceId}:${app.name}`)
      );
      if (missingApps.length > 0)
        throw new Error(
          `SEED_HISTORY_CORE_REQUIRED: missing ${missingApps
            .map(app => `${app.workspaceId}/${app.name}`)
            .join(",")}`
        );

      const appList = expectedApps.map(app => ({
        ...app,
        id: numberValue(apps.get(`${app.workspaceId}:${app.name}`)?.id),
      }));
      const nowMetadata = {
        seededHistory: true,
        demo: true,
        version: HISTORY_VERSION,
        seedMarker: markerIssueKey,
        credit: CREDIT.name,
      };

      const scanRows: unknown[][] = [];
      for (const app of appList) {
        for (let scanIndex = 0; scanIndex < SCAN_DAYS.length; scanIndex += 1) {
          const daysAgo = SCAN_DAYS[scanIndex];
          const status = scanStatus(scanIndex);
          const seedKey = scanSeedKey(app.id, daysAgo);
          const consents = JSON.stringify({
            ...nowMetadata,
            seedKey,
            supabase: scanIndex === 1 || scanIndex === 3,
            twoAccount: scanIndex === 2 || scanIndex === 3,
          });
          scanRows.push([
            app.workspaceId,
            app.id,
            scanProfile(scanIndex),
            consents,
            status,
            status === "completed" ? "report" : "history",
            relativeDate(daysAgo),
            relativeDate(Math.max(0, daysAgo - 1)),
            status === "failed"
              ? "Fictional historical failure; no live execution occurred."
              : status === "cancelled"
                ? "Fictional historical cancellation; no live execution occurred."
                : null,
            6 + (scanIndex % 3),
            18 + scanIndex * 3,
            24000 + scanIndex * 1800,
            relativeDate(daysAgo),
          ]);
        }
      }
      await bulkInsert(
        executor,
        "INSERT INTO kote_scans (workspace_id,app_id,profile,consents,status,phase,started_at,finished_at,error,pages,requests,bytes,created_at)",
        scanRows
      );

      const insertedScans = rows<{
        id: number;
        workspace_id: number;
        app_id: number;
        consents: unknown;
      }>(
        await executor.execute(
          sql`SELECT id,workspace_id,app_id,consents FROM kote_scans WHERE workspace_id IN (${sql.join(
            workspaces.map(workspaceId => sql`${workspaceId}`),
            sql`,`
          )}) AND JSON_EXTRACT(consents,'$.seededHistory')=true AND JSON_UNQUOTE(JSON_EXTRACT(consents,'$.seedMarker'))=${markerIssueKey} ORDER BY id`
        )
      );
      const scans = new Map<string, number>();
      for (const scan of insertedScans) {
        const seedKey = parseJson(scan.consents).seedKey;
        if (typeof seedKey === "string")
          scans.set(seedKey, numberValue(scan.id));
      }
      if (scans.size < scanRows.length)
        throw new Error("SEED_HISTORY_SCAN_INSERT_FAILED");

      const findingRows: unknown[][] = [];
      const findingReferences: Array<{
        fingerprint: string;
        appId: number;
        workspaceId: number;
        scanId: number;
        fixtureIndex: number;
      }> = [];
      for (let appIndex = 0; appIndex < appList.length; appIndex += 1) {
        const app = appList[appIndex];
        for (let scanIndex = 0; scanIndex < SCAN_DAYS.length; scanIndex += 1) {
          const daysAgo = SCAN_DAYS[scanIndex];
          const scanId = scans.get(scanSeedKey(app.id, daysAgo));
          if (!scanId) throw new Error("SEED_HISTORY_SCAN_REFERENCE_FAILED");
          for (
            let fixtureIndex = 0;
            fixtureIndex < FINDING_FIXTURES.length;
            fixtureIndex += 1
          ) {
            const fixture = FINDING_FIXTURES[fixtureIndex];
            const fingerprint = hashToken(
              `kote:${HISTORY_VERSION}:${app.id}:${fixture.ruleId}:${fixtureIndex}`
            );
            const status = findingStatus(appIndex, scanIndex, fixtureIndex);
            const severity = findingSeverity(appIndex, scanIndex, fixtureIndex);
            const reason =
              status === "acceptedRisk"
                ? "Fictional demo owner accepted this fixture for training."
                : status === "falsePositive"
                  ? "Fictional demo review marked this fixture as not applicable."
                  : status === "fixed"
                    ? "Fictional historical recheck recorded the fixture as fixed."
                    : null;
            findingRows.push([
              app.workspaceId,
              app.id,
              scanId,
              fixture.ruleId,
              severity,
              72 + ((appIndex + fixtureIndex) % 29),
              fingerprint,
              JSON.stringify(fictionalLocation(app.name, fixtureIndex)),
              JSON.stringify(
                fictionalEvidence(fixture.maskedValue, fixture.category)
              ),
              status,
              reason,
              status === "acceptedRisk" ? relativeFuture(21) : null,
              scanId,
              scanId,
              status === "fixed" ? scanId : null,
              relativeDate(daysAgo),
              relativeDate(Math.max(0, daysAgo - 1)),
            ]);
            findingReferences.push({
              fingerprint,
              appId: app.id,
              workspaceId: app.workspaceId,
              scanId,
              fixtureIndex,
            });
          }
        }
      }
      await bulkInsert(
        executor,
        "INSERT INTO kote_findings (workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,location,evidence_redacted,status,status_reason,accepted_until,first_seen_scan_id,last_seen_scan_id,fixed_scan_id,created_at,updated_at)",
        findingRows
      );

      const fixCandidates = findingReferences.slice(0, 5);
      const fixRowsFound = rows<{ id: number; fingerprint: string }>(
        await executor.execute(
          sql`SELECT id,fingerprint FROM kote_findings WHERE fingerprint IN (${sql.join(
            fixCandidates.map(candidate => sql`${candidate.fingerprint}`),
            sql`,`
          )}) ORDER BY id`
        )
      );
      const findingIds = new Map(
        fixRowsFound.map(row => [String(row.fingerprint), numberValue(row.id)])
      );
      const ownerRows = rows<{ id: number; workspace_id: number }>(
        await executor.execute(
          sql`SELECT user_id AS id,workspace_id FROM kote_memberships WHERE workspace_id IN (${sql.join(
            workspaces.map(workspaceId => sql`${workspaceId}`),
            sql`,`
          )}) AND role='owner'`
        )
      );
      const ownerByWorkspace = new Map<number, number>();
      for (const owner of ownerRows)
        ownerByWorkspace.set(
          numberValue(owner.workspace_id),
          numberValue(owner.id)
        );
      const fixKinds = [
        "prompt",
        "sql",
        "config",
        "patch",
        "pullRequest",
        "pullRequest",
      ];
      const fixRows: unknown[][] = [];
      for (let index = 0; index < fixKinds.length; index += 1) {
        const candidate = fixCandidates[index % fixCandidates.length];
        const findingId = findingIds.get(candidate.fingerprint);
        const createdBy = ownerByWorkspace.get(candidate.workspaceId);
        if (!findingId || !createdBy)
          throw new Error("SEED_HISTORY_FIX_REFERENCE_FAILED");
        const kind = fixKinds[index];
        const simulated = kind === "pullRequest";
        fixRows.push([
          candidate.workspaceId,
          findingId,
          kind,
          index % 2 === 0 ? "lovable" : "bolt",
          simulated
            ? `SIMULATED pull request for fictional fixture ${candidate.fingerprint.slice(0, 10)}. No repository or secret was accessed.`
            : `Fictional ${kind} remediation for a seeded fixture. Review before applying; no live customer data is included.`,
          createdBy,
          simulated,
          simulated ? "simulated" : "ready",
          relativeDate(8 - index),
        ]);
      }
      await bulkInsert(
        executor,
        "INSERT INTO kote_fixes (workspace_id,finding_id,kind,builder,content,created_by,simulated,result,created_at)",
        fixRows
      );

      const monitorRows: unknown[][] = [];
      for (let index = 0; index < appList.length; index += 1) {
        const app = appList[index];
        monitorRows.push([
          app.workspaceId,
          app.id,
          index % 2 === 0 ? "daily" : "weekly",
          index % 3 === 0 ? relativeDate(2) : relativeFuture(index + 1),
          JSON.stringify({
            headers: true,
            certificate: true,
            findings: true,
            demo: true,
          }),
          JSON.stringify({ inApp: true, email: false, demo: true }),
          true,
          relativeDate(35 - index),
          relativeDate(34 - index),
        ]);
      }
      await bulkInsert(
        executor,
        "INSERT INTO kote_monitors (workspace_id,app_id,cadence,next_run_at,checks,alert_channels,enabled,created_at,updated_at)",
        monitorRows
      );

      const alertRows: unknown[][] = [];
      for (let index = 0; index < appList.length; index += 1) {
        const app = appList[index];
        const kind = ["risk.changed", "finding.reopened", "monitor.stale"][
          index % 3
        ];
        alertRows.push([
          app.workspaceId,
          app.id,
          kind,
          JSON.stringify({
            demo: true,
            seededHistory: true,
            message: "Fictional historical alert; no live scan was triggered.",
            severity: SEVERITIES[index % SEVERITIES.length],
          }),
          index % 4 === 0 ? relativeDate(3) : null,
          relativeDate(10 + index),
        ]);
      }
      await bulkInsert(
        executor,
        "INSERT INTO kote_alerts (workspace_id,app_id,kind,payload,read_at,created_at)",
        alertRows
      );

      const badgeRows: unknown[][] = [];
      for (let index = 0; index < appList.length; index += 1) {
        const app = appList[index];
        badgeRows.push([
          app.workspaceId,
          app.id,
          `seeded-${HISTORY_VERSION}-app-${app.id}`,
          ["checked", "issues", "stale"][index % 3],
          relativeDate(index + 1),
          relativeDate(index + 1),
          relativeDate(index),
        ]);
      }
      await bulkInsert(
        executor,
        "INSERT IGNORE INTO kote_badges (workspace_id,app_id,slug,state,last_rendered_at,created_at,updated_at)",
        badgeRows
      );

      const shareRows: unknown[][] = [];
      const allShareTargets = [
        {
          workspaceId: 1,
          appId: 1,
          daysAgo: 8,
          expiresIn: 14,
          scope: "report",
        },
        { workspaceId: 1, appId: 2, daysAgo: 20, expiresIn: -2, scope: "scan" },
        { workspaceId: 2, appId: 9, daysAgo: 5, expiresIn: 7, scope: "app" },
        {
          workspaceId: 2,
          appId: 9,
          daysAgo: 45,
          expiresIn: -10,
          scope: "report",
        },
      ] as const;
      const shareTargets = allShareTargets.filter(share =>
        workspaces.includes(share.workspaceId)
      );
      for (const [index, share] of shareTargets.entries()) {
        const scanId = scans.get(
          scanSeedKey(share.appId, SCAN_DAYS[index % SCAN_DAYS.length])
        );
        const tokenMaterial = `kote-fictional-share:${HISTORY_VERSION}:${share.workspaceId}:${share.appId}:${index}`;
        shareRows.push([
          share.workspaceId,
          hashToken(tokenMaterial),
          share.scope,
          share.appId,
          share.scope === "app" ? null : (scanId ?? null),
          share.expiresIn >= 0
            ? relativeFuture(share.expiresIn)
            : relativeDate(Math.abs(share.expiresIn)),
          relativeDate(share.daysAgo),
        ]);
      }
      await bulkInsert(
        executor,
        "INSERT INTO kote_share_links (workspace_id,token_hash,scope,app_id,scan_id,expires_at,created_at)",
        shareRows
      );

      // Never replace a real scan or real risk decision. Seed history can fill only a null last_scan_id.
      for (const app of appList) {
        const latestSeedScanId = scans.get(
          scanSeedKey(app.id, SCAN_DAYS[SCAN_DAYS.length - 1])
        );
        if (latestSeedScanId) {
          await executor.execute(
            sql`UPDATE kote_apps SET last_scan_id=${latestSeedScanId} WHERE id=${app.id} AND workspace_id=${app.workspaceId} AND last_scan_id IS NULL`
          );
        }
      }

      await executor.execute(
        sql`INSERT INTO kote_demo_issues (demo_key,issue_key,enabled) VALUES (${MARKER_DEMO_KEY},${markerIssueKey},true)`
      );

      return {
        seeded: true,
        marker: `${MARKER_DEMO_KEY}:${markerIssueKey}`,
        workspaces: [...workspaces],
        apps: appList.length,
        scans: scanRows.length,
        findings: findingRows.length,
        fixes: fixRows.length,
        monitors: monitorRows.length,
        alerts: alertRows.length,
        badges: badgeRows.length,
        shareLinks: shareRows.length,
      };
    } finally {
      await executor.execute(sql`SELECT RELEASE_LOCK(${lockName})`);
    }
  }
}

/** Compatibility spelling for the bootstrap wiring task. */
export const exportseedDemoHistory = seedDemoHistory;
