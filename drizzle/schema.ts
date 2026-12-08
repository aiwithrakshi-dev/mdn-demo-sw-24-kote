/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { boolean, int, json, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const koteUsers = mysqlTable("kote_users", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  name: varchar("name", { length: 160 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  platformRole: varchar("platform_role", { length: 30 }).notNull().default("user"),
  theme: varchar("theme", { length: 16 }).notNull().default("light"),
  failedLogins: int("failed_logins").notNull().default(0),
  lockedUntil: timestamp("locked_until"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export const koteWorkspaces = mysqlTable("kote_workspaces", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  plan: varchar("plan", { length: 40 }).notNull().default("demo"),
  agency: boolean("agency").notNull().default(false),
  watermarkOn: boolean("watermark_on").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export const koteApps = mysqlTable("kote_apps", {
  id: int("id").autoincrement().primaryKey(),
  workspaceId: int("workspace_id").notNull(),
  clientId: int("client_id"),
  name: varchar("name", { length: 200 }).notNull(),
  origin: varchar("origin", { length: 2048 }).notNull(),
  scopePath: varchar("scope_path", { length: 1024 }).notNull().default("/"),
  platform: varchar("platform", { length: 40 }).notNull().default("other"),
  platformConfidence: int("platform_confidence").notNull().default(0),
  tags: json("tags"),
  riskLevel: varchar("risk_level", { length: 20 }).notNull().default("Clear"),
  lastScanId: int("last_scan_id"),
  verified: boolean("verified").notNull().default(false),
  demoKey: varchar("demo_key", { length: 80 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export const koteScans = mysqlTable("kote_scans", {
  id: int("id").autoincrement().primaryKey(),
  workspaceId: int("workspace_id").notNull(),
  appId: int("app_id").notNull(),
  profile: varchar("profile", { length: 20 }).notNull(),
  consents: json("consents").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("queued"),
  phase: varchar("phase", { length: 40 }).notNull().default("verify"),
  startedAt: timestamp("started_at"),
  finishedAt: timestamp("finished_at"),
  pages: int("pages").notNull().default(0),
  requests: int("requests").notNull().default(0),
  bytes: int("bytes").notNull().default(0),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const koteFindings = mysqlTable("kote_findings", {
  id: int("id").autoincrement().primaryKey(),
  workspaceId: int("workspace_id").notNull(),
  appId: int("app_id").notNull(),
  scanId: int("scan_id").notNull(),
  ruleId: varchar("rule_id", { length: 40 }).notNull(),
  severity: varchar("severity", { length: 20 }).notNull(),
  confidence: int("confidence").notNull().default(100),
  fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
  location: json("location").notNull(),
  evidenceRedacted: json("evidence_redacted").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("open"),
  statusReason: text("status_reason"),
  firstSeenScanId: int("first_seen_scan_id").notNull(),
  lastSeenScanId: int("last_seen_scan_id").notNull(),
  fixedScanId: int("fixed_scan_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type KoteUser = typeof koteUsers.$inferSelect;
export type KoteWorkspace = typeof koteWorkspaces.$inferSelect;
export type KoteApp = typeof koteApps.$inferSelect;
export type KoteScan = typeof koteScans.$inferSelect;
export type KoteFinding = typeof koteFindings.$inferSelect;
