/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import "dotenv/config";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../server/db";
import { ensureKoteSchema, hashToken, newToken } from "../server/kote/db";
import * as resourceModule from "../server/kote/resources";

/**
 * Click-audit data is disposable, generated, and never a source of executed
 * scan or verification evidence. The helper deliberately never addresses the
 * seeded workspaces (1 and 2).
 */
export type ClickFixture = {
  fixtureId: string;
  prefix: string;
  password: string;
  baseUrl: string;
  workspaceId: number;
  isolationWorkspaceId: number;
  clientIds: { chai: number; tutorly: number };
  appIds: { chai: number; tutorly: number };
  scanIds: { chai: number; tutorly: number };
  findingIds: { chai: number; tutorly: number };
  badgeSlugs: { chai: string; tutorly: string };
  users: Record<
    "owner" | "admin" | "member" | "viewer" | "solo" | "platformAdmin",
    { id: number; email: string }
  >;
  sessionTokens: Record<string, string>;
};

type Row = Record<string, unknown>;
type TransactionExecutor = {
  execute(statement: ReturnType<typeof sql>): Promise<unknown>;
};
type ManagedEncryptSecret = (
  value: string,
  workspaceId: number,
  appId: number
) => { ciphertext: Buffer; iv: Buffer; authTag: Buffer };

const qaPassword = "QA-Click-Audit-2026!";
const fictionalChaiPassword = "Test@12345";
const syntheticSeedMarker = "seeded-history-v1";
const demoApps = {
  chai: {
    name: "QA Chai Corner Orders",
    key: "chai-corner",
    path: "/demo-apps/chai-corner",
  },
  tutorly: { name: "QA Tutorly", key: "tutorly", path: "/demo-apps/tutorly" },
} as const;

function numberValue(value: unknown): number {
  return Number(value ?? 0);
}

function rowsOf<T extends Row = Row>(result: unknown): T[] {
  if (Array.isArray(result))
    return (Array.isArray(result[0]) ? result[0] : result) as T[];
  if (
    result &&
    typeof result === "object" &&
    Array.isArray((result as { rows?: unknown[] }).rows)
  )
    return (result as { rows: T[] }).rows;
  return [];
}

function fixtureId(): string {
  return `${new Date()
    .toISOString()
    .replace(/[-:.TZ]/g, "")
    .slice(0, 14)}-${randomBytes(5).toString("hex")}`;
}

function getBaseUrl(): string {
  return (
    process.env.AUDIT_BASE_URL ??
    `http://127.0.0.1:${process.env.PORT ?? "3000"}`
  ).replace(/\/$/, "");
}

function qaEmail(prefix: string, role: string): string {
  return `${prefix}.${role}@click-audit.invalid`;
}

function managedEncryptSecret(): ManagedEncryptSecret {
  const helper = (
    resourceModule as unknown as {
      encryptSecret?: unknown;
    }
  ).encryptSecret;
  if (typeof helper !== "function")
    throw new Error(
      "MANAGED_ENCRYPT_SECRET_UNAVAILABLE: export encryptSecret from server/kote/resources.ts"
    );
  return helper as ManagedEncryptSecret;
}

function assertCiphertext(value: ReturnType<ManagedEncryptSecret>): void {
  if (
    !value ||
    !Buffer.isBuffer(value.ciphertext) ||
    !Buffer.isBuffer(value.iv) ||
    !Buffer.isBuffer(value.authTag)
  )
    throw new Error("MANAGED_ENCRYPT_SECRET_INVALID_RESULT");
}

/**
 * Exercise the managed encryptor before any schema preparation or fixture
 * write. The IDs are only associated-data preflight values; actual rows are
 * encrypted again with their transaction-local workspace/app IDs.
 */
function preflightEncryption(): void {
  const encrypted = managedEncryptSecret()(fictionalChaiPassword, 1, 1);
  assertCiphertext(encrypted);
}

