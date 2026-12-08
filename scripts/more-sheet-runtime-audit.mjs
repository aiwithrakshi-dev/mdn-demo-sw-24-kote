/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";

const output = process.argv.find(value => value.startsWith("--out="))?.slice(6);
if (!output) throw new Error("Supply a new --out= evidence directory.");
await fs.mkdir(output, { recursive: true });
try { await fs.access(path.join(output, "results.json")); throw new Error("Evidence already exists; choose a fresh directory."); }
catch (error) { if (error.code !== "ENOENT") throw error; }
const base = (process.env.KOTE_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const browser = await chromium.launch({ headless: true });
const checks = [];
const observations = [];
const pageErrors = [];
const assert = (label, passed, details = {}) => { checks.push({ label, passed: Boolean(passed), ...details }); };
try {
  for (const [width, height] of [[360, 740], [390, 844]]) {
    for (const theme of ["light", "dark"]) {
      const key = `${width}-${theme}`;
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
      try {
        await context.addInitScript(value => {
          localStorage.setItem("kt-theme", value);
          document.addEventListener("DOMContentLoaded", () => document.documentElement.classList.toggle("dark", value === "dark"));
        }, theme);
        const login = await context.request.post(`${base}/api/v1/auth/login`, { headers: { Origin: base }, data: { email: "owner@pixelkatte.demo", password: process.env.KOTE_DEMO_PASSWORD || "Demo@12345" } });
        assert(`${key} login`, login.status() === 200, { status: login.status() });
        if (!login.ok()) continue;
        const page = await context.newPage();
        page.on("pageerror", error => pageErrors.push({ key, message: error.message.slice(0, 180) }));
        await page.goto(`${base}/app`, { waitUntil: "domcontentloaded" });
        await page.getByRole("heading", { name: "Know what needs attention" }).waitFor();
        await page.getByRole("button", { name: "More workspace views", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "More workspace views" });
        await dialog.waitFor();
        await page.waitForTimeout(600);
        const geometry = await page.evaluate(() => {
          const data = {};
          for (const slot of ["sheet-content", "sheet-overlay"]) {
            const element = document.querySelector(`[data-slot="${slot}"]`);
            if (!element) { data[slot] = null; continue; }
            const style = getComputedStyle(element), rect = element.getBoundingClientRect();
            data[slot] = { position: style.position, top: style.top, bottom: style.bottom, left: style.left, right: style.right, box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, state: element.getAttribute("data-state") };
          }
          data.backgroundInert = document.querySelector(".workspace-shell")?.inert === true;
          data.focusInside = Boolean(document.activeElement?.closest('[data-slot="sheet-content"]'));
          return data;
        });
        observations.push({ key, width, height, theme, geometry });
        const sheet = geometry["sheet-content"]?.box, backdrop = geometry["sheet-overlay"]?.box;
        assert(`${key} dialog within viewport`, sheet && sheet.x >= -1 && sheet.y >= -1 && sheet.x + sheet.width <= width + 1 && sheet.y + sheet.height <= height + 1, { box: sheet });
        assert(`${key} backdrop covers viewport`, backdrop && Math.abs(backdrop.x) <= 1 && Math.abs(backdrop.y) <= 1 && Math.abs(backdrop.width - width) <= 1 && Math.abs(backdrop.height - height) <= 1, { box: backdrop });
        assert(`${key} background inert and initial focus contained`, geometry.backgroundInert && geometry.focusInside);
        let trapped = true;
        for (const keypress of [...Array(12).fill("Tab"), ...Array(12).fill("Shift+Tab")]) {
          await page.keyboard.press(keypress);
          trapped = trapped && await page.evaluate(() => Boolean(document.activeElement?.closest('[data-slot="sheet-content"]')));
        }
        assert(`${key} forward/backward tab containment`, trapped);
        assert(`${key} full visible credit and contact`, await dialog.locator('a[href="https://www.mydesignnexus.in/"]').isVisible().catch(() => false) && await dialog.getByText(/Design & developed by mydesignnexus/).isVisible().catch(() => false) && await dialog.getByText(/WhatsApp Contact/).isVisible().catch(() => false));
        const close = dialog.getByRole("button", { name: "Close", exact: true });
        const closeGeometry = await close.evaluate(element => {
          const rect = element.getBoundingClientRect(), icon = element.querySelector("svg")?.getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, icon: icon ? { width: icon.width, height: icon.height } : null };
        });
        assert(`${key} close target and 16px icon`, closeGeometry.width >= 44 && closeGeometry.height >= 44 && closeGeometry.x >= 0 && closeGeometry.x + closeGeometry.width <= width && closeGeometry.icon?.width === 16 && closeGeometry.icon?.height === 16, { geometry: closeGeometry });
        await page.screenshot({ path: path.join(output, `more-sheet-${key}.png`) });
        await close.click();
        await page.waitForTimeout(250);
        assert(`${key} close click and trigger focus return`, !(await dialog.count()) && await page.getByRole("button", { name: "More workspace views", exact: true }).evaluate(element => document.activeElement === element));
        await page.getByRole("button", { name: "More workspace views", exact: true }).click();
        await dialog.waitFor();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
        assert(`${key} Escape and trigger focus return`, !(await dialog.count()) && await page.getByRole("button", { name: "More workspace views", exact: true }).evaluate(element => document.activeElement === element));
      } catch (error) { assert(`${key} bounded run completed`, false, { error: error.message.slice(0, 200) }); }
      finally { await context.request.post(`${base}/api/v1/auth/logout`, { headers: { Origin: base } }).catch(() => {}); await context.close(); }
    }
  }
} finally { await browser.close(); }
assert("no page JavaScript errors", pageErrors.length === 0, { pageErrors });
const result = { scope: "Read-only phone More-sheet positioning/focus regression at360/390 both themes; auth session writes only; no fixture, scan, worker or full UI acceptance", checks, observations, passed: checks.filter(check => check.passed).length, failed: checks.filter(check => !check.passed).length, executedScannerProof: false };
await fs.writeFile(path.join(output, "results.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ passed: result.passed, failed: result.failed, output }));
process.exitCode = result.failed ? 1 : 0;
