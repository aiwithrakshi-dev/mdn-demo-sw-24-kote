/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { getDb } from "../db";

export type Row = Record<string, unknown>;

export function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function redactSecret(value: string): { display: string; hash: string } {
  const hash = hashToken(value);
  if (value.length <= 8)
    return { display: `${value.slice(0, 2)}…${value.slice(-2)}`, hash };
  return { display: `${value.slice(0, 4)}…${value.slice(-4)}`, hash };
}

function rows<T extends Row>(result: unknown): T[] {
  if (Array.isArray(result)) {
    if (Array.isArray(result[0])) return result[0] as T[];
    return result as T[];
  }
  if (
    result &&
    typeof result === "object" &&
    Array.isArray((result as { rows?: unknown[] }).rows)
  )
    return (result as { rows: T[] }).rows;
  return [];
}

export async function query<T extends Row = Row>(
  queryText: ReturnType<typeof sql>
): Promise<T[]> {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return rows<T>(await db.execute(queryText));
}

export async function execute(
  queryText: ReturnType<typeof sql>
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  await db.execute(queryText);
}

export async function ensureKoteSchema(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS kote_users (id INT AUTO_INCREMENT PRIMARY KEY,email VARCHAR(320) NOT NULL UNIQUE,name VARCHAR(160) NOT NULL,password_hash VARCHAR(255) NOT NULL,platform_role VARCHAR(30) NOT NULL DEFAULT 'user',theme VARCHAR(16) NOT NULL DEFAULT 'light',failed_logins INT NOT NULL DEFAULT 0,locked_until TIMESTAMP NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_workspaces (id INT AUTO_INCREMENT PRIMARY KEY,name VARCHAR(200) NOT NULL,plan VARCHAR(40) NOT NULL DEFAULT 'demo',agency BOOLEAN NOT NULL DEFAULT false,watermark_on BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_memberships (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,user_id INT NOT NULL,role VARCHAR(20) NOT NULL,client_id INT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE KEY kote_membership_uq (workspace_id,user_id),KEY kote_membership_workspace_idx (workspace_id))`,
    `CREATE TABLE IF NOT EXISTS kote_sessions (id INT AUTO_INCREMENT PRIMARY KEY,user_id INT NOT NULL,token_hash CHAR(64) NOT NULL UNIQUE,expires_at TIMESTAMP NOT NULL,step_up_until TIMESTAMP NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_password_tokens (id INT AUTO_INCREMENT PRIMARY KEY,user_id INT NOT NULL,kind VARCHAR(12) NOT NULL,token_hash CHAR(64) NOT NULL UNIQUE,expires_at TIMESTAMP NOT NULL,used_at TIMESTAMP NULL,workspace_id INT NULL,email VARCHAR(320) NULL)`,
    `CREATE TABLE IF NOT EXISTS kote_clients (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,name VARCHAR(200) NOT NULL,contact VARCHAR(320) NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,KEY kote_clients_workspace_idx (workspace_id))`,
    `CREATE TABLE IF NOT EXISTS kote_apps (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,client_id INT NULL,name VARCHAR(200) NOT NULL,origin VARCHAR(2048) NOT NULL,scope_path VARCHAR(1024) NOT NULL DEFAULT '/',platform VARCHAR(40) NOT NULL DEFAULT 'other',platform_confidence INT NOT NULL DEFAULT 0,repo_url VARCHAR(2048) NULL,tags JSON NULL,risk_level VARCHAR(20) NOT NULL DEFAULT 'Clear',last_scan_id INT NULL,verified BOOLEAN NOT NULL DEFAULT false,demo_key VARCHAR(80) NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,KEY kote_apps_workspace_idx (workspace_id))`,
    `CREATE TABLE IF NOT EXISTS kote_verifications (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,app_id INT NOT NULL UNIQUE,method VARCHAR(10) NOT NULL,token_hash CHAR(64) NOT NULL,token_hint VARCHAR(32) NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'pending',last_checked_at TIMESTAMP NULL,expires_at TIMESTAMP NULL,evidence JSON NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_scans (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,app_id INT NOT NULL,profile VARCHAR(20) NOT NULL,consents JSON NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'queued',phase VARCHAR(40) NOT NULL DEFAULT 'verify',started_at TIMESTAMP NULL,finished_at TIMESTAMP NULL,pages INT NOT NULL DEFAULT 0,requests INT NOT NULL DEFAULT 0,bytes INT NOT NULL DEFAULT 0,error TEXT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,KEY kote_scans_workspace_idx (workspace_id))`,
    `CREATE TABLE IF NOT EXISTS kote_scan_requests (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,scan_id INT NOT NULL,method VARCHAR(10) NOT NULL,url VARCHAR(2048) NOT NULL,purpose VARCHAR(160) NOT NULL,status_code INT NULL,bytes INT NOT NULL DEFAULT 0,duration_ms INT NOT NULL DEFAULT 0,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,KEY kote_scan_requests_scan_idx (scan_id))`,
    `CREATE TABLE IF NOT EXISTS kote_findings (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,app_id INT NOT NULL,scan_id INT NOT NULL,rule_id VARCHAR(40) NOT NULL,severity VARCHAR(20) NOT NULL,confidence INT NOT NULL DEFAULT 100,fingerprint CHAR(64) NOT NULL,location JSON NOT NULL,evidence_redacted JSON NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'open',status_reason TEXT NULL,accepted_until TIMESTAMP NULL,first_seen_scan_id INT NOT NULL,last_seen_scan_id INT NOT NULL,fixed_scan_id INT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,UNIQUE KEY kote_finding_scan_fp_uq (scan_id,fingerprint),KEY kote_findings_workspace_idx (workspace_id))`,
    `CREATE TABLE IF NOT EXISTS kote_rules (id VARCHAR(40) PRIMARY KEY,category VARCHAR(60) NOT NULL,severity VARCHAR(20) NOT NULL,confidence INT NOT NULL DEFAULT 100,owasp VARCHAR(40) NOT NULL,title VARCHAR(200) NOT NULL,explanation_md TEXT NOT NULL,references_json JSON NULL,fix_templates JSON NULL,enabled BOOLEAN NOT NULL DEFAULT true)`,
    `CREATE TABLE IF NOT EXISTS kote_fixes (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,finding_id INT NOT NULL,kind VARCHAR(30) NOT NULL,builder VARCHAR(40) NULL,content MEDIUMTEXT NOT NULL,created_by INT NOT NULL,simulated BOOLEAN NOT NULL DEFAULT false,result VARCHAR(40) NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_monitors (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,app_id INT NOT NULL,cadence VARCHAR(10) NOT NULL,next_run_at TIMESTAMP NULL,checks JSON NULL,alert_channels JSON NULL,enabled BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_alerts (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,app_id INT NOT NULL,kind VARCHAR(60) NOT NULL,payload JSON NOT NULL,read_at TIMESTAMP NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_share_links (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NOT NULL,token_hash CHAR(64) NOT NULL UNIQUE,scope VARCHAR(20) NOT NULL,app_id INT NULL,scan_id INT NULL,expires_at TIMESTAMP NOT NULL,revoked_at TIMESTAMP NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_jobs (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NULL,kind VARCHAR(40) NOT NULL,payload JSON NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'queued',attempts INT NOT NULL DEFAULT 0,run_after TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,locked_at TIMESTAMP NULL,finished_at TIMESTAMP NULL,error TEXT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,KEY kote_jobs_status_idx (status,run_after))`,
    `CREATE TABLE IF NOT EXISTS kote_audit_log (id INT AUTO_INCREMENT PRIMARY KEY,workspace_id INT NULL,user_id INT NULL,action VARCHAR(80) NOT NULL,resource VARCHAR(80) NULL,resource_id INT NULL,meta JSON NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS kote_demo_issues (id INT AUTO_INCREMENT PRIMARY KEY,demo_key VARCHAR(80) NOT NULL,issue_key VARCHAR(80) NOT NULL,enabled BOOLEAN NOT NULL DEFAULT true,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,UNIQUE KEY kote_demo_issue_uq (demo_key,issue_key))`,
  ];
  for (const statement of statements) await db.execute(sql.raw(statement));
}

const accounts = [
  ["owner@pixelkatte.demo", "Pixelkatte Owner", "owner", 1],
  ["admin@pixelkatte.demo", "Pixelkatte Admin", "admin", 1],
  ["member@pixelkatte.demo", "Pixelkatte Member", "member", 1],
  ["client@chaicorner.demo", "Chai Corner Client", "clientViewer", 1],
  ["owner@solo.demo", "Solo Owner", "owner", 2],
  ["admin@kote.demo", "Kote Platform Admin", "platformAdmin", 1],
] as const;

export async function seedKote(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const passwordHash = await bcrypt.hash("Demo@12345", 12);
  const demoPort = Number(process.env.PORT || "3000");
  const chaiOrigin = `http://127.0.0.1:${demoPort}`;
  const tutorlyOrigin = `http://127.0.0.1:${demoPort}`;
  await db.execute(
    sql`INSERT IGNORE INTO kote_workspaces (id,name,plan,agency,watermark_on) VALUES (1,'Pixelkatte Studio','demo',true,true),(2,'Solo Maker','demo',false,true)`
  );
  for (const [email, name, role, workspaceId] of accounts) {
    const platformRole = role === "platformAdmin" ? "platformAdmin" : "user";
    await db.execute(
      sql`INSERT IGNORE INTO kote_users (email,name,password_hash,platform_role) VALUES (${email},${name},${passwordHash},${platformRole})`
    );
    const userRows = await query<{ id: number }>(
      sql`SELECT id FROM kote_users WHERE email=${email} LIMIT 1`
    );
    if (userRows[0])
      await db.execute(
        sql`INSERT IGNORE INTO kote_memberships (workspace_id,user_id,role,client_id) VALUES (${workspaceId},${userRows[0].id},${role === "platformAdmin" ? "admin" : role},${role === "clientViewer" ? 1 : null})`
      );
  }
  await db.execute(
    sql`INSERT IGNORE INTO kote_clients (id,workspace_id,name,contact) VALUES (1,1,'Chai Corner','owner@chaicorner.demo'),(2,1,'Tutorly','owner@tutorly.demo'),(3,1,'Vastra Rentals','owner@vastra.demo'),(4,1,'Hubli Hardware','owner@hubli.demo')`
  );
  await db.execute(
    sql`INSERT IGNORE INTO kote_apps (id,workspace_id,client_id,name,origin,scope_path,platform,platform_confidence,risk_level,verified,demo_key) VALUES (1,1,1,'Chai Corner Orders',${chaiOrigin},'/demo-apps/chai-corner','lovable',96,'Critical',true,'chai-corner'),(2,1,2,'Tutorly',${tutorlyOrigin},'/demo-apps/tutorly','bolt',88,'Medium',true,'tutorly'),(3,1,3,'Vastra Rentals','https://vastra-rentals.demo','/','replit',70,'Clear',false,NULL),(4,1,4,'Hubli Hardware','https://hubli-hardware.demo','/','v0',70,'High',false,NULL),(5,1,NULL,'Agency Portal','https://agency-portal.demo','/','lovable',70,'Low',false,NULL),(6,1,NULL,'Invoice Desk','https://invoice-desk.demo','/','other',60,'Clear',false,NULL),(7,1,NULL,'Workshop Booking','https://workshop-booking.demo','/','bolt',60,'Info',false,NULL),(8,1,NULL,'Portfolio CMS','https://portfolio-cms.demo','/','v0',60,'Clear',false,NULL),(9,2,NULL,'Solo App','https://solo-app.demo','/','other',55,'Clear',false,NULL)`
  );
  await db.execute(
    sql`INSERT IGNORE INTO kote_verifications (workspace_id,app_id,method,token_hash,token_hint,status,last_checked_at,expires_at,evidence) VALUES (1,1,'file',${hashToken("kote-demo-chai-corner")},'kote…orner','verified',CURRENT_TIMESTAMP,DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 DAY),JSON_OBJECT('demo',true)),(1,2,'file',${hashToken("kote-demo-tutorly")},'kote…torly','verified',CURRENT_TIMESTAMP,DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 30 DAY),JSON_OBJECT('demo',true))`
  );
  for (const issue of [
    "secret",
    "supabase",
    "access",
    "sourceMap",
    "headers",
    "dependency",
    "ownership",
    "idor",
  ])
    await db.execute(
      sql`INSERT IGNORE INTO kote_demo_issues (demo_key,issue_key,enabled) VALUES ('chai-corner',${issue},true)`
    );
  for (const issue of ["sourceMap", "ownership", "idor"])
    await db.execute(
      sql`INSERT IGNORE INTO kote_demo_issues (demo_key,issue_key,enabled) VALUES ('tutorly',${issue},true)`
    );
  await seedRules();
}

async function seedRules(): Promise<void> {
  const rules = [
    [
      "KT-SEC-001",
      "Secrets",
      "Critical",
      "Public service-role key in browser bundle",
      "A full-access service key was found in JavaScript that visitors can download.",
      "A07 Authentication Failures",
    ],
    [
      "KT-SEC-002",
      "Secrets",
      "High",
      "AI provider key in browser bundle",
      "An AI provider key was found in browser code and should be rotated before moving server-side.",
      "A07 Authentication Failures",
    ],
    [
      "KT-SB-001",
      "Supabase",
      "Critical",
      "Personal data readable with public key",
      "The public client can read a table containing personal-looking columns.",
      "A01 Broken Access Control",
    ],
    [
      "KT-AC-001",
      "Access control",
      "High",
      "Admin endpoint answers without login",
      "An administrative endpoint returned data without an authenticated session.",
      "A01 Broken Access Control",
    ],
    [
      "KT-EX-001",
      "Exposure",
      "Medium",
      "Public source map",
      "A source map exposes original source paths and code to visitors.",
      "A02 Security Misconfiguration",
    ],
    [
      "KT-HD-001",
      "Headers",
      "Medium",
      "Missing Content-Security-Policy",
      "The response does not define a Content-Security-Policy header.",
      "A02 Security Misconfiguration",
    ],
    [
      "KT-DEP-001",
      "Dependencies",
      "Medium",
      "jQuery 3.4.1 dependency advisory",
      "The bundled jQuery 3.4.1 version matches CVE-2020-11022 and should be upgraded.",
      "A03 Software Supply Chain Failures",
    ],
  ];
  for (const [id, category, severity, title, explanation, owasp] of rules) {
    const reference =
      id === "KT-DEP-001"
        ? "https://nvd.nist.gov/vuln/detail/CVE-2020-11022"
        : "https://owasp.org/Top10/";
    await execute(
      sql`INSERT IGNORE INTO kote_rules (id,category,severity,confidence,owasp,title,explanation_md,references_json,fix_templates,enabled) VALUES (${id},${category},${severity},100,${owasp},${title},${explanation},JSON_ARRAY(${reference}),JSON_OBJECT('generic','Review the reported location and apply the least-privilege remediation before a targeted recheck.'),true)`
    );
  }
}

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

export async function demoIssueEnabled(
  demoKey: string,
  issueKey: string
): Promise<boolean> {
  const rows = await query<{ enabled: unknown }>(
    sql`SELECT enabled FROM kote_demo_issues WHERE demo_key=${demoKey} AND issue_key=${issueKey} LIMIT 1`
  );
  return rows.length > 0 && Boolean(rows[0].enabled);
}

export async function setDemoIssue(
  demoKey: string,
  issueKey: string,
  enabled: boolean
): Promise<void> {
  await execute(
    sql`INSERT INTO kote_demo_issues (demo_key,issue_key,enabled) VALUES (${demoKey},${issueKey},${enabled}) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)`
  );
}
