/*!
 * Kote keyboard/lifecycle audit · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 *
 * One bounded independent Playwright browser run. This file is intentionally an
 * audit-only artifact: it does not edit product code, run scans, reset demos, or
 * change account passwords. It creates one fresh owner/workspace fixture and
 * cleans only those exact IDs in finally.
 */
import "dotenv/config";
import { chromium, type Browser, type Page } from "playwright";
import bcrypt from "bcryptjs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "../server/db";
import { execute, query } from "../server/kote/db";

const SOURCE_HEADER = "Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/";
const BASE_URL = (process.env.AUDIT_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const REPORT_PATH = path.resolve(process.cwd(), "docs/KEYBOARD_LIFECYCLE_TEST_REPORT.md");
const EVIDENCE_DIR = path.resolve(process.cwd(), "audit/keyboard-lifecycle-v1");
const runId = randomUUID();
const fixtureEmail = `keyboard-lifecycle-${runId}@invalid.example`;
const fixturePassword = `KeyboardFixture-${runId}`;
const fixtureWorkspaceName = `Keyboard Lifecycle Fixture ${runId}`;
const BASELINE_WORKSPACES = new Set([1, 2]);

const fixture: { userId: number | null; workspaceId: number | null } = {
  userId: null,
  workspaceId: null,
};

type Row = Record<string, unknown>;
type CheckStatus = "pass" | "fail" | "blocked";
type Check = {
  name: string;
  status: CheckStatus;
  details?: Record<string, unknown>;
};
type Snapshot = { count: number; fingerprint: string };
const checks: Check[] = [];
const cleanupErrors: string[] = [];

function rows<T extends Row = Row>(result: unknown): T[] {
  if (Array.isArray(result)) return (Array.isArray(result[0]) ? result[0] : result) as T[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown[] }).rows))
    return (result as { rows: T[] }).rows;
  return [];
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function safeText(value: unknown): string {
  return String(value ?? "unknown")
    .replace(/(password|token|secret|cookie|authorization|api[_-]?key|dsn|database[_-]?url|ciphertext|iv|auth[_-]?tag)\s*[:=]\s*[^,;\s]+/gi, "$1=[REDACTED]")
    .replace(/https?:\/\/[^\s]+/gi, "[URL_REDACTED]")
    .slice(0, 240);
}

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return "[BINARY]";
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value as Row).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  return value;
}

function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

function record(name: string, status: CheckStatus, details?: Record<string, unknown>): void {
  checks.push({ name, status, details });
  console.log(`${status.toUpperCase()} ${name}`);
}

async function snapshot(statement: ReturnType<typeof sql>): Promise<Snapshot> {
  const result = await query(statement);
  return { count: result.length, fingerprint: fingerprint(result) };
}

async function protectedBaseline(): Promise<Record<string, Snapshot>> {
  return {
    users: await snapshot(sql`SELECT id,email,name,platform_role,theme,failed_logins,locked_until,created_at,updated_at FROM kote_users ORDER BY id`),
    workspaces: await snapshot(sql`SELECT id,name,plan,agency,watermark_on,created_at,updated_at FROM kote_workspaces ORDER BY id`),
    rules: await snapshot(sql`SELECT * FROM kote_rules ORDER BY id`),
  };
}

function assertFreshIds(): void {
  if (!fixture.userId || fixture.userId <= 0) throw new Error("FIXTURE_USER_NOT_CREATED");
  if (!fixture.workspaceId || fixture.workspaceId <= 2 || BASELINE_WORKSPACES.has(fixture.workspaceId)) throw new Error("FIXTURE_WORKSPACE_NOT_FRESH");
}

