<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# FortScene performance

## Scope

`FortScene` remains a lazy public-hero illustration. The existing `FortPreview` caller still owns the lazy import, reduced-motion/Save-Data/low-memory fallback, WebGL fallback, visibility gating, and poster. No working-screen caller was changed.

The scene now uses one instanced mesh per repeated part: 81 wall bricks, 16 crenellations, one app tower, and one repair-gap block. Each part reuses one bevelled `RoundedBoxGeometry` and one `meshStandardMaterial`; matrices are written once through a reusable `Object3D` helper. The wall is still a bevelled low-poly limestone fort using the token palette (`--line`, `--surface-2`, `--primary`, and `--medium`). It has one warm directional key light and a lightweight static contact shadow.

The drei import is narrowed to `@react-three/drei/core/RoundedBox`. The original barrel imports of `RoundedBox`, `ContactShadows`, and `OrbitControls` pulled the broad drei/`three-stdlib` surface into the lazy chunk. The control helper was replaced with a small native R3F pointer turntable so drag-to-rotate remains available without a continuous animation loop. There is no auto-rotation.

`FortCanvas` is an intentional local equivalent of stock `<Canvas>`, not a DOM or fake-rendering substitute. It uses the real R3F `createRoot`, explicit `extend` registration for the scene's `THREE` host primitives, R3F's browser pointer-event manager, the same perspective camera, `dpr={[1, 1.5]}`, and `frameloop="demand"`. A `ResizeObserver` plus a window-resize fallback updates the root size and disconnects on cleanup. This avoids stock Canvas's `extend(THREE)` catalogue and its `react-use-measure` wrapper while preserving real WebGL rendering and R3F context/hooks. The warm key and contact shadow now read `--medium` and `--ink` respectively; no scene colour literals remain.

`DemandInvalidation` requests a frame on mount, on a visible intersection, and when the document returns to the foreground. It does not invalidate while the document is hidden or the scene is offscreen, and it disconnects its observer/listener on unmount. Drag changes write directly to the turntable ref and invalidate only while dragging; React state is not updated per pointer event. The root has an accessible image description explaining the fort, repair gap, and drag interaction.

## Measurement

Measurements were taken with the existing `/home/ubuntu/koteapp/vite.config.ts` and the existing Vite production pipeline, without running `pnpm build`, writing `dist`, restarting a server, opening a browser, or touching the database. Each run used a fresh temporary output directory:

```sh
rm -rf /tmp/kote-fort-light
pnpm exec vite build --outDir /tmp/kote-fort-light --emptyOutDir
```

The reported number is Vite's emitted `FortScene-*.js` gzip size, not a source-file estimate, Lighthouse score, or sum of unrelated assets. The lazy graph was inspected rather than counting only the named file: the Fort asset has one static JS import, `index-Bj_Bb2fj.js`, which is the initial HTML entry and is already loaded before `FortPreview` requests the scene. No additional nonalready-loaded JS chunk is imported by the Fort asset, so the incremental Fort graph is the Fort asset itself; the already-loaded entry is listed separately for auditability.

| Build | Emitted FortScene asset | Minified | gzip |
| --- | --- | ---: | ---: |
| Documented pre-optimization baseline | `FortScene-CLe5ITnf.js` | 960.63 kB | **258.34 kB** |
| Current createRoot/instanced/native-R3F scene | `FortScene-CYDNo1l_.js` | 737.48 kB | **198.17 kB** |
| Empty R3F floor experiment (`Canvas` only) | `FortScene-BehGWR0B.js` | 935.88 kB | **251.17 kB** |

For the current emitted asset, direct `gzip -9` is **196,286 bytes (196.29 kB decimal)**; **198.17 kB** above is Vite's emitted gzip report and is the budget figure retained for comparison with the prior measurements.

The local root removes **60.17 kB gzip** from the documented baseline (about **23.3%**) and **55.11 kB gzip** from the prior instanced/native-R3F scene. This is not cosmetic chunk splitting: the lazy Fort asset itself is smaller, and the only imported JS chunk is already the initial entry. The repeated geometry/material React graph remains reduced to four instanced meshes. The direct-import experiment that retained drei `ContactShadows` and `OrbitControls` measured **258.75 kB gzip**, confirming that those helpers' `three-stdlib` cost outweighed their source-level import narrowness.

## Budget status and residual limitation

The requested target is `<200 kB gzip`. The measured incremental Fort graph is **198.17 kB gzip**, **1.83 kB under** the target. The initial entry chunk imported by the Fort asset is not charged again because it is already loaded before the lazy scene; no CDN, external runtime, hidden dependency, or threshold change is involved. The empty stock-Canvas experiment remains **251.17 kB gzip**, demonstrating why replacing stock Canvas's namespace registration and measurement wrapper was necessary.

## Verification

