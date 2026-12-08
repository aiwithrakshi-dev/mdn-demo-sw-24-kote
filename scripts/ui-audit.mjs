/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";

const base = (process.env.KOTE_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const assetOrigin =
  process.env.KOTE_ASSET_ORIGIN ||
  "https://8328-ivwdejpun8b0rgmiweztu-a9bd3234.sg2.manus.computer";
const quick = process.argv.includes("--quick");
const states = process.argv.includes("--states");
const stress = process.argv.includes("--stress");
const routeFilter = process.argv
  .find(value => value.startsWith("--routes="))
  ?.slice("--routes=".length)
  .split(",")
  .map(value => value.trim())
  .filter(Boolean);
const root = path.resolve(process.env.KOTE_UI_OUT || "audit/settled");
await fs.mkdir(root, { recursive: true });
if (!process.argv.includes("--unit") && !process.argv.includes("--measure-unit")) {
  const exists = await fs.access(path.join(root, "ui-results.json")).then(() => true, error => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
  if (exists) throw new Error(`UI evidence already exists in ${root}; choose a fresh KOTE_UI_OUT rather than overwrite history.`);
}

const SEED_MARKER = /^seeded-history-v1(?:-workspace-[12])?$/;
const MANUAL_NEEDED = [
  "screen-reader traversal and announcement quality",
  "expert visual score review (layout, hierarchy, copy, motion)",
  "200% zoom, 320px reflow, and text-spacing override",
  "low-end Android / slow-4G interaction review",
  "tagged PDF reading order and page-break review",
];
const AUDIT_EXCEPTIONS = {
  clipping: [
    "Intentional horizontal scrolling is permitted inside tables, CodeMirror, pre/code evidence, and explicit overflow containers.",
    "Ellipsis is accepted only when the element exposes a title/aria-label or the full value is present in a detail surface.",
    "The skip link is offscreen until focused by design.",
    "Wholly clipped noninteractive assistive text is not visible clipping; hidden interactive controls and visible truncation remain checked.",
  ],
  overlap: [
    "Nested interactive descendants and labels wrapping an input are not double-counted.",
    "Elements under [inert] are excluded from interactive overlap and touch checks; inert-focus violations are reported separately.",
    "Sticky/fixed chrome is checked against viewport bounds and content coverage, not treated as an overlap with its own descendants.",
  ],
  tokens: [
    "0px, auto, normal, inherit, currentColor, transparent, percentages, and native control values are not spacing-token failures.",
    "Borders, outlines, icon geometry, and deliberate 6/7/9px radii are not spacing-token checks.",
    "Line-height is checked against the documented type leading values rather than raw unitless declarations.",
    "Generated utility CSS, native controls, Radix portals, and CodeMirror internals are reported as exceptions when their stylesheet cannot be mapped to the app token sheet.",
  ],
  media: [
    "Decorative inline SVG icons without role=img are excluded; informative SVGs still require a visible box and accessible name.",
    "object-fit: cover media is allowed to differ from its intrinsic aspect ratio.",
  ],
  performance: [
    "Browsers without Layout Instability or Long Tasks PerformanceObserver support are reported as not-examined, never as a pass.",
  ],
};

const routeCatalog = [
  { id: "P-01", path: "/", family: "public" },
  { id: "P-02", path: "/rules", family: "public" },
  { id: "P-03", path: "/scanner", family: "public" },
  { id: "P-04", path: "/guides", family: "public" },
  { id: "P-05", path: "/privacy", family: "public" },
  { id: "P-06", path: "/terms", family: "public" },
  { id: "P-07", path: "/checked/seeded-v1-app-1", family: "public", notes: "canonical seeded badge slug" },
  { id: "P-08", path: "/r/fixture-token-not-real", family: "public", notes: "invalid share token; read-only" },
  { id: "P-09", path: "/login", family: "public" },
  { id: "P-10", path: "/signup", family: "public" },
  { id: "P-11", path: "/forgot-password", family: "public" },
  { id: "P-12", path: "/reset-password/fixture-token-not-real", family: "public", notes: "invalid token; form not submitted" },
  { id: "P-13", path: "/invite/fixture-token-not-real", family: "public", notes: "invalid token; form not submitted" },
  { id: "D-01", path: "/demo-apps/chai-corner/", family: "demo", notes: "authoritative master auxiliary target; runtime support must be explicit" },
  { id: "D-02", path: "/demo-apps/tutorly/", family: "demo", notes: "authoritative master auxiliary target; runtime support must be explicit" },
  { id: "A-01", path: "/app", family: "app" },
  { id: "A-02", path: "/app/apps/new", family: "app" },
  { id: "A-03", path: "/app/apps/__APP_ID__", family: "app", dynamic: "app" },
  { id: "A-04", path: "/app/apps/__APP_ID__/verify", family: "app", dynamic: "app" },
  { id: "A-05", path: "/app/apps/__APP_ID__/scan", family: "app", dynamic: "app" },
  { id: "A-06", path: "/app/apps/__APP_ID__/compare", family: "app", dynamic: "app" },
  { id: "A-07", path: "/app/scans/__SCAN_ID__", family: "app", dynamic: "scan" },
  { id: "A-08", path: "/app/scans/__SCAN_ID__/requests", family: "app", dynamic: "scan" },
  { id: "A-09", path: "/app/findings/__FINDING_ID__", family: "app", dynamic: "finding" },
  { id: "A-10", path: "/app/findings", family: "app" },
  { id: "A-11", path: "/app/fixes", family: "app" },
  { id: "A-12", path: "/app/monitors", family: "app" },
  { id: "A-13", path: "/app/alerts", family: "app" },
  { id: "A-14", path: "/app/clients", family: "app" },
  { id: "A-15", path: "/app/activity", family: "app" },
  { id: "A-16", path: "/app/design-system", family: "app" },
  { id: "A-17", path: "/app/about", family: "app" },
  { id: "A-18", path: "/app/settings", family: "app" },
  { id: "A-19", path: "/app/settings/team", family: "app" },
  { id: "A-20", path: "/app/settings/notifications", family: "app" },
  { id: "A-21", path: "/app/settings/integrations", family: "app" },
  { id: "A-22", path: "/app/settings/data", family: "app" },
  { id: "A-23", path: "/app/settings/account", family: "app" },
  { id: "M-01", path: "/admin", family: "admin" },
  { id: "M-02", path: "/admin/rules", family: "admin" },
  { id: "M-03", path: "/admin/platforms", family: "admin" },
  { id: "M-04", path: "/admin/vuln-data", family: "admin" },
  { id: "M-05", path: "/admin/abuse", family: "admin" },
  { id: "M-06", path: "/admin/demo-apps", family: "admin" },
  { id: "M-07", path: "/admin/workspaces", family: "admin" },
  { id: "M-08", path: "/admin/watermark", family: "admin" },
  { id: "M-09", path: "/admin/system", family: "admin" },
];

function selectRoutes() {
  if (!routeFilter?.length) return routeCatalog;
  const unknown = routeFilter.filter(value => !routeCatalog.some(route => route.id === value || route.path === value));
  if (unknown.length) throw new Error(`Unknown audit route filter: ${unknown.join(", ")}`);
  return routeCatalog.filter(route => routeFilter.includes(route.id) || routeFilter.includes(route.path));
}
const selectedRoutes = selectRoutes();
const matrix = quick
  ? [[390, 844], [1440, 900]]
  : [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]];
const results = [];
const routeResolution = { status: "pending", source: "read-only API", notExamined: [], ids: {} };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const loadingSelector = '.workspace-skeleton,.loading-block,.skeleton-line,[data-loading="true"]';
if (process.argv.includes("--unit")) {
  const assert = (condition, message) => { if (!condition) throw new Error(`UNIT_FAIL ${message}`); };
  const live = { status: "completed", consents: { demo: false }, evidence: { executed: true, seededHistory: false } };
  const strictSeed = { status: "completed", consents: { demo: true, seededHistory: true, seedMarker: "seeded-history-v1" }, evidence: { executed: false, seededHistory: true } };
  const unknownSeedMarker = { status: "completed", consents: { demo: true, seededHistory: true, seedMarker: "seeded-history-v2" }, evidence: { executed: true, seededHistory: false } };
  assert(isActualCompletedScan(live), "live completed scan is eligible");
  assert(!isActualCompletedScan(strictSeed) && isStrictSeededScan(strictSeed), "strict v1 seed is excluded");
  assert(isActualCompletedScan(unknownSeedMarker) && !isStrictSeededScan(unknownSeedMarker), "unknown marker is not loosely excluded");
  const resolvedFixture = resolveRoute({ id: "A-07", path: "/app/scans/__SCAN_ID__", family: "app", dynamic: "scan" }, { scanId: "9042" });
  assert(resolvedFixture.path === "/app/scans/9042", "symbolic scan ID resolves without a 1 fallback");
  const provenance = fixtureMetadata({ id: "A-07", path: "/app/scans/9042", family: "app" }, "populated", { scanEvidence: { executed: true, seededHistory: false } });
  assert(provenance.actualExecuted === true && provenance.actualExecutedScannerProof === false && provenance.seededHistory === false, "capture provenance distinguishes API evidence from scanner proof");
  const overlay = fixtureMetadata({ id: "A-01", path: "/app", family: "app" }, "command-dialog", { scanEvidence: { executed: true, seededHistory: false } });
  assert(overlay.actualExecuted === true && overlay.seededHistory === false && overlay.syntheticResponse === false, "actual-data overlay is not fictional seeded history");
  const intercepted = fixtureMetadata({ id: "A-01", path: "/app", family: "app" }, "empty", { scanEvidence: { executed: true, seededHistory: false } });
  assert(intercepted.actualExecuted === false && intercepted.seededHistory === false && intercepted.syntheticResponse === true, "response interception is synthetic rendering, not seeded scanner history");
  console.log("7 UI audit unit fixtures passed (strict seed filter, live scan, unknown marker, dynamic route ID, provenance, overlay and interception metadata)");
  process.exit(0);
}
const browser = await chromium.launch({ headless: true, args: ["--disable-dev-shm-usage"] });

if (process.argv.includes("--measure-unit")) {
  let assertions = 0;
  const assert = (condition, message) => {
    if (!condition) throw new Error(`MEASURE_UNIT_FAIL ${message}`);
    assertions += 1;
  };
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent('<style>:root{--s4:4px;--s8:8px;--s12:12px;--s16:16px;--s20:20px;--s24:24px;--s32:32px;--s40:40px;--s56:56px;--s80:80px;--ink:#15171A}</style><main><h1>Measurement fixture</h1><p style="padding:3px">Deliberate spacing defect</p><p style="color:red">Painted literal color defect</p><button>Native control</button><span data-loading="true">Loading fixture</span></main>');
    const loading = await measure(page);
    assert(loading.loading === true, "loading selector survives browser serialization");
    assert(Array.isArray(loading.colors.exceptions) && loading.colors.exceptions.length > 0, "full exceptions object survives serialization");
    assert(loading.spacing.mismatches.some(item => item.tag === "P" && item.property === "paddingTop" && item.value === 3), "non-token spacing remains a failure rather than being suppressed");
    assert(loading.colors.mismatches.some(item => item.value.includes("rgb(255, 0, 0)")), "painted literal red remains a color failure");
    assert(loading.headingCount === 1 && loading.heading === "Measurement fixture", "DOM measurement executes completely");
    await page.locator('[data-loading="true"]').evaluate(element => element.remove());
    const settled = await measure(page);
    assert(settled.loading === false, "absence of loading selector is reported honestly");
    assert(await page.evaluate(() => document.activeElement === document.body), "measurement restores an initially unfocused document");
    await page.locator("main").evaluate(element => {
      element.insertAdjacentHTML("beforeend", '<p style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);padding:3px">Assistive description fixture</p><label style="display:inline-flex;min-width:48px;min-height:48px"><input type="checkbox" aria-label="Associated target" style="width:16px;height:16px">Target label</label><input type="checkbox" aria-label="Orphan target" style="width:12px;height:12px;padding:0"><div style="width:20px;height:20px;overflow:hidden;white-space:nowrap">Visible clipped fixture must fail</div><button id="collision-a" style="position:absolute;left:80px;top:160px;width:120px;height:48px">Collision A</button><button id="collision-b" style="position:absolute;left:140px;top:180px;width:120px;height:48px">Collision B</button><button id="obscured-target" style="position:absolute;left:40px;top:260px;width:160px;height:48px">Obscured target</button><div style="position:fixed;left:40px;top:260px;width:160px;height:48px;background:#fff;z-index:20">Focus cover</div>');
    });
    await page.getByRole("button", { name: "Native control", exact: true }).focus();
    const geometry = await measure(page);
    assert(await page.getByRole("button", { name: "Native control", exact: true }).evaluate(element => document.activeElement === element), "measurement restores the original focused control");
    assert(!geometry.clipping.some(item => item.label.includes("Assistive description fixture")), "wholly clipped noninteractive assistive description is not visible clipping");
    assert(!geometry.touch.some(item => item.label === "Associated target"), "associated native checkbox label supplies the effective hit area");
    assert(geometry.touch.some(item => item.label === "Orphan target"), "unlabelled undersized native checkbox remains a failure");
    assert(geometry.clipping.some(item => item.label.includes("Visible clipped fixture must fail")), "genuinely visible clipped text remains a failure");
    assert(geometry.overlap.some(item => [item.a, item.b].every(label => /Collision [AB]/.test(label))), "genuine interactive collision remains a failure");
    await page.locator("#obscured-target").focus();
    const obscured = await measure(page);
    assert(obscured.obscuredFocus.some(item => item.label === "Obscured target"), "focused control fully covered by a fixed overlay remains a failure");
    console.log(`${assertions} browser-serialized UI measurement fixtures passed (harness evidence only, not application acceptance)`);
  } finally {
    await browser.close();
  }
  process.exit(0);
}