async function insertAndGetTransactionId(
  tx: TransactionExecutor,
  statement: ReturnType<typeof sql>,
  errorCode: string
): Promise<number> {
  await tx.execute(statement);
  const idRows = rowsOf(await tx.execute(sql`SELECT LAST_INSERT_ID() AS id`));
  const id = numberValue(idRows[0]?.id);
  if (!id) throw new Error(errorCode);
  return id;
}

function idList(ids: number[]): ReturnType<typeof sql> {
  return sql.join(
    ids.map(id => sql`${id}`),
    sql`, `
  );
}

function assertFreshWorkspaceId(id: number, label: string): void {
  if (id <= 2)
    throw new Error(`QA_FIXTURE_${label}_COLLIDES_WITH_SEEDED_WORKSPACE`);
}

export async function createClickFixtures(
  options: { baseUrl?: string } = {}
): Promise<ClickFixture> {
  // This must happen before ensure*Schema: an unavailable managed key must
  // not leave even additive schema/data changes behind.
  preflightEncryption();

  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  await ensureKoteSchema();
  await resourceModule.ensureResourceSchema();

  const id = fixtureId();
  const prefix = `qa-click-${id}`;
  const baseUrl = (options.baseUrl ?? getBaseUrl()).replace(/\/$/, "");
  const passwordHash = await bcrypt.hash(qaPassword, 12);
  const encryptSecret = managedEncryptSecret();

  const created = await db.transaction(async tx => {
    const existingWorkspaces = rowsOf(
      await tx.execute(
        sql`SELECT id FROM kote_workspaces WHERE name LIKE ${`${prefix}%`} LIMIT 1`
      )
    );
    if (existingWorkspaces.length) throw new Error("FIXTURE_PREFIX_COLLISION");
    const existingUsers = rowsOf(
      await tx.execute(
        sql`SELECT id FROM kote_users WHERE email LIKE ${`${prefix}.%@click-audit.invalid`} LIMIT 1`
      )
    );
    if (existingUsers.length) throw new Error("FIXTURE_EMAIL_COLLISION");

    const workspaceId = await insertAndGetTransactionId(
      tx,
      sql`INSERT INTO kote_workspaces (name,plan,agency,watermark_on) VALUES (${`${prefix} Workspace`},'demo',true,true)`,
      "QA_FIXTURE_WORKSPACE_ID_MISSING"
    );
    const isolationWorkspaceId = await insertAndGetTransactionId(
      tx,
      sql`INSERT INTO kote_workspaces (name,plan,agency,watermark_on) VALUES (${`${prefix} Isolation`},'demo',false,true)`,
      "QA_FIXTURE_ISOLATION_WORKSPACE_ID_MISSING"
    );
    assertFreshWorkspaceId(workspaceId, "WORKSPACE");
    assertFreshWorkspaceId(isolationWorkspaceId, "ISOLATION_WORKSPACE");

    const roleRows: Array<
      [keyof ClickFixture["users"], string, string, string, number]
    > = [
      ["owner", "Owner", "owner", qaEmail(prefix, "owner"), workspaceId],
      ["admin", "Admin", "admin", qaEmail(prefix, "admin"), workspaceId],
      ["member", "Member", "member", qaEmail(prefix, "member"), workspaceId],
      [
        "viewer",
        "Client viewer",
        "clientViewer",
        qaEmail(prefix, "viewer"),
        workspaceId,
      ],
      [
        "solo",
        "Solo owner",
        "owner",
        qaEmail(prefix, "solo"),
        isolationWorkspaceId,
      ],
      [
        "platformAdmin",
        "Platform admin",
        "admin",
        qaEmail(prefix, "platform-admin"),
        workspaceId,
      ],
    ];
    const users = {} as ClickFixture["users"];
    for (const [key, name, role, email, memberWorkspaceId] of roleRows) {
      const userId = await insertAndGetTransactionId(
        tx,
        sql`INSERT INTO kote_users (email,name,password_hash,platform_role) VALUES (${email},${`${prefix} ${name}`},${passwordHash},${key === "platformAdmin" ? "platformAdmin" : "user"})`,
        "QA_FIXTURE_USER_ID_MISSING"
      );
      users[key] = { id: userId, email };
      await tx.execute(
        sql`INSERT INTO kote_memberships (workspace_id,user_id,role,client_id) VALUES (${memberWorkspaceId},${userId},${role},${null})`
      );
    }

    const chaiClientId = await insertAndGetTransactionId(
      tx,
      sql`INSERT INTO kote_clients (workspace_id,name,contact) VALUES (${workspaceId},${`${prefix} Chai Corner`},${qaEmail(prefix, "chai-client")})`,
      "QA_FIXTURE_CHAI_CLIENT_ID_MISSING"
    );
    const tutorlyClientId = await insertAndGetTransactionId(
      tx,
      sql`INSERT INTO kote_clients (workspace_id,name,contact) VALUES (${workspaceId},${`${prefix} Tutorly`},${qaEmail(prefix, "tutorly-client")})`,
      "QA_FIXTURE_TUTORLY_CLIENT_ID_MISSING"
    );
    await tx.execute(
      sql`UPDATE kote_memberships SET client_id=${chaiClientId} WHERE workspace_id=${workspaceId} AND user_id=${users.viewer.id}`
    );

    const chaiOrigin = `${baseUrl}${demoApps.chai.path}`;
    const tutorlyOrigin = `${baseUrl}${demoApps.tutorly.path}`;
    const chaiAppId = await insertAndGetTransactionId(
      tx,
      sql`INSERT INTO kote_apps (workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,risk_level,verified,demo_key) VALUES (${workspaceId},${chaiClientId},${demoApps.chai.name},${chaiOrigin},'/', 'other', 100, 'Critical', true, ${demoApps.chai.key})`,
      "QA_FIXTURE_CHAI_APP_ID_MISSING"
    );
    const tutorlyAppId = await insertAndGetTransactionId(
      tx,
      sql`INSERT INTO kote_apps (workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,risk_level,verified,demo_key) VALUES (${workspaceId},${tutorlyClientId},${demoApps.tutorly.name},${tutorlyOrigin},'/', 'other', 100, 'Medium', true, ${demoApps.tutorly.key})`,
      "QA_FIXTURE_TUTORLY_APP_ID_MISSING"
    );

    const scanIds = {} as ClickFixture["scanIds"];
    const findingIds = {} as ClickFixture["findingIds"];
    const badgeSlugs = {} as ClickFixture["badgeSlugs"];
    const syntheticConsents = JSON.stringify({
      auditFixture: true,
      fixtureId: id,
      syntheticFixture: true,
      executed: false,
      evidencePolicy: "never-executed",
      seededHistory: true,
      demo: true,
      seedMarker: syntheticSeedMarker,
    });
    for (const [key, appId, risk] of [
      ["chai", chaiAppId, "Critical"],
      ["tutorly", tutorlyAppId, "Medium"],
    ] as const) {
      const scanId = await insertAndGetTransactionId(
        tx,
        sql`INSERT INTO kote_scans (workspace_id,app_id,profile,consents,status,phase,started_at,finished_at,pages,requests,bytes) VALUES (${workspaceId},${appId},'standard',${syntheticConsents},'completed','report',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,0,0,0)`,
        `QA_FIXTURE_${key.toUpperCase()}_SCAN_ID_MISSING`
      );
      const fingerprint = hashToken(`${prefix}:${key}:finding`);
      const findingId = await insertAndGetTransactionId(
        tx,
        sql`INSERT INTO kote_findings (workspace_id,app_id,scan_id,rule_id,severity,confidence,fingerprint,location,evidence_redacted,status,first_seen_scan_id,last_seen_scan_id) VALUES (${workspaceId},${appId},${scanId},'KT-AUDIT-FIXTURE',${risk},100,${fingerprint},${JSON.stringify({ file: `qa/${key}/fixture.ts`, line: 1 })},${JSON.stringify({ source: "bounded click-audit fixture", syntheticFixture: true, executed: false, evidencePolicy: "never-executed" })},'open',${scanId},${scanId})`,
        `QA_FIXTURE_${key.toUpperCase()}_FINDING_ID_MISSING`
      );
      const badgeSlug = `qa-${id}-${key}`;
      await tx.execute(
        sql`INSERT INTO kote_badges (workspace_id,app_id,slug,state,last_rendered_at) VALUES (${workspaceId},${appId},${badgeSlug},'unknown',CURRENT_TIMESTAMP)`
      );
      await tx.execute(
        sql`UPDATE kote_apps SET last_scan_id=${scanId} WHERE id=${appId} AND workspace_id=${workspaceId}`
      );
      scanIds[key] = scanId;
      findingIds[key] = findingId;
      badgeSlugs[key] = badgeSlug;
    }

    // These rows intentionally render the verification route as populated, but
    // their metadata makes clear that no worker ever proved ownership.
    for (const [appId, appKey] of [
      [chaiAppId, "chai"],
      [tutorlyAppId, "tutorly"],
    ] as const) {
      const token = `kote-qa-${prefix}-${appKey}`;
      await tx.execute(
        sql`INSERT INTO kote_verifications (workspace_id,app_id,method,token_hash,token_hint,status,last_checked_at,expires_at,evidence) VALUES (${workspaceId},${appId},'file',${hashToken(token)},${`qa…${appKey}`},'verified',CURRENT_TIMESTAMP,DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 DAY),${JSON.stringify({ qaFixture: true, fixtureId: id, syntheticFixture: true, executed: false, workerProof: false, evidencePolicy: "never-executed", note: "Route-rendering fixture only; this does not confer ownership proof." })})`
      );
    }

    const chaiAccountA = encryptSecret(
      fictionalChaiPassword,
      workspaceId,
      chaiAppId
    );
    const chaiAccountB = encryptSecret(
      fictionalChaiPassword,
      workspaceId,
      chaiAppId
    );
    assertCiphertext(chaiAccountA);
    assertCiphertext(chaiAccountB);
    await tx.execute(
      sql`INSERT INTO kote_test_accounts (workspace_id,app_id,label,username,password_ciphertext,password_iv,password_auth_tag,delete_after) VALUES (${workspaceId},${chaiAppId},'A','asha@chai.demo',${chaiAccountA.ciphertext},${chaiAccountA.iv},${chaiAccountA.authTag},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY)),(${workspaceId},${chaiAppId},'B','ravi@chai.demo',${chaiAccountB.ciphertext},${chaiAccountB.iv},${chaiAccountB.authTag},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 DAY))`
    );

    const sessionTokens: Record<string, string> = {};
    for (const [role, user] of Object.entries(users)) {
      const token = newToken();
      sessionTokens[role] = token;
      await tx.execute(
        sql`INSERT INTO kote_sessions (user_id,workspace_id,token_hash,expires_at) VALUES (${user.id},${role === "solo" ? isolationWorkspaceId : workspaceId},${hashToken(token)},DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 12 HOUR))`
      );
    }

    return {
      workspaceId,
      isolationWorkspaceId,
      clientIds: { chai: chaiClientId, tutorly: tutorlyClientId },
      appIds: { chai: chaiAppId, tutorly: tutorlyAppId },
      scanIds,
      findingIds,
      badgeSlugs,
      users,
      sessionTokens,
    };
  });

  return {
    fixtureId: id,
    prefix,
    password: qaPassword,
    baseUrl,
    ...created,
  };
}