- `pnpm check` — passed after the refactor.
- Temporary Vite graph measurement — completed with output only under `/tmp/kote-fort-treeshake`; the emitted Fort asset and its static imports were inspected, and the initial HTML entry was excluded only because it is already loaded before the lazy scene.
- No focused unit fixture was added: the behavior is a client-only WebGL scene, and its caller/fallback behavior was left untouched.
- A real-device frame recording and visual WebGL review remain follow-up work; code inspection verifies real R3F root rendering, demand rendering, offscreen invalidation guards, no continuous spin, token-only key/shadow colors, resize cleanup, and caller/fallback preservation.


## Generation 10 guarded build reconciliation — 4 December 2026

The authoritative guarded `dist` evidence is `/tmp/kote-generation10-build.log`. The current `FortScene-CYDNo1l_.js` is **198.17 KB gzip**, under the requested `<200 KB gzip` target. Its only static JavaScript import is `index-Bj_Bb2fj.js`, the initial HTML entry that is already loaded before the lazy Fort scene; no additional non-already-loaded JavaScript chunk is charged to the incremental Fort graph. The earlier **258.34 KB** Fort measurement and **426.08 KB** `/app` baseline remain historical values and are not overwritten.

This current result is a build-graph measurement only. It does not establish a runtime/performance/Lighthouse/visual pass; real 3D browser review remains pending. The film remains gated by Sections 15/16.

## Generation 10 responsive box and neutral-fill follow-up

The historical v2 runtime audit passed nine checks and failed a harness assertion that compared `mesh.type` to `InstancedMesh`; Three reports `Mesh` while `isInstancedMesh` is true. It also exposed a genuine 300×300 canvas inside the larger reserved hero. The `.fort-preview` width/height/aspect-ratio correction was followed by actual v3 **10/10**, zero-browser-error development checks. The v1 stopped partial run and v2 failed result remain preserved.

Native inspection of v3 revealed an independent visual defect: an amber-only key at intensity 2.8 tinted the limestone walls brown and the teal block nearly black in light mode, or lime-colored in dark mode. DESIGN.md and DECISIONS.md were updated before changing the scene. A token-backed neutral ambient fill (`--surface` light / `--ink` dark, intensity 0.65) now complements the single warm `--medium` key (intensity 0.85). Dark stone/crenels use existing `--ink-2`; light stone/crenels retain `--line`/`--surface-2`. No palette literals or continuous animation were added.

The isolated post-lighting Vite build `/tmp/kote-fort-lighting` emitted `FortScene-D2dv1Xdo.js` at **198.26 kB gzip**. Its only static JavaScript import is the already-loaded initial entry `index-BKA_r7LX.js`; this is an incremental lazy graph below 200 kB, not a relocated or externalized dependency. This isolated measurement is newer than the guarded 198.17 kB `dist` preflight, and does not replace a later guarded-build requirement.

Actual `audit/fort-runtime-v4/results.json` passed **10/10 functional checks with zero browser errors** after the lighting repair. The real renderer confirms four instanced meshes (81/16/1/1), five draw calls, 13,988 triangles, demand rendering, DPR within 1–1.5, exact token-backed material/light roles, native drag, theme remount, responsive reserved-box geometry, three poster/WebGL toggle cycles, offscreen detach/remount, and reduced-motion/Save-Data/4GB/no-WebGL posters. Actual light and dark captures were inspected natively: walls are more neutral and visible and the prior strong lime tint is reduced; this is a bounded appearance review, not a Section 15 expert score.

This is desktop Chromium using SwiftShader on development source. It is **not** a real-device frame-time/Lighthouse result, production-browser proof, review of every allowed 3D placement, dynamic preference-change proof, renderer-failure recovery proof, or final design acceptance. The film remains gated by Sections 15/16.

## Generation 11 guarded bundle confirmation

The combined guarded build completed 2026-12-04 11:01:47Z with neutral token-lighting and shared CSS changes: `FortScene-DYkYGh78.js` is **198260 default-gzip bytes**, confirmed by `scripts/bundle-budget.mjs` in `audit/bundle-generation11.json`. Its only static import is the already-loaded root entry. This replaces the earlier isolated 198.26 kB lighting build as current guarded bundle evidence. The functional v4 **10/10, zero browser errors** remains a development-source WebGL/fallback/token-role result; no expert ≥9 score, real-device/60fps/LCP/Lighthouse or production performance pass is implied.

## Latest checkpoint build-byte confirmation

The fresh combined source gate completed11:37:19Z:112tests/21files, root/standalone TypeScript, design0/source302missing[]/built banners passed. `audit/bundle-generation11-checkpoint.json` measures lazy `FortScene-CcT8jfRy.js` at **198260gzip bytes** with only the already-loaded root import; all-initial app graph including classic bootstrap is **208961bytes**. These are exact build-byte passes only. The prior lighting/WebGL functional v4 remains10/10development evidence, not a fresh device/performance/expert pass.