function isStrictSeededScan(scan) {
  const consents = scan?.consents;
  return Boolean(
    consents?.seededHistory === true &&
      consents?.demo === true &&
      typeof consents?.seedMarker === "string" &&
      SEED_MARKER.test(consents.seedMarker)
  );
}
function isActualCompletedScan(scan) {
  return Boolean(
    scan?.status === "completed" &&
      scan?.evidence?.executed === true &&
      scan?.evidence?.seededHistory === false &&
      !isStrictSeededScan(scan)
  );
}
function timeValue(value) {
  const parsed = value ? Date.parse(String(value)) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}
function unwrap(value) {
  return value && typeof value === "object" && "data" in value ? value.data : value;
}
async function apiJson(context, pathname) {
  const response = await context.request.get(`${base}${pathname}`, { headers: { Accept: "application/json" } });
  if (!response.ok()) throw new Error(`Read-only API ${pathname} returned ${response.status()}`);
  return unwrap(await response.json());
}
async function resolveActualRouteIds(context) {
  const payload = await apiJson(context, "/api/v1/apps");
  const apps = Array.isArray(payload?.apps) ? payload.apps : [];
  const app = apps.find(item => /chai\s*corner/i.test(String(item.name || ""))) || apps.find(item => /chai/i.test(String(item.origin || "")));
  if (!app?.id) throw new Error("No Chai Corner app was returned for strict actual route resolution.");
  const detail = await apiJson(context, `/api/v1/apps/${encodeURIComponent(app.id)}`);
  const scans = Array.isArray(detail?.scans) ? detail.scans : [];
  const actualScans = scans.filter(isActualCompletedScan).sort((a, b) => timeValue(b.finishedAt || b.createdAt) - timeValue(a.finishedAt || a.createdAt) || Number(b.id) - Number(a.id));
  const scan = actualScans[0];
  if (!scan?.id) throw new Error("No latest actual completed non-seeded scan was returned; seeded history is not a populated-view fallback.");
  const scanDetail = await apiJson(context, `/api/v1/scans/${encodeURIComponent(scan.id)}`);
  const findings = Array.isArray(scanDetail?.findings) ? scanDetail.findings : [];
  const finding = findings.find(item => String(item.scanId) === String(scan.id)) || findings[0];
  if (!finding?.id) throw new Error(`Actual completed scan ${scan.id} returned no finding for the finding-detail route.`);
  routeResolution.status = "resolved";
  routeResolution.ids = {
    appId: String(app.id),
    scanId: String(scan.id),
    findingId: String(finding.id),
    scanFinishedAt: scan.finishedAt || scan.createdAt || null,
    scanEvidence: {
      status: scan.status,
      executed: scan.evidence?.executed === true,
      seededHistory: scan.evidence?.seededHistory === true,
      seedMarker: scan.evidence?.seedMarker || null,
    },
  };
  return routeResolution.ids;
}
function resolveRoute(route, ids) {
  if (!ids) return { ...route };
  let resolved = route.path;
  if (route.dynamic === "app") resolved = resolved.replace("__APP_ID__", ids.appId);
  if (route.dynamic === "scan") resolved = resolved.replace("__SCAN_ID__", ids.scanId);
  if (route.dynamic === "finding") resolved = resolved.replace("__FINDING_ID__", ids.findingId);
  return { ...route, path: resolved, templatePath: route.path };
}
function fixtureMetadata(route, state, ids, source = "read-only API response") {
  const syntheticResponse = ["loading", "error", "empty", "worst-case"].includes(state);
  const populatedActual = !syntheticResponse && route.family === "app" && Boolean(ids);
  return {
    routeId: route.id,
    state,
    source,
    resolvedIds: ids ? { ...ids } : {},
    syntheticResponse,
    seededHistory: populatedActual ? ids.scanEvidence?.seededHistory === true : false,
    actualExecuted: populatedActual ? ids.scanEvidence?.executed === true : false,
    actualExecutedScannerProof: false,
    scannerProof: "not established by UI capture; this is read-only rendering evidence only",
    mutationPolicy: "no database writes, no scanner start, no form submission",
  };
}

