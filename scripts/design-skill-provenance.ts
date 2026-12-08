/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { CREDIT } from "../shared/credits";

const repo = "/home/ubuntu/design-skills";
const project = process.cwd();
const specification = await readFile(
  path.join(project, "docs/SPECIFICATION.md"),
  "utf8"
);
const requiredSection = specification
  .split("### 2.2 Skills to install, by phase")[1]
  ?.split("Skip `ux-checkout-payment`")[0];
if (!requiredSection) throw new Error("REQUIRED_SKILL_SECTION_MISSING");
const required = [
  ...new Set(
    [...requiredSection.matchAll(/`([^`]+)`/g)]
      .map(match => match[1])
      .filter(value => !value.endsWith("/"))
      .map(value => path.basename(value))
  ),
];
const found = new Map<string, string[]>();
for (const plugin of await readdir(path.join(repo, "plugins"), {
  withFileTypes: true,
})) {
  if (!plugin.isDirectory()) continue;
  const skillsDir = path.join(repo, "plugins", plugin.name, "skills");
  let skills;
  try {
    skills = await readdir(skillsDir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
    throw error;
  }
  for (const skill of skills) {
    if (!skill.isDirectory()) continue;
    const skillPath = path.join(skillsDir, skill.name, "SKILL.md");
    try {
      await readFile(skillPath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    found.set(skill.name, [...(found.get(skill.name) || []), skillPath]);
  }
}
const appliedThisContinuation: Record<string, string> = {
  "ux-modals-and-dialogs":
    "Read in full: contextual PasswordStepUp purpose, cancel/exit, no optimistic Fixed, and keyboard/focus evidence boundary.",
  "ux-mobile-responsiveness-audit":
    "Read in full: phone recheck capture, touch/reflow measurements, and all-seven-viewport acceptance retained; exact 15px user type token overrides the skill's 16px preference.",
  "ux-accessibility-audit":
    "Read in full: keep keyboard/screen-reader/manual gaps explicit; axe is only partial evidence. User requires WCAG 2.2 AA, stronger than this skill's default 2.1 AA.",
  "audit-verify-explain-grade-5":
    "Read in full: distinguish fixtures, real managed-worker runs, withdrawn proofs, graph measurements, and deployed acceptance in progress reports.",
  "iterate-until-verified":
    "Read in full: original sections/gates retained; coupled ownership/recheck repairs and independent callback/3D work rechecked; film remains gated.",
};
const revision = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const rows = required.map(name => {
  const paths = found.get(name) || [];
  const relative = paths.map(file =>
    path.relative(repo, path.dirname(file)).split(path.sep).join("/")
  );
  return {
    name,
    localPaths: paths,
    repositoryFolders: relative,
    localAvailability: paths.length ? "present" : "missing",
    accountInstalled: false,
    accountInstallationStatus:
      "NOT CONFIRMED — local clone is not a Manus Skills-page import",
    verifiedUse:
      appliedThisContinuation[name] ||
      "Local availability verified. Individual application/read receipt is not reconstructed from earlier sessions; phase-specific use/review remains to be recorded.",
    importUrls: relative.map(
      folder =>
        `https://github.com/aiwithrakshi-dev/claude-design-skills/tree/main/${folder}`
    ),
  };
});
const missing = rows.filter(row => row.localAvailability === "missing");
const document = [
  `<!-- Kote · ${CREDIT.line} -->`,
  "# Design skills used and installation provenance",
  "",
  "**Account installation: NOT CONFIRMED.** The repository was cloned locally, but no successful Manus Skills-page Import from GitHub/Upload receipt exists. Local filesystem access, cloning, packaging, or reading a skill is not account installation. Tool discovery did not expose a matching account skill-import operation; the user-facing Skills page remains the minimum installation step.",
  "",
  `Repository: https://github.com/aiwithrakshi-dev/claude-design-skills · local clone: \`${repo}\` · revision: \`${revision}\`.`,
  "",
  `The specification requires **${rows.length} named skills**, excluding ux-checkout-payment. **${rows.length - missing.length} are available locally; ${missing.length} missing**. Availability checks read files as data only; no third-party script was executed.`,
  "",
  "The table deliberately separates confirmed current-continuation use from earlier unverified per-skill history. It is not an expert-screen-score report and does not close Section 2, 15, or 16 acceptance.",
  "",
  "## Required skill inventory",
  "",
  "| Skill | Local folder | Installation | Confirmed application / remaining record |",
  "|---|---|---|---|",
  ...rows.map(
    row =>
      `| ${row.name} | ${row.repositoryFolders.map(folder => `\`${folder}\``).join("; ") || "MISSING"} | Clone only; account import unconfirmed | ${row.verifiedUse} |`
  ),
  "",
  "## Exact next step",
  "",
  "On Manus Skills, use + Add → Import from GitHub for each listed repository folder URL in docs/design-skill-provenance.json. If a folder URL is rejected, upload that single skill folder with SKILL.md at the archive root. Record successful import receipts and apply each relevant skill before its phase; do not label an unavailable or unread lens as executed. The requested checkout/payment skill remains excluded.",
  "",
  "The master specification wins over conflicting library defaults: exact Limestone fort colors, 15px body type, named providers without logos, explicit credit/contact, seven viewports, WCAG 2.2 AA, and the original film/audit gates are unchanged.",
  "",
].join("\n");
await writeFile(path.join(project, "docs/SKILLS_USED.md"), document, "utf8");
await writeFile(
  path.join(project, "docs/design-skill-provenance.json"),
  JSON.stringify(
    {
      revision,
      repo,
      requiredCount: rows.length,
      availableCount: rows.length - missing.length,
      accountInstallationConfirmed: false,
      thirdPartyScriptsExecuted: false,
      rows,
    },
    null,
    2
  ) + "\n",
  "utf8"
);
console.log(
  JSON.stringify(
    {
      required: rows.length,
      localAvailable: rows.length - missing.length,
      missing: missing.map(row => row.name),
      accountInstalled: false,
    },
    null,
    2
  )
);
