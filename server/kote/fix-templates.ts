/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { sql } from "drizzle-orm";
import { query } from "./db";

export type FixKind = "prompt" | "sql" | "config" | "patch" | "pullRequest";
export type FixInput = {
  ruleId: string;
  builder?: string;
  location?: Record<string, unknown>;
  evidence?: Record<string, unknown>;
};
export type GeneratedFix = {
  content: string;
  simulated: boolean;
  result: string;
  branch?: string;
  diff?: string;
};

const CREDIT = "Design & developed by mydesignnexus — https://www.mydesignnexus.in/";

function pathOf(input: FixInput): string {
  return String(input.location?.path ?? input.location?.url ?? "the reported location");
}

function target(input: FixInput): string {
  const location = input.location ?? {};
  return String(location.table ?? location.route ?? location.header ?? location.path ?? pathOf(input));
}

function prompt(input: FixInput): string {
  const subject = target(input);
  const builder = input.builder ? ` for ${input.builder}` : "";
  const rules: Record<string, string> = {
    "KT-SEC-001": `Rotate the exposed key at its provider first. Then remove it from ${subject}, move privileged access to a server-side function using an environment variable, redeploy, and confirm the browser bundle contains no service-role or private key.${builder}`,
    "KT-SEC-002": `Rotate the AI provider key at the provider first. Move all model calls behind a server-side function, remove the browser copy from ${subject}, redeploy, and verify the key is absent from downloaded JavaScript.${builder}`,
    "KT-SB-001": `Enable row level security on the exposed table ${subject}. Add a policy using (select auth.uid()) = user_id, keep only the columns and rows intended for the signed-in user, and verify a public-key count request returns no private records.${builder}`,
    "KT-SB-002": `Enable RLS on ${subject} and add an explicit owner-only SELECT policy. Verify RLS is enabled in the provider dashboard and run a fresh Kote check.${builder}`,
    "KT-SB-003": `Replace user_metadata authorization in ${subject} with server-controlled app_metadata or a database ownership check. Test both an owner and a different signed-in user.${builder}`,
    "KT-SB-004": `Remove anonymous write access from ${subject}. Keep writes limited to the intended authenticated role and confirm the policy export shows no anon INSERT, UPDATE, DELETE, or ALL grant.${builder}`,
    "KT-AC-001": `Protect ${subject} on the server, not only in the browser. Require a valid session and an authorization check before returning data, then verify the endpoint without a session returns 401 or 403.${builder}`,
    "KT-AC-002": `Check ownership on ${subject} using the authenticated user's server-side identity. Ensure account A cannot read account B's record and add a regression test for the cross-account request.${builder}`,
    "KT-EX-001": `Disable public source maps for production at ${subject}, or upload them only to a private error-monitoring service. Redeploy and confirm the map URL returns 404.${builder}`,
    "KT-HD-001": `Add a strict Content-Security-Policy to ${subject}, starting with default-src 'self' and explicitly reviewing every required script, style, image, font, and connection origin. Redeploy and verify the response header.${builder}`,
    "KT-HD-003": `Set X-Content-Type-Options: nosniff on ${subject} and verify it is present on HTML, JavaScript, JSON, and error responses.${builder}`,
    "KT-HD-004": `Set Referrer-Policy: strict-origin-when-cross-origin on ${subject} and verify it is present on the page response.${builder}`,
    "KT-HD-005": `Set Permissions-Policy on ${subject} to disable capabilities the app does not use, then verify the response header.${builder}`,
    "KT-DEP-001": `Upgrade the vulnerable dependency identified at ${subject} to a supported release, regenerate the lockfile, run the test suite, and redeploy. Confirm the bundled version no longer matches the advisory.${builder}`,
  };
  return rules[input.ruleId] ?? `Review ${subject}, apply the least-privilege server-side fix for ${input.ruleId}, redeploy, and run a targeted recheck${builder}.`;
}

function sqlFix(input: FixInput): string {
  const table = target(input).replace(/[^A-Za-z0-9_]/g, "") || "orders";
  const body = input.ruleId === "KT-SB-003"
    ? `-- Replace user_metadata authorization with server-controlled app_metadata or auth.uid()\n-- Review the existing policy before applying.\nDROP POLICY IF EXISTS "${table}_user_metadata" ON "${table}";\nCREATE POLICY "${table}_owner_read" ON "${table}" FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);`
    : input.ruleId === "KT-SB-004"
      ? `-- Remove anonymous writes; review existing policy names before applying.\nREVOKE INSERT, UPDATE, DELETE ON TABLE "${table}" FROM anon;`
      : `-- Review and run in your provider SQL editor; Kote never executes customer SQL.\nALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;\nCREATE POLICY "${table}_owner_read" ON "${table}" FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);`;
  return `${body}\n-- ${CREDIT}`;
}

function configFix(input: FixInput): string {
  const path = pathOf(input);
  if (input.ruleId.startsWith("KT-HD-")) {
    return `# Security headers for ${path}\nContent-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'\nX-Content-Type-Options: nosniff\nReferrer-Policy: strict-origin-when-cross-origin\nPermissions-Policy: camera=(), microphone=(), geolocation=()\n# ${CREDIT}`;
  }
  return `# Review and apply this deployment configuration for ${path}\n# Keep secrets server-side and set secure, HttpOnly, SameSite cookies.\n# ${CREDIT}`;
}

function patchFix(input: FixInput): string {
  const file = input.ruleId.startsWith("KT-HD-") ? "_headers" : "security/kote-hardening.md";
  const body = input.ruleId.startsWith("KT-HD-")
    ? `/${pathOf(input).replace(/^\//, "")}\n  Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()`
    : `+# Kote remediation for ${input.ruleId}\n+# Review this change, then implement it in the application source.`;
  return `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -0,0 +1,${body.split("\n").length}\n${body.split("\n").map(line => `+${line}`).join("\n")}`;
}

export async function generateFix(input: FixInput, kind: FixKind): Promise<GeneratedFix> {
  if (kind === "prompt") return { content: prompt(input), simulated: false, result: "ready" };
  if (kind === "sql") return { content: sqlFix(input), simulated: false, result: "ready" };
  if (kind === "config") return { content: configFix(input), simulated: false, result: "ready" };
  const diff = patchFix(input);
  if (kind === "patch") return { content: diff, simulated: false, result: "ready", diff };
  const branch = `kote/fix/${input.ruleId.toLowerCase()}`;
  return { content: `Simulated pull request\nBranch: ${branch}\n\n${diff}`, simulated: true, result: "simulated", branch, diff };
}

export async function ruleFixInput(findingId: number, workspaceId: number, builder?: string): Promise<FixInput | null> {
  const row = (
    await query(sql`SELECT f.rule_id,f.location,f.evidence_redacted FROM kote_findings f WHERE f.id=${findingId} AND f.workspace_id=${workspaceId} LIMIT 1`)
  )[0];
  if (!row) return null;
  const parse = (value: unknown): Record<string, unknown> => {
    if (typeof value !== "string") return (value as Record<string, unknown>) ?? {};
    try { return JSON.parse(value) as Record<string, unknown>; } catch { return {}; }
  };
  return { ruleId: String(row.rule_id), builder, location: parse(row.location), evidence: parse(row.evidence_redacted) };
}
