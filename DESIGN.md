<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Limestone fort

Source: Section 6 of the attached Kote specification. Light is default. No gradients, glass, neon, purple, stock photos or provider logos. Ramparts are the only decorative motif. Colors are defined in client/src/styles/tokens.css, with white cards on #F6F5F1, deep ink #15171A and sea-teal #0B6E79. Dark uses #101214 and #181B1E, ink #ECECE8 and primary #4FC3CF. Severities always include a shape and word: diamond Critical, triangle High, circle Medium, square Low, ring Info.

Geist 400–800 is the interface family; Geist Mono 400–500 is code. Display 64/68 (clamp 40–64), h1 28/34, h2 20/28, h3 16/24, body 15/24, small 13/20, label 12/16, figure 40/44. Spacing 4, 8, 12, 16, 20, 24, 32, 40, 56, 80. Page padding 24 desktop and 16 phone. Radius 6 for fields and pills, 10 for buttons/cards, 16 for dialogs/browser frames. Focus ring 2px primary, offset 2px. Controls 32/40/48 and at least 44 touch targets on phones.

The landing hero is an asymmetric two-column statement with bevelled limestone fort imagery. Film immediately follows introduction. A crenellated divider and spacious typography separate editorial sections. No invented social proof. Workspace screens use a quiet sidebar, page actions, meaningful empty/error states and dense yet readable findings.

GSAP motion durations xs .1, sm .18, md .3, lg .5, hero 1.0; entrance power3.out, exit power2.in, stagger .03 and offsets 12. Reduced motion instantly renders final values. 3D is lazy and allowed only on public hero/auth/onboarding, never working screens.

The fort lighting has distinct roles: a token-backed neutral ambient fill (`--surface` in light and `--ink` in dark) keeps limestone and the teal app tower readable, while the single `--medium` directional light is a restrained warm key for form and the token-backed `--ink` contact shadow grounds the model. This changes no palette tokens; theme-aware wall materials use existing `--line`/`--surface-2` in light and `--ink-2` in dark to avoid crushed walls or neon emphasis.