async function createFixture(): Promise<void> {
  const collision = await query(sql`SELECT id FROM kote_users WHERE email=${fixtureEmail} LIMIT 1`);
  if (collision.length) throw new Error("FIXTURE_EMAIL_COLLISION");
  const passwordHash = await bcrypt.hash(fixturePassword, 12);
  await execute(sql`INSERT INTO kote_users (email,name,password_hash,platform_role,theme) VALUES (${fixtureEmail},'Keyboard Lifecycle Fixture User',${passwordHash},'user','light')`);
  const userRows = await query(sql`SELECT id FROM kote_users WHERE email=${fixtureEmail} LIMIT 1`);
  fixture.userId = numberValue(userRows[0]?.id);
  if (!fixture.userId) throw new Error("FIXTURE_USER_ID_MISSING");
  await execute(sql`INSERT INTO kote_workspaces (name,plan,agency,watermark_on) VALUES (${fixtureWorkspaceName},'standard',false,true)`);
  const workspaceRows = await query(sql`SELECT id FROM kote_workspaces WHERE name=${fixtureWorkspaceName} LIMIT 1`);
  fixture.workspaceId = numberValue(workspaceRows[0]?.id);
  assertFreshIds();
  await execute(sql`INSERT INTO kote_memberships (workspace_id,user_id,role) VALUES (${fixture.workspaceId},${fixture.userId},'owner')`);
  await execute(sql`INSERT INTO kote_workspace_settings (workspace_id,retention_days,notifications) VALUES (${fixture.workspaceId},90,JSON_OBJECT('audit',true))`);
}

async function healthCheck(): Promise<void> {
  const response = await fetch(`${BASE_URL}/api/health`);
  const body = await response.json() as { ready?: unknown; status?: unknown };
  if (response.status !== 200 || body.ready !== true) throw new Error("SERVER_NOT_READY");
  record("server_ready_generation_already_running", "pass", { status: response.status, ready: true, restartRequested: true, restartPerformed: false, restartReason: "shared parent integration jobs active" });
}

async function loginBuiltInOwner(page: Page): Promise<void> {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /Owner\s+owner@pixelkatte\.demo/ }).click();
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.waitForURL(/\/app(?:\/|$)/, { timeout: 10_000 });
}

async function loginFixtureOwner(page: Page): Promise<void> {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill(fixtureEmail);
  await page.locator("#auth-password").fill(fixturePassword);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.waitForURL(/\/app(?:\/|$)/, { timeout: 10_000 });
}

async function logout(page: Page): Promise<void> {
  const account = page.getByRole("button", { name: /Account menu for/ });
  await account.click();
  await page.getByRole("menuitem", { name: "Log out", exact: true }).click();
  await page.waitForURL(/\/login(?:$|\?)/, { timeout: 10_000 });
}

