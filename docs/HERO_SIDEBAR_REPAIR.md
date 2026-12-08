<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Hero and workspace-sidebar repair — 7 December 2026

Bounded source and browser record for the two defects reported against the landing hero and `/app`. It is not a Section15/16 pass, an expert review or production performance evidence.

## UI-011 · Critical · landing hero illustration never rendered

**Symptom:** the hero showed the image's alt text ("An isometric limestone fort…") as a broken image on desktop and phone, leaving the right half of the hero empty.

**Cause:** `server/_core/storageProxy.ts` exports `registerStorageProxy`, but `server/_core/index.ts` never called it. Every `/manus-storage/*` request fell through to the Vite/SPA handler, which answered `200 text/html` for the image URL. The generated WebP itself was intact in managed storage (verified `image/webp`, 1920×1920 after following the signed redirect once the route existed). The same gap affected every public managed asset, not only this hero.

**Repair:**

- Mounted `registerStorageProxy(app)` before `setupVite`/`serveStatic`, so public keys redirect to a short-lived signed URL, private keys stay `404`, and backend failures return `502`.
- `FortPreview` now swaps to a designed fallback panel (fort mark plus "Kote protects what you build.") if the illustration ever fails to decode, instead of exposing broken-image alt text.
- Dark theme treats the paper-white illustration as a framed print (`--r16`, shadow, surface-toned notes) rather than a raw white square.

## UI-012 · High · `/app` content sat under the fixed sidebar

**Symptom:** on desktop and tablet widths the workspace header and page content started beneath the fixed sidebar and left an unused column on the right.

**Cause:** `.workspace-content` used `width: calc(100% - 240px)` with `margin-left: var(--s80)` — an 80px offset against a 240px (210px under 980px) fixed sidebar, so the first 160px of content was covered.

**Repair:** the shell now derives both from one width token: `--workspace-sidebar-width` (240px, 210px ≤980px) and `--workspace-sidebar-collapsed` (72px), with `margin-left` equal to the sidebar width and `flex: 1 1 auto`. The ≤720px off-canvas behaviour is unchanged.

## Bounded verification

Actual headless Chromium runs against the managed development server on 7 December 2026:

- Landing: 1440, 1280, 1024, 768, 390 and 360px — `scrollWidth === clientWidth`, title inside the wrap, illustration `naturalWidth 1920`, fallback not shown.
- Hero interactions: "Explore the fort in 3D" renders a canvas and returns to illustration mode; "Watch the product film" scrolls `#film` to the top; zero page/console errors.
- Workspace: `/app`, findings, fixes, monitors, clients, activity, settings, settings/workspaces, apps/new and alerts at 1280 and 900px — content and header start exactly at the sidebar edge with no horizontal overflow. 1440/1280/1100/981 → 240px, 980/900/721 → 210px, 720/390 → 0; collapsed 1440 → 72px with content at 72px.
- `pnpm exec tsc --noEmit` clean, `pnpm lint:design` 0 violations, `server/storage-proxy.test.ts` 4/4.

Screenshots for this pass live in the ignored `audit/` and delivery working directory; the full route/state matrix, accessibility audit and film gates remain open.