async function settled(page, pending) {
  await page.waitForFunction(() => !!document.querySelector("main"), null, { timeout: 10000 });
  await page.evaluate(() => document.fonts?.ready);
  const started = Date.now();
  let stable = 0;
  while (Date.now() - started < 10000) {
    const loading = await page.locator(loadingSelector).count();
    const loadingTitle = await page.locator("main h1").first().textContent().catch(() => "");
    if (!pending.size && !loading && !/^loading\b/i.test(loadingTitle || "")) {
      if (++stable >= 4) return true;
    } else stable = 0;
    await pause(200);
  }
  return false;
}
async function stitched(page, id) {
  const viewport = page.viewportSize();
  let height = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
  for (let y = 0; y < height; y += viewport.height) {
    await page.evaluate(value => scrollTo(0, value), y);
    await pause(120);
  }
  await page.evaluate(() => scrollTo(0, 0));
  await pause(200);
  height = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
  const output = path.join(root, id + ".png");
  await page.screenshot({ path: output, fullPage: true });
  const folder = path.join(root, ".segments", id);
  await fs.mkdir(folder, { recursive: true });
  const parts = [];
  for (let y = 0; y < height; y += viewport.height) {
    await page.evaluate(value => scrollTo(0, value), y);
    await pause(2000);
    const actual = await page.evaluate(() => scrollY);
    const file = path.join(folder, parts.length + ".png");
    await page.screenshot({ path: file });
    parts.push({ file, y, cropTop: y - actual });
  }
  const stitchedOutput = path.join(root, id + "-stitched.png");
  execFileSync("python3", [path.resolve("scripts/stitch-audit.py")], {
    input: JSON.stringify({ width: viewport.width, height, parts, output: stitchedOutput }),
  });
  await fs.rm(folder, { recursive: true, force: true });
  await page.evaluate(() => scrollTo(0, 0));
  return { output, stitchedOutput, segments: parts.length };
}

