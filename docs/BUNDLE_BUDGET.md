<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->

# `/app` bundle budget

## Budget and measurement

The `/app` first-load budget is **240 KB gzip for JavaScript**. This is a build-output measurement, not a Lighthouse estimate. The figures below come from the actual production build (`pnpm build`) and the emitted Vite preload graph for the `/app` route.

The pre-split baseline supplied for this work was:

| Initial asset               |          gzip |
| --------------------------- | ------------: |
| Root `index` entry          |     193.38 KB |
| `Workspace` route chunk     |     232.70 KB |
| **Reported baseline total** | **426.08 KB** |

That baseline exceeded the 240 KB budget by **186.08 KB**.

## Post-split `/app` graph

After replacing the eager `WorkspaceForms` and `WorkspaceResources` imports in `client/src/pages/Workspace.tsx` with named-export `React.lazy` adapters, the production build emitted this `/app` initial JavaScript graph:

| Emitted asset                              | Why it is initially requested                                |          gzip |
| ------------------------------------------ | ------------------------------------------------------------ | ------------: |
| `index-BvJJDqWl.js`                        | Root entry                                                   |     193.41 KB |
| `Workspace-DU2yk1t3.js`                    | `Workspace` route, auth guard, shell, and eager overview     |      13.08 KB |
| `WorkspaceData-D6Y7Oiiy.js`                | Shared workspace request/data helpers preloaded by the route |       1.29 KB |
| `useMutation-BrUo341i.js`                  | Shared TanStack mutation helper preloaded by the route       |       0.95 KB |
| **Actual initial `/app` JavaScript graph** | **All four assets above**                                    | **208.73 KB** |

The emitted root entry's `__vite__mapDeps` preload map includes the workspace route, `WorkspaceData`, and `useMutation`; therefore those shared chunks are included in the total instead of being incorrectly treated as later navigation work. The `/app` graph is **31.27 KB under** the 240 KB budget (`240.00 - 208.73 = 31.27 KB`). Relative to the supplied baseline, the initial graph is **217.35 KB smaller** (`426.08 - 208.73 = 217.35 KB`).

The report intentionally keeps the budget arithmetic at Vite's two-decimal KB precision to match the 240 KB budget convention; the four listed assets, rather than only the visible route chunk, are what make up the measured initial graph.

## Deferred route code

These chunks are no longer part of the `/app` initial JavaScript graph:

| Deferred asset                   |      gzip | Loaded by                                                                                  |
| -------------------------------- | --------: | ------------------------------------------------------------------------------------------ |
| `WorkspaceForms-DAAQizZC.js`     |   7.58 KB | `/app/apps/new`, `/app/apps/:id/verify`, `/app/apps/:id/scan`                              |
| `WorkspaceResources-DiERDPhJ.js` | 180.13 KB | app detail, reports, findings, settings, admin, resources, design system, and about routes |

This keeps CodeMirror, Recharts/report code, settings, admin, and other resource-heavy code out of the `/app` apps-list first load. The split uses the existing named exports; `WorkspaceForms.tsx`, `WorkspaceResources.tsx`, `WorkspaceShell.tsx`, styles, and source-owned modules were not modified.

The route still keeps the existing auth guard, `WorkspaceShell`, eager `WorkspaceOverview`, exact pathname branches, and public/unknown-route fallback behavior. A labelled `Suspense` loading state renders inside the shell only while a deferred route module is being fetched.

## Separate open item: 3D budget

`FortScene-CLe5ITnf.js` remains **258.34 KB gzip** in this build. It is unchanged by this route split and remains above the specification's `<200 KB gzip` 3D target. It is intentionally left open for the separate 3D optimization work; it is not included in the `/app` graph above because `/app` does not request the landing-page 3D module.


## Generation 10 guarded build (current)

The authoritative guarded build is `/tmp/kote-generation10-build.log`. The current `/app` initial graph is `index-Bj_Bb2fj.js` **193.41 KB gzip** + `Workspace-Cyx3VKcv.js` **13.08 KB** + `WorkspaceData-CMznU9hO.js` **1.29 KB** + `useMutation-CEwair2-.js` **0.95 KB** = **208.73 KB gzip**, **31.27 KB under** the 240 KB budget. `WorkspaceForms-D37XDhsN.js` is **7.58 KB**, `WorkspaceResources-w-R-JZSb.js` is **180.14 KB**, and `schemas-CUzBoE-V.js` is **34.71 KB**; all three are deferred and are not part of the initial `/app` graph. Earlier hashed names and historical measurements remain retained above.

## Generation 11 guarded build — supersedes the preceding current snapshot

The new guarded build passed after the neutral Fort lighting, shared CSS, identity/resource/cadence repairs. `audit/bundle-generation11.json`, produced by `scripts/bundle-budget.mjs`, follows Acorn-parsed actual emitted static imports and records exact default-gzip bytes: root `index-NhkDv1AB.js` 193414 + `Workspace-4YBvhOHB.js` 13074 + `WorkspaceData-d9KVl1v6.js` 1286 + `useMutation-CbrhmvH8.js` 954 = **208728 bytes (208.728 decimal kB)**. The emitted classic `api/platform/config.js` bootstrap adds **232 bytes**, for **208960 bytes (208.960 kB)** including bootstrap, still below 240000 bytes. This more complete bootstrap accounting is not rounded arithmetic from earlier logs.

The same guarded build emits lazy `FortScene-DYkYGh78.js` at **198260 gzip bytes (198.260 kB)**. Its only static import is the already-loaded root; no extra incremental vendor asset is omitted. This replaces the isolated lighting build as the current guarded byte evidence and closes only the emitted byte budget, not production runtime performance or visual acceptance. Forms 7.58 kB, Resources 180.13 kB and schemas 34.71 kB stay deferred from initial `/app`. See `docs/GENERATION11_PREFLIGHT.md` and retained `output/reports/generation11-source-gate/build.log`. Large-chunk warnings remain disclosed.

## Latest checkpoint build — 11:37:19Z

`audit/bundle-generation11-checkpoint.json` is the latest exact emitted-byte evidence after final visual repairs: root193411, Workspace13076, WorkspaceData1286, useMutation956 = **208729initial module gzip bytes**; the232-byte classic bootstrap yields **208961all-initial bytes**, below240000. Incremental lazy `FortScene-CcT8jfRy.js` is **198260bytes**, below200000, with only the already-loaded root as a static import. Both budgets pass; prior generation11-final208961/Fort198261and earlier208960/Fort198260remain historical separate builds. The actual guarded build passed design0/source302missing[]/bundle banners. No runtime/Lighthouse/LCP/INP or expert visual acceptance is inferred; lazy-chunk/Zod/config warnings remain.
