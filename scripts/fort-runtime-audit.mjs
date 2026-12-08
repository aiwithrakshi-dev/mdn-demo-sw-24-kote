/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";

const base = (process.env.KOTE_BASE_URL || "http://127.0.0.1:3000").replace(
  /\/$/,
  ""
);
const assetOrigin = process.env.KOTE_ASSET_ORIGIN;
const out = path.resolve(process.env.KOTE_FORT_OUT || "audit/fort-runtime-v1");
await fs.mkdir(out, { recursive: true });
for (const file of ["results.json", "results.partial.json"]) {
  const exists = await fs.access(path.join(out, file)).then(() => true, error => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
  if (exists) throw new Error(`Fort evidence already exists in ${out}; choose a fresh KOTE_FORT_OUT.`);
}
const checks = [];
const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function assert(value, code) {
  if (!value) throw new Error(code);
}
async function checkpoint(name, operation) {
  try {
    const details = await operation();
    checks.push({ name, status: "pass", details });
    console.log(`PASS ${name}`);
  } catch (error) {
    const page = browser.contexts().at(-1)?.pages().at(-1);
    let diagnostic;
    if (page && !page.isClosed()) {
      diagnostic = await page.evaluate(() => ({
        scrollY: window.scrollY,
        preview: document.querySelector(".fort-preview")?.getBoundingClientRect().toJSON(),
        canvas: document.querySelector(".fort-preview canvas")?.getBoundingClientRect().toJSON(),
        previewMarkup: document.querySelector(".fort-preview")?.innerHTML.slice(0, 1600),
        toggle: document.querySelector(".fort-explore")?.textContent,
      })).catch(() => undefined);
      await page.screenshot({ path: path.join(out, `${name}-failure.png`), fullPage: true }).catch(() => undefined);
    }
    checks.push({
      name,
      status: "fail",
      error: String(error.message).slice(0, 240),
      diagnostic,
    });
    console.error(`FAIL ${name}: ${String(error.message).slice(0, 180)}`);
  }
  await fs.writeFile(
    path.join(out, "results.partial.json"),
    JSON.stringify({ checks, errors }, null, 2) + "\n"
  );
}
async function contextFor(options = {}) {
  const {
    memory = 8,
    saveData = false,
    noWebGL = false,
    ...contextOptions
  } = options;
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "no-preference",
    ...contextOptions,
  });
  await context.addInitScript(
    ({ memory, saveData, noWebGL }) => {
      Object.defineProperty(navigator, "deviceMemory", {
        configurable: true,
        get: () => memory,
      });
      Object.defineProperty(navigator, "connection", {
        configurable: true,
        get: () => ({ saveData }),
      });
      localStorage.setItem("kt-theme", "light");
      if (noWebGL) {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          if (String(type).startsWith("webgl")) return null;
          return original.call(this, type, ...args);
        };
      }
    },
    { memory, saveData, noWebGL }
  );
  if (assetOrigin)
    await context.route("**/manus-storage/**", async route => {
      try {
        const url = new URL(route.request().url());
        await route.fulfill({
          response: await context.request.get(assetOrigin + url.pathname),
        });
      } catch {
        await route.abort();
      }
    });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", error =>
    errors.push({ kind: "pageerror", message: error.message.slice(0, 240) })
  );
  page.on("console", message => {
    if (message.type() === "error")
      errors.push({ kind: "console", message: message.text().slice(0, 240) });
  });
  return { context, page };
}
async function inspectScene(page) {
  return page.evaluate(async () => {
    const canvas = document.querySelector(".fort-preview canvas");
    if (!canvas) return { canvas: false };
    const source = await (
      await fetch("/src/components/kote/FortScene.tsx")
    ).text();
    const match = source.match(
      /from\s*["']([^"']*react-three_fiber[^"']*)["']/
    );
    if (!match) throw new Error("DEV_R3F_MODULE_URL_NOT_FOUND");
    const module = await import(new URL(match[1], location.origin).href);
    const root = module._roots.get(canvas);
    const state = root?.store?.getState();
    if (!state) throw new Error("LIVE_R3F_ROOT_NOT_FOUND");
    const meshes = [];
    const lights = [];
    state.scene.traverse(item => {
      if (item.isLight) lights.push({ type: item.type, color: item.color.getHexString(), intensity: item.intensity });
      if (item.isMesh)
        meshes.push({
          type: item.type,
          instanced: item.isInstancedMesh === true,
          count: item.isInstancedMesh ? item.count : 1,
          color: item.material?.color?.getHexString(),
          geometry: item.geometry?.type,
        });
    });
    const turntable = state.scene.children.find(child => child.isGroup);
    const style = getComputedStyle(document.documentElement);
    const token = name => style.getPropertyValue(name).trim().replace(/^#/, "").toLowerCase();
    const dark = document.documentElement.classList.contains("dark");
    const expectedMaterialColors = [token(dark ? "--ink-2" : "--line"), token(dark ? "--ink-2" : "--surface-2"), token("--primary"), token("--medium"), token("--ink")];
    return {
      canvas: true,
      width: canvas.width,
      height: canvas.height,
      clientWidth: canvas.clientWidth,
      clientHeight: canvas.clientHeight,
      frameloop: state.frameloop,
      dpr: state.viewport.dpr,
      webglRenderer: state.gl.isWebGLRenderer === true,
      drawCalls: state.gl.info.render.calls,
      triangles: state.gl.info.render.triangles,
      meshes,
      lights,
      materialsMatchDocumentedTokens: JSON.stringify(meshes.map(mesh => mesh.color)) === JSON.stringify(expectedMaterialColors),
      lightsMatchDocumentedTokens: lights.some(light => light.type === "AmbientLight" && light.color === token(dark ? "--ink" : "--surface") && light.intensity === 0.65) && lights.some(light => light.type === "DirectionalLight" && light.color === token("--medium") && light.intensity === 0.85),
      turntableRotationY: turntable?.rotation.y ?? null,
    };
  });
}

try {
  const { context, page } = await contextFor();
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  const explore = page.getByRole("button", { name: /Explore the fort in 3D/ });
  await explore.waitFor({ state: "visible" });
  await checkpoint("poster-first-no-lazy-WebGL", async () => {
    await page.locator(".fort-preview img").waitFor({ state: "visible" });
    assert(
      (await page.locator(".fort-preview canvas").count()) === 0,
      "WEBGL_BEFORE_REQUEST"
    );
    assert(!(await explore.isDisabled()), "ELIGIBLE_DEVICE_DISABLED");
    return { posterFirst: true, canvasBeforeOptIn: false };
  });
  await explore.click();
  await checkpoint("real-R3F-instanced-fort-light", async () => {
    await page
      .locator(".fort-preview canvas")
      .waitFor({ state: "visible", timeout: 30000 });
    await pause(1200);
    const state = await inspectScene(page);
    assert(
      state.webglRenderer && state.drawCalls > 0 && state.triangles > 0,
      "NO_REAL_WEBGL_DRAW"
    );
    assert(
      state.meshes.filter(mesh => mesh.instanced).length === 4 &&
        state.meshes.filter(mesh => mesh.instanced).map(mesh => mesh.count).join(",") === "81,16,1,1",
      "INSTANCING_NOT_PRESENT"
    );
    assert(
      state.frameloop === "demand" && state.dpr >= 1 && state.dpr <= 1.5,
      "DEMAND_OR_DPR_WRONG"
    );
    assert(state.materialsMatchDocumentedTokens && state.lightsMatchDocumentedTokens && state.lights.length === 2, "LIGHT_TOKEN_MATERIAL_OR_LIGHTING_ROLE_MISMATCH");
    const heroBox = await page.locator(".hero-visual").boundingBox();
    assert(
      heroBox && Math.abs(state.clientWidth - heroBox.width) < 2 &&
        Math.abs(state.clientHeight - heroBox.height) < 2,
      "CANVAS_DOES_NOT_FILL_RESERVED_HERO_BOX"
    );
    await page
      .locator(".fort-preview")
      .screenshot({ path: path.join(out, "fort-light.png") });
    return state;
  });
  await checkpoint("native-pointer-drag-rotates-live-scene", async () => {
    const initial = await inspectScene(page);
    const box = await page.locator(".fort-preview canvas").boundingBox();
    assert(box, "CANVAS_NO_BOX");
    // The app block is near the middle of the camera view; try bounded visible rays.
    let changed = false;
    for (const fraction of [0.5, 0.6, 0.4, 0.7]) {
      await page.mouse.move(
        box.x + box.width * fraction,
        box.y + box.height * 0.52
      );
      await page.mouse.down();
      await page.mouse.move(
        box.x + box.width * fraction + 38,
        box.y + box.height * 0.52,
        { steps: 5 }
      );
      await page.mouse.up();
      if (
        (await inspectScene(page)).turntableRotationY !==
        initial.turntableRotationY
      ) {
        changed = true;
        break;
      }
    }
    assert(changed, "DRAG_DID_NOT_ROTATE");
    return {
      rotationBefore: initial.turntableRotationY,
      rotationAfter: (await inspectScene(page)).turntableRotationY,
    };
  });
  await checkpoint("theme-remount-updates-token-materials", async () => {
    const initial = await inspectScene(page);
    await page
      .getByRole("button", { name: "Use dark theme", exact: true })
      .click();
    await pause(1000);
    const dark = await inspectScene(page);
    assert(dark.webglRenderer && dark.drawCalls > 0, "DARK_REMOUNT_BLANK");
    assert(dark.materialsMatchDocumentedTokens && dark.lightsMatchDocumentedTokens && dark.lights.length === 2, "DARK_TOKEN_MATERIAL_OR_LIGHTING_ROLE_MISMATCH");
    assert(
      JSON.stringify(dark.meshes.map(mesh => mesh.color)) !==
        JSON.stringify(initial.meshes.map(mesh => mesh.color)),
      "STALE_LIGHT_THEME_PALETTE"
    );
    await page
      .locator(".fort-preview")
      .screenshot({ path: path.join(out, "fort-dark.png") });
    return {
      lightColors: initial.meshes.map(mesh => mesh.color),
      darkColors: dark.meshes.map(mesh => mesh.color),
      drawCalls: dark.drawCalls,
    };
  });
  await checkpoint("resize-and-poster-toggle-remount", async () => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await pause(500);
    const resized = await inspectScene(page);
    const heroBox = await page.locator(".hero-visual").boundingBox();
    assert(
      resized.width > 0 &&
        resized.height > 0 &&
        Math.abs(resized.width / resized.clientWidth - resized.dpr) < 0.1 &&
        heroBox && Math.abs(resized.clientWidth - heroBox.width) < 2 &&
        Math.abs(resized.clientHeight - heroBox.height) < 2,
      "CANVAS_RESIZE_FAILED"
    );
    for (let i = 0; i < 3; i += 1) {
      await page.getByRole("button", { name: /Show illustration/ }).click();
      await page.locator(".fort-preview img").waitFor({ state: "visible" });
      assert(
        (await page.locator(".fort-preview canvas").count()) === 0,
        "POSTER_TOGGLE_RETAINS_CANVAS"
      );
      await page
        .getByRole("button", { name: /Explore the fort in 3D/ })
        .click();
      await page.locator(".fort-preview canvas").waitFor({ state: "visible" });
      await pause(400);
      assert((await inspectScene(page)).drawCalls > 0, "TOGGLE_REMOUNT_BLANK");
    }
    return { viewport: "1024x768", resized, cycles: 3 };
  });
  await checkpoint("offscreen-unmount-and-visible-remount", async () => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page
      .locator(".fort-preview canvas")
      .waitFor({ state: "detached", timeout: 5000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page
      .locator(".fort-preview canvas")
      .waitFor({ state: "visible", timeout: 5000 });
    await pause(400);
    const scene = await inspectScene(page);
    assert(scene.drawCalls > 0, "VISIBLE_REMOUNT_BLANK");
    return { detachedOffscreen: true, visibleDrawCalls: scene.drawCalls };
  });
  await context.close();

  for (const [name, options, reason] of [
    ["reduced-motion", { reducedMotion: "reduce" }, "Reduced motion"],
    ["Save-Data", { saveData: true }, "Save-Data"],
    ["low-memory", { memory: 4 }, "Low-memory"],
    ["no-WebGL", { noWebGL: true }, "WebGL is unavailable"],
  ])
    await checkpoint(`${name}-poster-fallback`, async () => {
      const { context, page } = await contextFor(options);
      try {
        await page.goto(base + "/", { waitUntil: "domcontentloaded" });
        const mode = page.getByRole("button", { name: /Illustration mode/ });
        await mode.waitFor({ state: "visible" });
        assert(await mode.isDisabled(), "FALLBACK_CONTROL_NOT_DISABLED");
        assert(
          (await mode.getAttribute("title"))?.includes(reason),
          "FALLBACK_REASON_MISSING"
        );
        assert(
          (await page.locator(".fort-preview canvas").count()) === 0,
          "FALLBACK_CREATED_WEBGL"
        );
        await page.locator(".fort-preview img").waitFor({ state: "visible" });
        return { poster: true, canvas: false, reason };
      } finally {
        await context.close();
      }
    });
} finally {
  await browser.close();
}

const result = {
  generatedAt: new Date().toISOString(),
  scope:
    "Functional desktop Chromium WebGL audit on managed development source; SwiftShader software rendering is not a real-device performance result. No database mutation or scanner execution.",
  checks,
  errors,
  passed: checks.filter(check => check.status === "pass").length,
  failed: checks.filter(check => check.status === "fail").length,
};
await fs.writeFile(
  path.join(out, "results.json"),
  JSON.stringify(result, null, 2) + "\n"
);
console.log(
  JSON.stringify({
    passed: result.passed,
    failed: result.failed,
    browserErrors: errors.length,
  })
);
process.exitCode = result.failed || errors.length ? 1 : 0;