async function measure(page) {
  return page.evaluate(({ exceptions, seedMarker, loadingSelector }) => {
    const root = document.documentElement;
    const isVisible = element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (innerWidth <= 720 && element.closest(".workspace-sidebar:not(.is-mobile-open)")) return false;
      const clip = style.clip.replace(/\s/g, "");
      const whollyClipped = clip === "rect(0px,0px,0px,0px)" || style.clipPath === "inset(50%)";
      if (whollyClipped && !element.matches('a,button,input,select,textarea,[tabindex]')) return false;
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none" && element.getAttribute("aria-hidden") !== "true";
    };
    const isInert = element => Boolean(element.closest("[inert], [aria-hidden=\"true\"]"));
    const rect = element => {
      const value = element.getBoundingClientRect();
      return { x: value.x, y: value.y, left: value.left, top: value.top, right: value.right, bottom: value.bottom, width: value.width, height: value.height };
    };
    const labelOf = element => (element.getAttribute("aria-label") || element.getAttribute("title") || element.textContent || element.tagName).replace(/\s+/g, " ").trim().slice(0, 100);
    const allowedScroll = element => Boolean(element.closest("pre,code,table,[role=table],.workspace-table-card,.workspace-virtual-table,.workspace-code-editor,.workspace-fix-content,.workspace-command-list,[data-radix-scroll-area-viewport]"));
    const kebab = property => property.replace(/[A-Z]/g, value => `-${value.toLowerCase()}`);
    const propertyAliases = property => {
      const aliases = new Set([property, kebab(property)]);
      const groups = property.startsWith("margin") ? ["margin", "margin-block", "margin-inline", "margin-block-start", "margin-block-end", "margin-inline-start", "margin-inline-end"]
        : property.startsWith("padding") ? ["padding", "padding-block", "padding-inline", "padding-block-start", "padding-block-end", "padding-inline-start", "padding-inline-end"]
          : ["gap"];
      if (property.startsWith("margin") || property.startsWith("padding")) groups.forEach(value => aliases.add(value));
      if (property === "rowGap" || property === "columnGap") aliases.add("gap");
      if (property === "backgroundColor") aliases.add("background");
      if (property.startsWith("border") && property.endsWith("Color")) aliases.add("border");
      if (property === "outlineColor") aliases.add("outline");
      return aliases;
    };
    const activeRules = [];
    const collectRules = (rules, inheritedActive = true) => [...(rules || [])].forEach(rule => {
      let active = inheritedActive;
      if (rule.media?.mediaText) active = active && matchMedia(rule.media.mediaText).matches;
      if (rule.conditionText && !rule.media) {
        try { active = active && CSS.supports(rule.conditionText); } catch { /* unsupported @supports syntax */ }
      }
      if (rule.cssRules) collectRules(rule.cssRules, active);
      if (active && rule.selectorText && rule.style) activeRules.push(rule);
    });
    [...document.styleSheets].forEach(sheet => { try { collectRules(sheet.cssRules); } catch { /* cross-origin stylesheet */ } });
    const sourceCache = new WeakMap();
    const sourceDeclarations = (element, property) => {
      const cached = sourceCache.get(element) || new Map();
      if (cached.has(property)) return cached.get(property);
      const names = propertyAliases(property);
      const sources = [];
      names.forEach(name => {
        const value = element.style?.getPropertyValue(name)?.trim();
        if (value) sources.push({ value, selector: "[style]", inline: true });
      });
      activeRules.forEach(rule => {
        try {
          if (!element.matches(rule.selectorText)) return;
          names.forEach(name => {
            const value = rule.style.getPropertyValue(name)?.trim();
            if (value) sources.push({ value, selector: rule.selectorText.slice(0, 120), inline: false });
          });
        } catch { /* invalid selector in third-party CSS */ }
      });
      cached.set(property, sources);
      sourceCache.set(element, cached);
      return sources;
    };
    const rootStyle = getComputedStyle(root);
    const tokenNames = new Set();
    for (let index = 0; index < rootStyle.length; index += 1) {
      const name = rootStyle.item(index);
      if (name?.startsWith("--")) tokenNames.add(name);
    }
    const variableNames = value => [...String(value).matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)].map(match => match[1]);
    const hasApprovedVariable = sources => sources.some(source => variableNames(source.value).some(name => tokenNames.has(name)));
    const normalizedColorCache = new Map();
    const normalizeColor = value => {
      const key = String(value).trim();
      if (!key || key === "transparent" || key === "none") return key;
      if (normalizedColorCache.has(key)) return normalizedColorCache.get(key);
      const probe = document.createElement("span");
      probe.style.color = key;
      if (!probe.style.color) return key;
      probe.style.position = "fixed";
      probe.style.visibility = "hidden";
      document.body.append(probe);
      const normalized = getComputedStyle(probe).color;
      probe.remove();
      normalizedColorCache.set(key, normalized);
      return normalized;
    };
    const approvedColorValues = new Set();
    tokenNames.forEach(name => {
      const value = rootStyle.getPropertyValue(name).trim();
      if (CSS.supports("color", value)) approvedColorValues.add(normalizeColor(value));
    });
    const declarationIsThirdParty = sources => sources.length > 0 && sources.every(source => /data-sonner|\.cm-|codemirror/i.test(source.selector));
    const samples = box => {
      const x1 = Math.max(box.left + 1, 0), x2 = Math.min(box.right - 1, innerWidth - 1);
      const y1 = Math.max(box.top + 1, 0), y2 = Math.min(box.bottom - 1, innerHeight - 1);
      return [[(x1 + x2) / 2, (y1 + y2) / 2], [x1, y1], [x2, y1], [x1, y2], [x2, y2]].filter(([x, y]) => x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight);
    };
    const obscuredBy = (element, point) => {
      const hit = document.elementFromPoint(point[0], point[1]);
      return Boolean(hit && hit !== element && !element.contains(hit) && !hit.contains(element));
    };
    const fullyObscured = element => {
      const box = element.getBoundingClientRect();
      const points = samples(box);
      return points.length > 0 && points.every(point => obscuredBy(element, point));
    };
    const interactiveSelector = 'a,button,input,select,textarea,[role="button"],[role="tab"],[role="menuitem"],[role="option"],[role="switch"]';
    const interactive = [...document.querySelectorAll(interactiveSelector)].filter(element => isVisible(element) && !isInert(element) && !element.disabled && element.getAttribute("aria-disabled") !== "true");
    const targetBox = element => {
      const own = rect(element);
      if (!element.matches('input[type="checkbox"],input[type="radio"]')) return own;
      const labels = [...(element.labels || [])].filter(label => isVisible(label) && !isInert(label));
      const boxes = [own, ...labels.map(rect)];
      return boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    };
    const nodes = [...document.querySelectorAll('main *,header *,footer *,[role="dialog"] *')].filter(isVisible);
    const outside = nodes.filter(element => {
      const value = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (style.position === "absolute" || allowedScroll(element) || element.closest('[role="dialog"]')) return false;
      return value.right > innerWidth + 2 || value.left < -2;
    }).slice(0, 30).map(element => ({ tag: element.tagName, cls: String(element.className), text: (element.textContent || "").slice(0, 60), box: rect(element) }));
    const phoneTouch = innerWidth < 768 ? interactive.filter(element => {
      if (element.matches(".skip-link")) return false;
      const value = targetBox(element);
      return value.height < 44 || value.width < 44;
    }).slice(0, 50).map(element => ({ tag: element.tagName, label: labelOf(element), box: targetBox(element) })) : [];
    const desktopTouch = innerWidth >= 768 ? interactive.filter(element => {
      const value = targetBox(element);
      return value.height < 24 || value.width < 24;
    }).slice(0, 50).map(element => ({ tag: element.tagName, label: labelOf(element), box: targetBox(element) })) : [];
    const pageShell = document.querySelector(".workspace-page") || document.querySelector("main");
    const alignment = [];
    if (pageShell) {
      const shell = pageShell.getBoundingClientRect();
      [...pageShell.children].filter(isVisible).forEach(element => {
        const value = element.getBoundingClientRect();
        if (value.left < shell.left - 1 || value.right > shell.right + 1) alignment.push({ type: "child-outside-page", label: labelOf(element), box: rect(element), parent: rect(pageShell) });
      });
    }
    const overlap = [];
    const intersect = (a, b) => {
      const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right), top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
      return Math.max(0, right - left) * Math.max(0, bottom - top);
    };
    const intersectionBox = (a, b) => ({ left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) });
    const hitObscures = (element, box) => {
      const points = samples(box);
      return points.length > 0 && points.every(point => obscuredBy(element, point));
    };
    for (let i = 0; i < interactive.length; i += 1) {
      for (let j = i + 1; j < interactive.length; j += 1) {
        const a = interactive[i], b = interactive[j];
        if (a.contains(b) || b.contains(a)) continue;
        if (a.closest("label") && a.closest("label") === b.closest("label")) continue;
        if (a.closest("[role=dialog]") !== b.closest("[role=dialog]")) continue;
        const aBox = a.getBoundingClientRect(), bBox = b.getBoundingClientRect();
        const area = intersect(aBox, bBox);
        const smaller = Math.min(aBox.width * aBox.height, bBox.width * bBox.height);
        const collisionBox = intersectionBox(aBox, bBox);
        const aBlocked = hitObscures(a, collisionBox), bBlocked = hitObscures(b, collisionBox);
        if (area > 4 && area / Math.max(1, smaller) > 0.02 && (aBlocked || bBlocked)) overlap.push({ a: labelOf(a), b: labelOf(b), area, reason: aBlocked && bBlocked ? "mutually-obscured" : "hit-test-obscured" });
      }
    }
    const floatingOverlap = [];
    const offscreenIntentional = [];
    [...document.querySelectorAll("*")].filter(element => isVisible(element) && ["fixed", "sticky"].includes(getComputedStyle(element).position)).forEach(floating => {
      const floatingBox = floating.getBoundingClientRect();
      const position = getComputedStyle(floating).position;
      const intersectsViewport = floatingBox.right > 0 && floatingBox.left < innerWidth && floatingBox.bottom > 0 && floatingBox.top < innerHeight;
      if (position === "sticky" && intersectsViewport && (floatingBox.left < 0 || floatingBox.right > innerWidth || floatingBox.top < 0 || floatingBox.bottom > innerHeight)) {
        offscreenIntentional.push({ tag: floating.tagName, label: labelOf(floating), position, reason: "sticky-partially-extends; scroll can reveal remaining content", box: rect(floating) });
      }
      const covered = interactive.filter(target => !floating.contains(target) && intersect(floatingBox, target.getBoundingClientRect()) > 12 && hitObscures(target, intersectionBox(floatingBox, target.getBoundingClientRect())));
      if (covered.length) floatingOverlap.push({ floating: labelOf(floating), covered: covered.slice(0, 8).map(labelOf), box: rect(floating), reason: "focusable-target-obscured-by-floating-layer" });
    });
    const active = document.activeElement;
    const obscuredFocus = active && active !== document.body && active.matches?.(interactiveSelector) && isVisible(active) && !isInert(active) && fullyObscured(active)
      ? [{ label: labelOf(active), box: rect(active), reason: "last-focused-control-is-covered" }]
      : [];
    const offscreenFixed = [...document.querySelectorAll("*")].filter(element => isVisible(element) && ["fixed", "sticky"].includes(getComputedStyle(element).position) && !element.matches(".skip-link")).filter(element => {
      const value = element.getBoundingClientRect();
      const position = getComputedStyle(element).position;
      const intersectsViewport = value.right > 0 && value.left < innerWidth && value.bottom > 0 && value.top < innerHeight;
      return position === "fixed" ? value.left < -1 || value.right > innerWidth + 1 || value.top < -1 || value.bottom > innerHeight + 1 : !intersectsViewport;
    }).slice(0, 30).map(element => ({ tag: element.tagName, label: labelOf(element), position: getComputedStyle(element).position, classification: getComputedStyle(element).position === "fixed" && element.closest('[role="dialog"], [data-radix-dialog-content]') ? "fixed-dialog-offscreen" : "offscreen-fixed-layer", box: rect(element) }));
    const inertFocus = active && active !== document.body && isInert(active) ? [{ label: labelOf(active), box: rect(active) }] : [];
    const clipping = [];
    nodes.filter(element => (element.textContent || "").trim() && !allowedScroll(element) && !element.matches(".skip-link")).forEach(element => {
      const style = getComputedStyle(element);
      if (element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1) return;
      const intentional = style.textOverflow === "ellipsis" && (element.title || element.getAttribute("aria-label"));
      const wrapping = style.overflowWrap === "anywhere" || style.wordBreak === "break-word";
      if (!intentional && !wrapping && (style.overflow === "hidden" || style.overflowX === "hidden" || style.overflowY === "hidden")) clipping.push({ label: labelOf(element), scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, box: rect(element) });
    });
    const tokenValues = ["--s4", "--s8", "--s12", "--s16", "--s20", "--s24", "--s32", "--s40", "--s56", "--s80"].map(name => parseFloat(rootStyle.getPropertyValue(name))).filter(Number.isFinite);
    const spacingMismatches = [];
    const spacingProps = ["marginTop", "marginRight", "marginBottom", "marginLeft", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "gap", "rowGap", "columnGap"];
    nodes.slice(0, 4000).forEach(element => {
      const style = getComputedStyle(element);
      spacingProps.forEach(property => {
        const value = parseFloat(style[property]);
        if (!Number.isFinite(value) || value === 0 || tokenValues.some(token => Math.abs(token - value) < 0.5)) return;
        if (exceptions.tokens.some(exception => exception.includes("native") && element.matches("input,select,textarea,button"))) return;
        const sources = sourceDeclarations(element, property);
        const tokenDerived = value < 0 && hasApprovedVariable(sources) && sources.some(source => /(?:calc|var\()/i.test(source.value));
        if (tokenDerived) return;
        spacingMismatches.push({ property, value, tag: element.tagName, cls: String(element.className).slice(0, 80), source: sources[0]?.value || null });
      });
    });
    const typeValues = [12, 13, 15, 16, 20, 28, 40, 64];
    const typeMismatches = [];
    nodes.filter(element => (element.textContent || "").trim()).slice(0, 4000).forEach(element => {
      const style = getComputedStyle(element);
      const size = parseFloat(style.fontSize);
      if (Number.isFinite(size) && !typeValues.some(value => Math.abs(value - size) < 0.5) && !element.matches("svg,code,pre")) typeMismatches.push({ size, tag: element.tagName, label: labelOf(element) });
    });
    const cssRules = [];
    const colorNodes = [...new Set([document.body, ...nodes])].filter(isVisible);
    const paintedProperties = [
      ["color", style => true],
      ["backgroundColor", style => !["transparent", "rgba(0, 0, 0, 0)"].includes(style.backgroundColor)],
      ["borderTopColor", style => style.borderTopStyle !== "none" && parseFloat(style.borderTopWidth) > 0],
      ["borderRightColor", style => style.borderRightStyle !== "none" && parseFloat(style.borderRightWidth) > 0],
      ["borderBottomColor", style => style.borderBottomStyle !== "none" && parseFloat(style.borderBottomWidth) > 0],
      ["borderLeftColor", style => style.borderLeftStyle !== "none" && parseFloat(style.borderLeftWidth) > 0],
      ["outlineColor", style => style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0],
      ["boxShadow", style => style.boxShadow !== "none"],
    ];
    colorNodes.slice(0, 4000).forEach(element => {
      const style = getComputedStyle(element);
      paintedProperties.forEach(([property, paints]) => {
        if (!paints(style)) return;
        const computed = style[property];
        const sources = sourceDeclarations(element, property);
        if (!sources.length || declarationIsThirdParty(sources)) return;
        const normalized = property === "boxShadow" ? computed : normalizeColor(computed);
        const approved = approvedColorValues.has(normalized) || hasApprovedVariable(sources);
        if (!approved) cssRules.push({ tag: element.tagName, selector: sources[0].selector, property, value: String(computed).slice(0, 140), source: sources[0].value.slice(0, 140), rendered: true });
      });
    });
    const media = [];
    [...document.querySelectorAll("img,canvas,video")].filter(isVisible).forEach(element => {
      const value = element.getBoundingClientRect(), style = getComputedStyle(element);
      const hasBox = value.width > 0 && value.height > 0 && (style.aspectRatio !== "auto" || value.width > 0 && value.height > 0);
      const intrinsicRatio = element instanceof HTMLImageElement && element.naturalWidth && element.naturalHeight ? element.naturalWidth / element.naturalHeight : null;
      const displayedRatio = value.width / Math.max(1, value.height);
      const covered = style.objectFit === "cover";
      if (!hasBox || (intrinsicRatio && !covered && Math.abs(displayedRatio - intrinsicRatio) / intrinsicRatio > 0.02)) media.push({ tag: element.tagName, src: element.getAttribute("src") || "inline", hasBox, intrinsicRatio, displayedRatio, objectFit: style.objectFit });
      if (element instanceof HTMLImageElement && !element.hasAttribute("alt")) media.push({ tag: "IMG", src: element.getAttribute("src") || "inline", issue: "missing-alt" });
    });
    const focusables = [...document.querySelectorAll(interactiveSelector)].filter(element => isVisible(element) && !isInert(element));
    const focusRuleCount = [...document.styleSheets].reduce((count, sheet) => { try { return count + [...(sheet.cssRules || [])].filter(rule => rule.cssText.includes(":focus-visible")).length; } catch { return count; } }, 0);
    const focusMissing = [];
    try {
      focusables.slice(0, 300).forEach(element => {
        element.focus({ preventScroll: true });
        const style = getComputedStyle(element);
        if (document.activeElement === element && focusRuleCount === 0 && style.outlineStyle === "none" && style.boxShadow === "none") focusMissing.push(labelOf(element));
      });
    } finally {
      if (active && active !== document.body && active.isConnected) active.focus({ preventScroll: true });
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motionViolations = reduced ? nodes.filter(element => { const style = getComputedStyle(element); return style.animationName !== "none" || parseFloat(style.transitionDuration) > 0; }).slice(0, 30).map(labelOf) : [];
    const perf = window.__kotePerf || {};
    const text = document.body.innerText || "";
    const redactionViolations = [];
    if (/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}\b/.test(text)) redactionViolations.push("provider-like key");
    if (/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9._-]{20,}\.[A-Za-z0-9._-]{20,}\b/.test(text)) redactionViolations.push("JWT-like token");
    if (/\bBearer\s+[A-Za-z0-9._~-]{20,}\b/i.test(text)) redactionViolations.push("bearer token");
    if (new RegExp(`${seedMarker}[^…\\s]{9,}`, "i").test(text)) redactionViolations.push("unmasked seed marker payload");
    const headingCount = document.querySelectorAll("main h1").length;
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 2,
      scrollWidth: document.documentElement.scrollWidth,
      outside,
      phoneTouch,
      desktopTouch,
      touch: [...phoneTouch, ...desktopTouch],
      clipping,
      overlap,
      floatingOverlap,
      offscreenIntentional,
      offscreenFixed,
      obscuredFocus,
      inertFocus,
      alignment,
      spacing: { examined: nodes.length, mismatches: spacingMismatches.slice(0, 50), tokenValues },
      typography: { examined: nodes.length, mismatches: typeMismatches.slice(0, 50), allowed: typeValues },
      colors: { examined: cssRules.length, mismatches: cssRules.slice(0, 50), exceptions: exceptions.tokens },
      media: { examined: document.querySelectorAll("img,canvas,video").length, mismatches: media.slice(0, 50) },
      focus: { examined: focusables.length, focusRuleCount, missing: focusMissing.slice(0, 50), method: "programmatic focus plus :focus-visible stylesheet inspection" },
      reducedMotion: { examined: reduced, violations: motionViolations },
      cls: Number(perf.cls || 0),
      longTasks: Array.isArray(perf.longTasks) ? perf.longTasks : [],
      redaction: { checked: true, violations: redactionViolations },
      headingCount,
      credit: text.includes("mydesignnexus"),
      fullCredit: text.includes("Design & developed by mydesignnexus") || location.pathname.startsWith("/r/") || location.pathname.startsWith("/checked/"),
      contact: text.includes("+91 8861 241984") || location.pathname.startsWith("/r/") || location.pathname.startsWith("/checked/"),
      heading: document.querySelector("main h1")?.textContent || "",
      loading: Boolean(document.querySelector(loadingSelector)) || /^loading\b/i.test(document.querySelector("main h1")?.textContent || ""),
      deadPlaceholder: /coming soon|lorem ipsum|endpoint unavailable|not exposed by|Finding without a title|Progress is not returned/i.test(text),
    };
  }, { exceptions: AUDIT_EXCEPTIONS, seedMarker: "seeded-history-v1", loadingSelector });
}