function validateCleanupScope(
  fixture: Pick<ClickFixture, "prefix" | "workspaceId" | "isolationWorkspaceId">
): number[] {
  const workspaceIds = [fixture.workspaceId, fixture.isolationWorkspaceId];
  if (
    !/^qa-click-\d{14}-[a-f0-9]{10}$/.test(fixture.prefix) ||
    workspaceIds.some(id => !Number.isInteger(id) || id <= 2) ||
    new Set(workspaceIds).size !== workspaceIds.length
  )
    throw new Error("Refusing cleanup: invalid generated fixture scope");
  return workspaceIds;
}

export async function cleanupClickFixtures(
  fixture: Pick<ClickFixture, "prefix" | "workspaceId" | "isolationWorkspaceId">
): Promise<void> {
  const workspaceIds = validateCleanupScope(fixture);
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  await db.transaction(async tx => {
    const workspacePlaceholders = idList(workspaceIds);
    const workspaceRows = rowsOf(
      await tx.execute(
        sql`SELECT id,name FROM kote_workspaces WHERE id IN (${workspacePlaceholders}) OR name LIKE ${`${fixture.prefix}%`}`
      )
    );
    const unexpectedWorkspace = workspaceRows.some(
      row =>
        !workspaceIds.includes(numberValue(row.id)) ||
        !String(row.name ?? "").startsWith(fixture.prefix)
    );
    if (unexpectedWorkspace)
      throw new Error(
        "Refusing cleanup: fixture prefix is not limited to requested workspace IDs"
      );

    const userRows = rowsOf(
      await tx.execute(
        sql`SELECT id FROM kote_users WHERE email LIKE ${`${fixture.prefix}.%@click-audit.invalid`}`
      )
    );
    const userIds = userRows
      .map(row => numberValue(row.id))
      .filter(id => id > 0);
    const userPlaceholders = userIds.length ? idList(userIds) : null;

    // Every predicate is constrained by the exact generated workspace IDs or
    // exact generated user prefix. Missing rows are normal after browser delete.
    await tx.execute(
      sql`DELETE FROM kote_share_links WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_alerts WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_monitors WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_badges WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_integrations WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_workspace_settings WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_job_runs WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_scan_requests WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_fixes WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_findings WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_scans WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_test_accounts WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_policy_exports WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_verifications WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_apps WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_clients WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_memberships WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_password_tokens WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_sessions WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_audit_log WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_jobs WHERE workspace_id IN (${workspacePlaceholders})`
    );
    await tx.execute(
      sql`DELETE FROM kote_outbox WHERE workspace_id IN (${workspacePlaceholders})`
    );

    if (userPlaceholders) {
      await tx.execute(
        sql`DELETE FROM kote_outbox WHERE user_id IN (${userPlaceholders})`
      );
      await tx.execute(
        sql`DELETE FROM kote_memberships WHERE user_id IN (${userPlaceholders})`
      );
      await tx.execute(
        sql`DELETE FROM kote_password_tokens WHERE user_id IN (${userPlaceholders})`
      );
      await tx.execute(
        sql`DELETE FROM kote_sessions WHERE user_id IN (${userPlaceholders})`
      );
      await tx.execute(
        sql`DELETE FROM kote_audit_log WHERE user_id IN (${userPlaceholders})`
      );
    }

    await tx.execute(
      sql`DELETE FROM kote_workspaces WHERE id IN (${workspacePlaceholders}) AND name LIKE ${`${fixture.prefix}%`}`
    );
    if (userPlaceholders)
      await tx.execute(
        sql`DELETE FROM kote_users WHERE id IN (${userPlaceholders}) AND email LIKE ${`${fixture.prefix}.%@click-audit.invalid`}`
      );
  });
}

