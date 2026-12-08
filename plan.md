<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Kote implementation plan

Kote is an ownership-first, read-only application security tool for founders and agencies using AI app builders. Implement the attached specification without payment integrations or external databases. Use the provisioned MySQL database through Drizzle, custom password sessions, Express REST endpoints and React with TypeScript.

## Design

Use the supplied Limestone fort system: warm limestone background, white surfaces, deep ink and sea-teal actions. Geist and Geist Mono provide restrained Swiss-style typography. Use a three-crenellation fort mark and a bevelled limestone fort as the signature visual. The hero is a left-aligned editorial statement with the fort illustration on the right. Film follows immediately. Working screens prioritize clear severity shapes, plain-language evidence and builder-specific fixes. Motion is scoped GSAP, composite-only, brief and disabled under reduced motion. Default light; complete dark theme. Brand voice: calm, precise, honest. “Check it before someone else does.” “Automated checks cannot prove an app is safe.”

## Architecture and responsibilities

- `client/src/pages`: public landing, authentication, workspace and administration screens using React Router and TanStack Query.
- `client/src/components/kote`: reusable fort logo, credits, severity and report components.
- `client/src/styles/tokens.css`: the single color, type, spacing and radius source.
- `server/kote`: custom authentication, workspace-scoped REST API, database seed and jobs.
- `scanner`: verified-origin read-only scanner, redacted evidence and request records.
- `examples`: deliberately insecure fictional apps, editable issue switches.
- `shared`: application name, credit, rules and data contracts.
- `film`: narration, timed real-interface product demonstration and exports.
- `docs`: implementation decisions and evidence-backed acceptance status.

## Build sequence

Follow the specification’s phases: foundations and credits; managed data and seed; authentication and isolation; demo applications; ownership and scanner; findings and fixes; monitoring and reports; public pages and admin; automated and visual audits; film and final documentation. Preserve all outstanding criteria explicitly; never turn an unimplemented feature into a false passing claim.

## Platform constraints

Preview is embedded cross-site, so custom HTTPS cookies require SameSite=None; Secure and application CSRF protections. Preview must remain frameable. Record these deviations from Strict cookies/framing denial in DECISIONS.md. Database data is shared between development and publication. Seed must be idempotent and preserve edits on restart. All public contact and credits derive from shared/credits.ts.