async function annotate(page, layout, id) {
  const boxes = [...layout.outside, ...layout.touch, ...layout.clipping, ...layout.overlap].map(item => item.box).filter(Boolean);
  if (!boxes.length) return undefined;
  await page.evaluate(items => {
    for (const value of items) {
      const element = document.createElement("div");
      element.dataset.auditAnnotation = "true";
      element.setAttribute("aria-hidden", "true");
      Object.assign(element.style, { position: "absolute", pointerEvents: "none", left: `${value.x + scrollX}px`, top: `${value.y + scrollY}px`, width: `${value.width}px`, height: `${value.height}px`, outline: "2px solid var(--critical)", zIndex: "10000" });
      document.body.append(element);
    }
  }, boxes);
  const output = path.join(root, id + "-annotated.png");
  await page.screenshot({ path: output, fullPage: true });
  await page.locator("[data-audit-annotation]").evaluateAll(nodes => nodes.forEach(node => node.remove()));
  return output;
}

function appendMismatches(errors, layout, state) {
  if (state === "loading") return;
  if (layout.overflow) errors.push(`PAGE_OVERFLOW scrollWidth=${layout.scrollWidth}`);
  if (layout.outside.length) errors.push(`OUTSIDE_VIEWPORT ${layout.outside.length}`);
  if (layout.clipping.length) errors.push(`CLIPPING ${layout.clipping.length}`);
  if (layout.overlap.length) errors.push(`INTERACTIVE_OVERLAP ${layout.overlap.length}`);
  if (layout.floatingOverlap.length) errors.push(`STICKY_OR_FLOATING_COVERAGE ${layout.floatingOverlap.length}`);
  if (layout.offscreenFixed.length) errors.push(`FIXED_STICKY_OFFSCREEN ${layout.offscreenFixed.length}`);
  if (layout.obscuredFocus.length) errors.push(`FOCUSED_CONTROL_OBSCURED ${layout.obscuredFocus.length}`);
  if (layout.inertFocus.length) errors.push(`INERT_ELEMENT_FOCUSED ${layout.inertFocus.length}`);
  if (layout.alignment.length) errors.push(`ALIGNMENT ${layout.alignment.length}`);
  if (layout.phoneTouch.length) errors.push(`PHONE_TARGET_LT_44 ${layout.phoneTouch.length}`);
  if (layout.desktopTouch.length) errors.push(`DESKTOP_TARGET_LT_24 ${layout.desktopTouch.length}`);
  if (layout.spacing.mismatches.length) errors.push(`NON_TOKEN_SPACING ${layout.spacing.mismatches.length}`);
  if (layout.typography.mismatches.length) errors.push(`NON_TOKEN_TYPE_SIZE ${layout.typography.mismatches.length}`);
  if (layout.colors.mismatches.length) errors.push(`NON_TOKEN_COLOR ${layout.colors.mismatches.length}`);
  if (layout.media.mismatches.length) errors.push(`MEDIA_DIMENSION_OR_ALT ${layout.media.mismatches.length}`);
  if (layout.focus.missing.length) errors.push(`FOCUS_RING ${layout.focus.missing.length}`);
  if (layout.reducedMotion.violations.length) errors.push(`REDUCED_MOTION ${layout.reducedMotion.violations.length}`);
  if (layout.cls > 0.05) errors.push(`CLS_OVER_BUDGET ${layout.cls.toFixed(4)}`);
  if (layout.longTasks.some(task => Number(task.duration) > 50)) errors.push(`LONG_TASK_OVER_50MS ${layout.longTasks.filter(task => Number(task.duration) > 50).length}`);
  if (layout.redaction.violations.length) errors.push(`REDACTION ${layout.redaction.violations.join(",")}`);
  if (layout.deadPlaceholder) errors.push("DEAD_PLACEHOLDER_TEXT");
  if (layout.headingCount > 1) errors.push(`MULTIPLE_MAIN_H1 ${layout.headingCount}`);
}