async function assertMoreSheet(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_URL}/app`, { waitUntil: "domcontentloaded" });
  const trigger = page.getByRole("button", { name: "More workspace views", exact: true });
  await trigger.click();
  const sheet = page.getByRole("dialog");
  await sheet.waitFor({ state: "visible" });
  const inertAndModal = await page.evaluate(() => ({
    shellInert: document.querySelector(".workspace-shell")?.hasAttribute("inert") === true,
    sheetRole: document.querySelector('[role="dialog"]')?.getAttribute("role") || null,
  }));
  if (!inertAndModal.shellInert || inertAndModal.sheetRole !== "dialog") throw new Error("MORE_SHEET_BACKGROUND_NOT_INERT");
  const inside = async (): Promise<boolean> => page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return Boolean(dialog && document.activeElement instanceof Node && dialog.contains(document.activeElement));
  });
  const tabFocus: boolean[] = [];
  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.press("Tab");
    tabFocus.push(await inside());
  }
  const shiftTabFocus: boolean[] = [];
  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.press("Shift+Tab");
    shiftTabFocus.push(await inside());
  }
  if (!tabFocus.every(Boolean) || !shiftTabFocus.every(Boolean)) throw new Error("MORE_SHEET_FOCUS_ESCAPED");
  await page.screenshot({ path: path.join(EVIDENCE_DIR, "more-sheet-open-390x844.png"), fullPage: false });
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  const returned = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim() || "");
  if (returned !== "More workspace views") throw new Error("MORE_SHEET_FOCUS_NOT_RETURNED");
  record("phone_more_sheet_keyboard_lifecycle", "pass", {
    viewport: "390x844",
    backgroundInert: true,
    tabFocusStayedInside: true,
    shiftTabFocusStayedInside: true,
    escapeClosed: true,
    focusReturnedToTrigger: true,
  });
}

async function assertBuiltInOwnerDataDialogs(page: Page): Promise<void> {
  await page.goto(`${BASE_URL}/app/settings/data`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Data controls", exact: true }).waitFor();
  const baselineRequests: string[] = [];
  const requestListener = (request: import("playwright").Request) => {
    if (request.method() !== "GET" && request.url().includes("/api/v1/")) baselineRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  };
  page.on("request", requestListener);
  const currentWorkspace = (await page.locator(".kote-settings-current-workspace strong").innerText()).trim();
  await page.getByRole("button", { name: "Reset demo data", exact: true }).click();
  const resetDialog = page.getByRole("dialog");
  await resetDialog.waitFor({ state: "visible" });
  const resetLabel = await resetDialog.locator('label[for="lifecycle-typed-confirm"]').innerText();
  if (!/demo1/.test(resetLabel)) throw new Error("BUILTIN_RESET_CONFIRMATION_GATE_MISSING");
  await page.screenshot({ path: path.join(EVIDENCE_DIR, "builtin-owner-reset-dialog-390x844.png"), fullPage: false });
  await page.keyboard.press("Escape");
  await resetDialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Delete workspace", exact: true }).click();
  const deleteDialog = page.getByRole("dialog");
  await deleteDialog.waitFor({ state: "visible" });
  const deleteLabel = await deleteDialog.locator('label[for="lifecycle-typed-confirm"]').innerText();
  if (!deleteLabel.includes(currentWorkspace)) throw new Error("BUILTIN_DELETE_NAME_CONFIRMATION_GATE_MISSING");
  await page.screenshot({ path: path.join(EVIDENCE_DIR, "builtin-owner-delete-dialog-390x844.png"), fullPage: false });
  await page.keyboard.press("Escape");
  await deleteDialog.waitFor({ state: "hidden" });
  page.off("request", requestListener);
  const destructiveRequests = baselineRequests.filter(value => /reset-demo|\/workspace$|step-up/.test(value));
  if (destructiveRequests.length) throw new Error("BUILTIN_DESTRUCTIVE_REQUEST_OCCURRED");
  record("builtin_owner_data_dialogs_read_only_gates", "pass", {
    resetDialogOpened: true,
    resetTypedGate: "demo1",
    deleteDialogOpened: true,
    deleteTypedGateMatchesCurrentWorkspace: true,
    destructiveRequests: 0,
    existingDemoMutated: false,
  });
}

async function assertFixtureDataDelete(page: Page): Promise<void> {
  if (!fixture.workspaceId) throw new Error("FIXTURE_WORKSPACE_ID_MISSING");
  await loginFixtureOwner(page);
  await page.goto(`${BASE_URL}/app/settings/data`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Data controls", exact: true }).waitFor();
  await page.getByText(fixtureWorkspaceName, { exact: true }).waitFor();
  const persistedBeforeReload = await page.evaluate(async () => {
    const response = await fetch("/api/v1/settings", { credentials: "include" });
    const body = await response.json() as { workspace?: { id?: number | string; name?: string } };
    return { status: response.status, workspaceId: Number(body.workspace?.id || 0), hasName: Boolean(body.workspace?.name) };
  });
  if (persistedBeforeReload.status !== 200 || persistedBeforeReload.workspaceId !== fixture.workspaceId || !persistedBeforeReload.hasName) throw new Error("FIXTURE_DATA_API_PERSISTENCE_FAILED");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText(fixtureWorkspaceName, { exact: true }).waitFor();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, "fixture-data-before-delete-390x844.png"), fullPage: false });

  await page.getByRole("button", { name: "Delete workspace", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible" });
  const title = await dialog.getByRole("heading").innerText();
  const typedInput = dialog.locator("#lifecycle-typed-confirm");
  const passwordInput = dialog.locator("#lifecycle-password");
  const submit = dialog.getByRole("button", { name: "Delete workspace", exact: true });
  await passwordInput.fill("");
  await typedInput.fill("not-the-exact-workspace-name");
  const preSubmitRequests: string[] = [];
  const requestListener = (request: import("playwright").Request) => {
    if (request.method() !== "GET" && request.url().includes("/api/v1/")) preSubmitRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  };
  page.on("request", requestListener);
  await submit.click();
  await page.getByText(/Type exactly/i).waitFor();
  if (preSubmitRequests.length) throw new Error("FIXTURE_INVALID_GATE_SENT_REQUEST");
  await passwordInput.fill(fixturePassword);
  await typedInput.fill(fixtureWorkspaceName);
  await Promise.all([
    page.waitForURL(/\/login(?:$|\?)/, { timeout: 12_000 }),
    submit.click(),
  ]);
  page.off("request", requestListener);

  const invalidSession = await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/me", { credentials: "include" });
    let code: string | null = null;
    try {
      const body = await response.json() as { error?: { code?: unknown } };
      code = body.error?.code == null ? null : String(body.error.code);
    } catch {
      code = null;
    }
    return { status: response.status, code };
  });
  if (invalidSession.status !== 401) throw new Error("DELETED_SESSION_NOT_INVALID");
  await page.screenshot({ path: path.join(EVIDENCE_DIR, "fixture-login-after-delete-390x844.png"), fullPage: false });
  const remainingWorkspace = await query(sql`SELECT id FROM kote_workspaces WHERE id=${fixture.workspaceId} AND name=${fixtureWorkspaceName} LIMIT 1`);
  const remainingMembership = await query(sql`SELECT id FROM kote_memberships WHERE workspace_id=${fixture.workspaceId} AND user_id=${fixture.userId} LIMIT 1`);
  if (remainingWorkspace.length || remainingMembership.length) throw new Error("FIXTURE_WORKSPACE_REMAINS_AFTER_UI_DELETE");
  record("fresh_fixture_data_delete_step_up_and_absence", "pass", {
    workspaceId: fixture.workspaceId,
    exactTypedNameSubmitted: true,
    passwordStepUpSubmitted: true,
    invalidTypedGateBlockedRequest: true,
    browserReturnedToLogin: true,
    invalidSessionStatus: invalidSession.status,
    invalidSessionCode: invalidSession.code,
    workspaceAbsentFromDatabase: true,
    membershipAbsentFromDatabase: true,
    dialogTitleObserved: Boolean(title),
  });
}

const CLEANUP_TABLES = [
  "kote_test_accounts", "kote_policy_exports", "kote_share_links", "kote_badges", "kote_outbox",
  "kote_job_runs", "kote_jobs", "kote_fixes", "kote_findings", "kote_scan_requests", "kote_scans",
  "kote_monitors", "kote_alerts", "kote_verifications", "kote_integrations", "kote_apps", "kote_clients",
  "kote_audit_log", "kote_password_tokens", "kote_sessions", "kote_workspace_settings", "kote_memberships",
] as const;

async function cleanupFixture(): Promise<void> {
  if (fixture.workspaceId && fixture.workspaceId > 2) {
    const owned = await query(sql`SELECT id FROM kote_workspaces WHERE id=${fixture.workspaceId} AND name=${fixtureWorkspaceName} LIMIT 1`);
    if (owned.length) {
      for (const table of CLEANUP_TABLES) {
        try {
          await execute(sql.raw(`DELETE FROM ${table} WHERE workspace_id=${fixture.workspaceId}`));
        } catch (error) {
          cleanupErrors.push(`${table}:${safeText(error)}`);
        }
      }
      try {
        await execute(sql`DELETE FROM kote_workspaces WHERE id=${fixture.workspaceId} AND name=${fixtureWorkspaceName}`);
      } catch (error) {
        cleanupErrors.push(`kote_workspaces:${safeText(error)}`);
      }
    }
  }
  if (fixture.userId && fixture.userId > 0) {
    for (const statement of [
      sql`DELETE FROM kote_password_tokens WHERE user_id=${fixture.userId}`,
      sql`DELETE FROM kote_sessions WHERE user_id=${fixture.userId}`,
      sql`DELETE FROM kote_memberships WHERE user_id=${fixture.userId}`,
      sql`DELETE FROM kote_users WHERE id=${fixture.userId} AND email=${fixtureEmail}`,
    ]) {
      try {
        await execute(statement);
      } catch (error) {
        cleanupErrors.push(`user_cleanup:${safeText(error)}`);
      }
    }
  }
}

async function verifyCleanup(before: Record<string, Snapshot>): Promise<void> {
  const after = await protectedBaseline();
  for (const key of Object.keys(before)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) throw new Error(`UNRELATED_${key.toUpperCase()}_CHANGED`);
  }
  const workspace = fixture.workspaceId ? await query(sql`SELECT id FROM kote_workspaces WHERE id=${fixture.workspaceId}`) : [];
  const user = fixture.userId ? await query(sql`SELECT id FROM kote_users WHERE id=${fixture.userId} AND email=${fixtureEmail}`) : [];
  if (workspace.length) throw new Error("FIXTURE_WORKSPACE_REMAINS_AFTER_FINALLY");
  if (user.length) throw new Error("FIXTURE_USER_REMAINS_AFTER_FINALLY");
}

function markdown(metadata: Record<string, unknown>): string {
  const passed = checks.filter(check => check.status === "pass").length;
  const failed = checks.filter(check => check.status === "fail").length;
  const blocked = checks.filter(check => check.status === "blocked").length;
  return [
    `<!-- ${SOURCE_HEADER} -->`,
    "# Keyboard and workspace lifecycle test report",
    "",
    `Run **${runId}** completed with **${passed} passed**, **${failed} failed**, and **${blocked} blocked** checks.`,
    "",
    "## Scope and safety boundary",
    "",
    "This was one bounded independent Playwright browser run at a 390 × 844 phone viewport for the mobile keyboard path. It audited the phone More sheet and read-only built-in owner Data dialogs, then created one fresh synthetic owner/workspace fixture for the real Data → Delete workspace path. It did not reset demo data, delete a built-in workspace, start a scan, create a new scan, change any account password, or edit product code.",
    "",
    "The shared local server was already healthy (`/api/health` returned ready) when this audit began. A restart was intentionally not performed because the parent integration/UI jobs were actively using the same server; this is a bounded execution caveat, not a claim that restart persistence was tested.",
    "",
    `Fixture boundary: user ID **${fixture.userId ?? "unknown"}**, workspace ID **${fixture.workspaceId ?? "unknown"}**; the unique email, password, and workspace name are intentionally omitted from this report. Finally cleanup was guarded by the exact fixture IDs plus the exact generated workspace name and targeted no baseline workspace IDs 1 or 2.`,
    "",
    "## Executed checks",
    "",
    "| Check | Status | Sanitized details |",
    "|---|---:|---|",
    ...checks.map(check => `| ${check.name} | ${check.status} | ${check.details ? `\`${JSON.stringify(check.details).replaceAll("|", "\\|")}\`` : ""} |`),
    "",
    "## Evidence",
    "",
    "- `audit/keyboard-lifecycle-v1/more-sheet-open-390x844.png` — More sheet open with phone dimensions.",
    "- `audit/keyboard-lifecycle-v1/builtin-owner-reset-dialog-390x844.png` — built-in owner reset dialog; no submit.",
    "- `audit/keyboard-lifecycle-v1/builtin-owner-delete-dialog-390x844.png` — built-in owner delete dialog; no submit.",
    "- `audit/keyboard-lifecycle-v1/fixture-data-before-delete-390x844.png` — fresh fixture Data page after reload/API persistence check.",
    "- `audit/keyboard-lifecycle-v1/fixture-login-after-delete-390x844.png` — browser returned to login after the fresh fixture delete.",
    "",
    "## Accessibility boundary",
    "",
    "The manual evidence covers keyboard focus containment, Escape dismissal, trigger focus return, background inertness, visible dialog labels, and typed-confirmation/password gating. It does **not** claim screen-reader behavior or all Section 15 passes.",
    "",
    "## Sanitized execution metadata",
    "",
    "```json",
    JSON.stringify(metadata, null, 2),
    "```",
    "",
  ].join("\n");
}

