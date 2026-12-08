/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';

const FILM = path.resolve(import.meta.dirname);
const BASE_URL = process.env.KOTE_BASE_URL || 'http://127.0.0.1:3000';
const EMAIL = process.env.KOTE_DEMO_EMAIL || 'owner@pixelkatte.demo';
const PASSWORD = process.env.KOTE_DEMO_PASSWORD || 'Demo@12345';
const timeline = JSON.parse(fs.readFileSync(path.join(FILM, 'timeline.json'), 'utf8'));
const captureDir = path.join(FILM, 'capture');
const rawDir = path.join(captureDir, 'raw');
const clipDir = path.join(FILM, 'clips');
function mkdir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function run(command, args, quiet = false) { const result = spawnSync(command, args, { stdio: quiet ? 'ignore' : 'inherit' }); if (result.status !== 0) throw new Error(`${command} failed (${result.status})`); }
function hasX11Grab() { try { const devices = spawnSync('ffmpeg', ['-hide_banner', '-devices'], { encoding: 'utf8' }).stdout || ''; return Boolean(process.env.DISPLAY && devices.includes('x11grab')); } catch { return false; } }
async function isVisibleText(page, text) { try { return await page.getByText(text, { exact: false }).first().isVisible({ timeout: 800 }); } catch { return false; } }
async function login(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await page.locator('#auth-email').fill(EMAIL);
  await page.locator('#auth-password').fill(PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL(/\/app/, { timeout: 15000 });
}
async function extractIntroReport(page) {
  await page.goto(`${BASE_URL}/app`, { waitUntil: 'networkidle' });
  const body = await page.locator('body').innerText();
  const match = body.match(/(?:^|\s)(\d+)\s+critical\b/i);
  const report = match ? { criticalCount: Number(match[1]), source: 'live-app-dom', capturedAt: new Date().toISOString() } : { phrase: 'Issues found', source: 'live-app-dom-no-critical-count', capturedAt: new Date().toISOString() };
  fs.writeFileSync(path.join(FILM, 'intro-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}
async function recordChapter(browser, chapter, storageState) {
  const context = await browser.newContext({ storageState, viewport: { width: 1440, height: 934 }, recordVideo: { dir: rawDir, size: { width: 1440, height: 934 } } });
  const fixedNow = Number(process.env.KOTE_CAPTURE_EPOCH_MS || Date.UTC(2026, 11, 4, 8, 0, 0));
  await context.addInitScript((epoch) => {
    const NativeDate = Date;
    class FrozenDate extends NativeDate {
      constructor(...args) { super(args.length ? args[0] : epoch); }
      static now() { return epoch; }
    }
    window.Date = FrozenDate;
  }, fixedNow);
  const page = await context.newPage();
  const log = { id: chapter.id, route: chapter.route, url: `${BASE_URL}${chapter.route}`, plannedDuration: chapter.end - chapter.start, actions: [], recordingMode: hasX11Grab() ? 'playwright-recordVideo-with-x11-available' : 'playwright-recordVideo-fallback', fallbackReason: hasX11Grab() ? null : 'x11grab unavailable or DISPLAY unset; Playwright recordVideo used', startedAt: new Date().toISOString() };
  try {
    await page.goto(`${BASE_URL}${chapter.route}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => { document.querySelector('[data-demo-banner], .demo-banner')?.remove(); });
    await page.waitForTimeout(300);
    for (const [index, bullet] of (chapter.bullets || []).entries()) {
      const visible = await isVisibleText(page, bullet);
      const beat = chapter.beats?.[Math.min(index, (chapter.beats?.length || 1) - 1)];
      log.actions.push({ time: (chapter.start ?? 0) + (beat?.start ?? 0), route: chapter.route, anchorText: bullet, status: visible ? 'anchor-visible-observed' : 'anchor-not-found', action: 'observe-only-no-click' });
    }
    await page.mouse.move(720, 467);
    await page.waitForTimeout(Math.max(0, Math.round((chapter.end - chapter.start) * 1000)));
  } catch (error) {
    log.error = String(error?.message || error);
  } finally {
    const video = page.video();
    await context.close();
    if (video) {
      const original = await video.path();
      const rawWebm = path.join(rawDir, `${chapter.id}.webm`);
      fs.copyFileSync(original, rawWebm);
      const output = path.join(clipDir, `${chapter.id}.mp4`);
      run('ffmpeg', ['-y', '-i', rawWebm, '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output], true);
      log.file = output;
    }
    log.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(captureDir, `${chapter.id}.json`), `${JSON.stringify(log, null, 2)}\n`);
  }
  return log;
}
async function main() {
  mkdir(captureDir); mkdir(rawDir); mkdir(clipDir);
  const browser = await chromium.launch({ headless: !process.env.DISPLAY });
  const authContext = await browser.newContext({ viewport: { width: 1440, height: 934 } });
  const auth = await authContext.newPage();
  await login(auth);
  const introReport = await extractIntroReport(auth);
  const storageState = await authContext.storageState();
  await authContext.close();
  const logs = [];
  for (const chapter of timeline.chapters) {
    if (chapter.id === 'outro') continue;
    logs.push(await recordChapter(browser, chapter, storageState));
  }
  await browser.close();
  const manifest = { baseUrl: BASE_URL, account: EMAIL, recordingMode: logs[0]?.recordingMode, introReport, chapters: logs, truthfulStatus: 'CAPTURED_FROM_LIVE_ROUTES_PENDING_AUDIT' };
  fs.writeFileSync(path.join(FILM, 'capture-log.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify(manifest, null, 2));
}
main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