async function task(width, height, theme, ids) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", timezoneId: "Asia/Kolkata" });
  await context.addInitScript(() => {
    localStorage.setItem("kt-theme", "light");
    window.__kotePerf = { cls: 0, longTasks: [], observers: { cls: false, longTask: false } };
    try {
      if (PerformanceObserver.supportedEntryTypes?.includes("layout-shift")) {
        window.__kotePerf.observers.cls = true;
        new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__kotePerf.cls += entry.value || 0; }).observe({ type: "layout-shift", buffered: true });
      }
      if (PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
        window.__kotePerf.observers.longTask = true;
        new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__kotePerf.longTasks.push({ duration: entry.duration, startTime: entry.startTime }); }).observe({ type: "longtask", buffered: true });
      }
    } catch { /* capability is reported as not-examined */ }
  });
  await context.addInitScript(themeValue => {
    localStorage.setItem("kt-theme", themeValue);
    document.addEventListener("DOMContentLoaded", () => document.documentElement.classList.toggle("dark", themeValue === "dark"));
  }, theme);
  await context.route("**/manus-storage/**", async route => {
    try {
      const url = new URL(route.request().url());
      await route.fulfill({ response: await context.request.get(assetOrigin + url.pathname) });
    } catch { await route.abort(); }
  });
  const page = await context.newPage();
  const pending = new Set();
  let errors = [];
  let apiErrors = [];
  let fixture = false;
  page.on("request", request => { if (request.url().includes("/api/v1/") && !request.url().includes("/stream")) pending.add(request); });
  page.on("requestfinished", request => pending.delete(request));
  page.on("requestfailed", request => pending.delete(request));
  page.on("pageerror", error => errors.push(error.message.slice(0, 240)));
  page.on("response", response => {
    if (!fixture && response.url().includes("/api/v1/") && response.status() >= 400 && !new URL(response.url()).pathname.startsWith("/api/v1/share/")) {
      apiErrors.push({ path: new URL(response.url()).pathname.replace(/\/(?:r|share|invite|reset-password)\/[^/]+/g, "/[REDACTED]"), status: response.status() });
    }
  });
  async function login(email) {
    const response = await context.request.post(`${base}/api/v1/auth/login`, { headers: { Origin: base }, data: { email, password: process.env.KOTE_DEMO_PASSWORD || "Demo@12345" } });
    if (response.status() !== 200) throw new Error(`Audit login failed: ${response.status()}`);
  }
  async function capture(route, state = "populated", source = "read-only API response") {
    const id = `${route.id.toLowerCase()}-${route.path.slice(1).replace(/[^a-z0-9-]/gi, "-") || "landing"}-${state}-${width}-${theme}`;
      const captureErrors = [];
      try {
        await page.evaluate(themeValue => document.documentElement.classList.toggle("dark", themeValue === "dark"), theme);
        if (state === "populated" && !(await settled(page, pending))) captureErrors.push("DATA_NOT_SETTLED_WITHIN_10_SECONDS");
        await page.evaluate(() => scrollTo(0, 0));
        await pause(120);
        const layout = await measure(page);
      if (state === "populated" && layout.loading) captureErrors.push("LOADING_IS_NOT_POPULATED");
      if (state === "loading" && !layout.loading) captureErrors.push("LOADING_FIXTURE_DID_NOT_RENDER");
      if (state === "error" && !(await page.locator('[role="alert"]').count())) captureErrors.push("ERROR_FIXTURE_DID_NOT_RENDER");
      if (state === "empty" && !(await page.getByText("No apps registered yet", { exact: true }).count())) captureErrors.push("EMPTY_FIXTURE_DID_NOT_RENDER");
      appendMismatches(captureErrors, layout, state);
      if (!layout.credit || !layout.fullCredit || !layout.contact) captureErrors.push("CREDIT_OR_CONTACT_MISSING");
      const axe = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map(violation => ({ id: violation.id, impact: violation.impact, nodes: violation.nodes.map(node => ({ target: node.target, summary: node.failureSummary })).slice(0, 8) }));
      const shots = state === "populated" ? await stitched(page, id) : { output: path.join(root, id + ".png") };
      if (state !== "populated") await page.screenshot({ path: shots.output, fullPage: true });
      const annotatedOutput = await annotate(page, layout, id);
      const perf = await page.evaluate(() => window.__kotePerf || {});
      const notExamined = [];
      if (!perf.observers?.cls) notExamined.push("CLS observer unavailable; a zero value is not a performance pass.");
      if (!perf.observers?.longTask) notExamined.push("Long Tasks observer unavailable; an empty list is not a performance pass.");
      results.push({ id, routeId: route.id, route: route.path, templateRoute: route.templatePath || route.path, state, width, height, theme, fixtureMetadata: fixtureMetadata(route, state, ids, source), ...layout, performance: { cls: layout.cls, longTasks: layout.longTasks, observers: perf.observers || { cls: false, longTask: false }, scope: "Development-source diagnostic; cumulative entries may include audit instrumentation. Not an isolated production interaction baseline." }, axe, errors: [...new Set([...errors, ...captureErrors])], apiErrors: [...apiErrors], notExamined, manualNeeded: MANUAL_NEEDED, ...shots, annotatedOutput });
      console.log(`${route.id} ${route.path} ${state} ${width}x${height} ${theme}: overflow=${layout.overflow} clip=${layout.clipping.length} overlap=${layout.overlap.length} touch=${layout.touch.length} axe=${axe.length} errors=${new Set([...errors, ...captureErrors]).size}`);
    } catch (error) {
      results.push({ id, routeId: route.id, route: route.path, state, width, height, theme, fixtureMetadata: fixtureMetadata(route, state, ids, source), notExamined: [error.message.slice(0, 240)], manualNeeded: MANUAL_NEEDED, error: error.message.slice(0, 240) });
      console.log(`NOT-EXAMINED ${route.id} ${route.path}: ${error.message.slice(0, 120)}`);
    }
    await fs.writeFile(path.join(root, "ui-results.json"), JSON.stringify(results, null, 2) + "\n");
  }
  try {
    await login("owner@pixelkatte.demo");
    const resolvedAppRoutes = selectedRoutes.filter(route => route.family === "app" && (!route.dynamic || ids)).map(route => resolveRoute(route, ids));
    for (const route of selectedRoutes.filter(item => item.family === "public" || item.family === "demo")) {
      errors = []; apiErrors = []; pending.clear(); fixture = route.path.startsWith("/r/") || route.path.startsWith("/reset-password/") || route.path.startsWith("/invite/");
      await page.goto(base + route.path, { waitUntil: "domcontentloaded", timeout: 25000 });
      await capture(route);
    }
    for (const route of resolvedAppRoutes) {
      errors = []; apiErrors = []; pending.clear(); fixture = false;
      await page.goto(base + route.path, { waitUntil: "domcontentloaded", timeout: 25000 });
      await capture(route, "populated");
      if (states && route.id === "A-01") {
        await page.keyboard.press("Control+k"); await pause(250); await capture(route, "command-dialog", "bounded read-only UI state"); await page.keyboard.press("Escape");
        const account = page.getByRole("button", { name: /account menu/i }).first();
        if (await account.count()) { await account.click(); await pause(150); await capture(route, "account-menu", "bounded read-only UI state"); await page.keyboard.press("Escape"); }
        if (width < 768) {
          const more = page.getByRole("button", { name: /more workspace views/i }).first();
          if (await more.count()) { await more.click(); await page.evaluate(() => scrollTo(0, 0)); await pause(400); await capture(route, "more-sheet", "bounded read-only UI state"); await page.keyboard.press("Escape"); }
          else { errors.push("MORE_SHEET_CONTROL_MISSING"); }
        }
      }
    }
    if (states) {
      const appRoute = resolvedAppRoutes.find(route => route.id === "A-01");
      if (appRoute) {
        for (const kind of ["loading", "error", "empty"]) {
          errors = []; apiErrors = []; pending.clear(); fixture = true;
          const pattern = "**/api/v1/dashboard";
          await context.route(pattern, async route => {
            if (kind === "loading") { await pause(5000); await route.continue(); }
            else if (kind === "error") await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "AUDIT_FIXTURE", message: "Retryable audit-only error." } }) });
            else await route.fulfill({ contentType: "application/json", body: JSON.stringify({ apps: [], findings: [], scans: [], activity: [], stats: { totalApps: 0, openFindings: 0, criticalFindings: 0, highFindings: 0, scansThisMonth: 0 } }) });
          });
          await page.goto(base + appRoute.path, { waitUntil: "domcontentloaded" });
          if (kind === "loading") { await page.locator(loadingSelector).first().waitFor({ timeout: 10000 }); await pause(350); } else await settled(page, pending);
          await capture(appRoute, kind, "audit-only API boundary override");
          await context.unroute(pattern);
        }
      }
    }
    if (stress && ids?.findingId) {
      errors = []; apiErrors = []; pending.clear(); fixture = true;
      const target = `/api/v1/findings/${ids.findingId}`;
      await context.route(`**${target}`, async route => {
        const response = await route.fetch();
        const payload = await response.json();
        if (payload.finding) {
          payload.finding.explanation = "This is an audit-only long explanation. ".repeat(52).slice(0, 2000);
          payload.rule = { ...payload.rule, explanation: payload.finding.explanation };
          payload.finding.evidenceRedacted = { masked: "ABCD…WXYZ", source: "const fixture=" + "x".repeat(50000) };
          payload.finding.location = { path: "/src/ಕನ್ನಡ-ऐप/" + "unbroken-segment".repeat(50) };
        }
        await route.fulfill({ response, json: payload });
      });
      const findingRoute = resolveRoute(routeCatalog.find(route => route.id === "A-09"), ids);
      await page.goto(base + findingRoute.path, { waitUntil: "domcontentloaded" });
      await settled(page, pending);
      await capture(findingRoute, "worst-case", "audit-only bounded response interception");
      await context.unroute(`**${target}`);
    }
  } finally { await context.close(); }
}