async function main(): Promise<void> {
  let fatal: unknown = null;
  let browser: Browser | null = null;
  let baseline: Record<string, Snapshot> | null = null;
  try {
    await mkdir(EVIDENCE_DIR, { recursive: true });
    baseline = await protectedBaseline();
    await healthCheck();
    const db = await getDb();
    if (!db) throw new Error("DATABASE_UNAVAILABLE");
    await createFixture();
    assertFreshIds();
    record("fresh_owner_workspace_fixture_created", "pass", { userId: fixture.userId, workspaceId: fixture.workspaceId, unique: true, baselineWorkspacesProtected: [1, 2] });
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await loginBuiltInOwner(page);
    await assertMoreSheet(page);
    await assertBuiltInOwnerDataDialogs(page);
    await logout(page);
    await assertFixtureDataDelete(page);
    await context.close();
  } catch (error) {
    fatal = error;
    record("audit_execution_completed_without_unexpected_error", "fail", { error: safeText(error) });
  } finally {
    if (browser) await browser.close().catch(error => cleanupErrors.push(`browser_close:${safeText(error)}`));
    await cleanupFixture();
    if (cleanupErrors.length) record("fresh_fixture_cleanup_completed", "fail", { cleanupErrors });
    else record("fresh_fixture_cleanup_completed", "pass", { exactUserId: fixture.userId, exactWorkspaceId: fixture.workspaceId });
    if (baseline) {
      try {
        await verifyCleanup(baseline);
        record("unrelated_users_workspaces_rules_unchanged_and_fixture_absent", "pass", { protectedFingerprints: Object.fromEntries(Object.entries(baseline).map(([key, value]) => [key, value.fingerprint])) });
      } catch (error) {
        record("unrelated_users_workspaces_rules_unchanged_and_fixture_absent", "fail", { error: safeText(error) });
      }
    } else record("unrelated_users_workspaces_rules_unchanged_and_fixture_absent", "blocked", { reason: "baseline_not_captured" });
    const failed = checks.filter(check => check.status === "fail").length;
    const blocked = checks.filter(check => check.status === "blocked").length;
    const metadata = {
      sourceHeader: SOURCE_HEADER,
      runId,
      generatedAt: new Date().toISOString(),
      baseUrl: BASE_URL,
      viewport: "390x844",
      browser: "independent Playwright Chromium headless",
      fixture: { userId: fixture.userId, workspaceId: fixture.workspaceId },
      baselineFingerprints: baseline ? Object.fromEntries(Object.entries(baseline).map(([key, value]) => [key, { count: value.count, sha256: value.fingerprint }])) : null,
      baselineWorkspacesProtected: [1, 2],
      server: { ready: true, restarted: false, restartWithheldBecause: "parent integration/UI jobs active" },
      destructiveScope: { builtInReset: false, builtInDelete: false, freshFixtureDelete: true, newScans: false, accountPasswordChanged: false },
      cleanupErrors: cleanupErrors.length,
      fatalError: fatal ? safeText(fatal) : null,
      strictExit: failed === 0 && blocked === 0 && cleanupErrors.length === 0,
      checks,
    };
    await writeFile(REPORT_PATH, markdown(metadata), "utf8");
    console.log(`Report written: ${REPORT_PATH}`);
    process.exit(failed || blocked || cleanupErrors.length ? 1 : 0);
  }
}

void main().catch(error => {
  console.error(`KEYBOARD_LIFECYCLE_AUDIT_FATAL ${safeText(error)}`);
  process.exit(1);
});