if (process.argv[1]?.endsWith("click-fixtures.ts")) {
  const command = process.argv[2];
  if (command === "create") {
    if (process.env.CLICK_AUDIT_ALLOW_MUTATIONS !== "1")
      throw new Error(
        "Fixture creation is mutation mode; set CLICK_AUDIT_ALLOW_MUTATIONS=1 explicitly"
      );
    createClickFixtures()
      .then(value =>
        console.log(
          JSON.stringify(
            {
              fixtureId: value.fixtureId,
              prefix: value.prefix,
              baseUrl: value.baseUrl,
              workspaceIds: [value.workspaceId, value.isolationWorkspaceId],
              clientIds: value.clientIds,
              appIds: value.appIds,
              scanIds: value.scanIds,
              findingIds: value.findingIds,
              badgeSlugs: value.badgeSlugs,
              userCount: Object.keys(value.users).length,
              sessionCount: Object.keys(value.sessionTokens).length,
            },
            null,
            2
          )
        )
      )
      .catch(error => {
        console.error(error);
        process.exitCode = 1;
      });
  } else {
    console.error(
      "Usage: CLICK_AUDIT_ALLOW_MUTATIONS=1 pnpm tsx scripts/click-fixtures.ts create"
    );
    process.exitCode = 2;
  }
}