try {
  let ids;
  try {
    const resolverContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
    try {
      const response = await resolverContext.request.post(`${base}/api/v1/auth/login`, { headers: { Origin: base }, data: { email: "owner@pixelkatte.demo", password: process.env.KOTE_DEMO_PASSWORD || "Demo@12345" } });
      if (!response.ok()) throw new Error(`Route resolver login failed: ${response.status()}`);
      ids = await resolveActualRouteIds(resolverContext);
    } finally { await resolverContext.close(); }
  } catch (error) {
    routeResolution.status = "not-examined";
    routeResolution.notExamined.push(error.message);
    console.error(`Route resolution not examined: ${error.message}`);
  }
  const units = matrix.flatMap(([width, height]) => ["light", "dark"].map(theme => () => task(width, height, theme, ids)));
  for (let index = 0; index < units.length; index += 2) await Promise.all(units.slice(index, index + 2).map(run => run()));
} finally {
  await browser.close();
  await fs.writeFile(path.join(root, "ui-results.json"), JSON.stringify({ routeResolution, results }, null, 2) + "\n");
}

const failures = results.filter(result => result.error || result.overflow || result.outside?.length || result.touch?.length || result.clipping?.length || result.overlap?.length || result.floatingOverlap?.length || result.offscreenFixed?.length || result.obscuredFocus?.length || result.inertFocus?.length || result.alignment?.length || result.spacing?.mismatches?.length || result.typography?.mismatches?.length || result.colors?.mismatches?.length || result.media?.mismatches?.length || result.focus?.missing?.length || result.reducedMotion?.violations?.length || result.cls > 0.05 || result.longTasks?.some(task => Number(task.duration) > 50) || result.redaction?.violations?.length || result.errors?.length || result.apiErrors?.length || !result.credit || !result.fullCredit || !result.contact || result.deadPlaceholder || result.axe?.some(violation => ["serious", "critical"].includes(violation.impact)));
const notExamined = [...routeResolution.notExamined, ...results.flatMap(result => result.notExamined || [])];
let md = [
  "<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->",
  "# Settled UI audit execution",
  "",
  "Route resolution: **" + routeResolution.status + "**. Canonical badge route is /checked/seeded-v1-app-1; populated scan/finding routes require the latest completed scan with strict non-seeded evidence and never fall back to 1. " + results.length + " captures; " + failures.length + " failed captures; " + notExamined.length + " not-examined items. This is not a complete Section 15 acceptance: manual screen-reader/expert review, all seven viewports when --quick is used, visual scores, PDF review, and any unsupported route/control remain explicit gaps.",
  "",
  "## Route resolution evidence",
  "",
  "actualExecutedScannerProof is always false: UI capture metadata is not scanner execution proof.",
  "",
  JSON.stringify(routeResolution, null, 2),
  "",
  "## Documented exceptions",
  "",
  ...Object.entries(AUDIT_EXCEPTIONS).flatMap(([key, values]) => ["### " + key, ...values.map(value => "- " + value), ""]),
  "|Route ID|Screen|State|Viewport|Theme|Overflow|Clip|Overlap|Touch|CLS|Long tasks|Axe|Errors|Credit/contact|",
  "|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|",
].join("\n");
for (const result of results) md += `|${result.routeId || "—"}|${result.route || "—"}|${result.state || "—"}|${result.width || "—"}×${result.height || "—"}|${result.theme || "—"}|${result.overflow ?? result.error ?? "—"}|${result.clipping?.length ?? "—"}|${result.overlap?.length ?? "—"}|${result.touch?.length ?? "—"}|${result.cls ?? "—"}|${result.longTasks?.filter(task => Number(task.duration) > 50).length ?? "—"}|${result.axe?.length ?? "—"}|${result.errors?.length ?? "—"}|${Boolean(result.credit && result.contact)}|\n`;
md += `\n## Not examined / manual needed\n\n${notExamined.length ? notExamined.map(value => `- ${value}`).join("\n") : "- No runtime not-examined items were recorded in this invocation."}\n\n${MANUAL_NEEDED.map(value => `- Manual needed: ${value}.`).join("\n")}\n\n## Coverage honesty\n\nThis runner preserves overflow, outside-viewport, touch-target, axe, credit/contact, API-error, placeholder, and redaction checks. It additionally measures clipping, interactive overlap, sticky/fixed offscreen constraints, inert focus, token-backed spacing/type/color declarations, alignment, media boxes, focus style coverage, reduced-motion behavior, CLS, and long tasks. It does not claim screen-reader expertise, a complete 15/15 pass, or scanner execution merely because a populated API response renders.\n`;
await fs.writeFile(path.join(root, "UI_AUDIT_EXECUTION.md"), md);
console.log(`${results.length} captures; ${failures.length} failed; ${notExamined.length} not-examined; routeResolution=${routeResolution.status}`);
process.exitCode = failures.length || notExamined.length ? 1 : 0;
