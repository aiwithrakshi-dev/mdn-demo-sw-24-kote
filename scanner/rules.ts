/* Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */

export type ScannerRuleDefinition = {
  id: string;
  category: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  title: string;
  explanation: string;
  owasp: string;
  references: readonly string[];
};

/** Backend seeders can import this instead of duplicating scanner rule identifiers. */
export const scannerRules = [
  { id: "KT-SEC-001", category: "Secrets", severity: "Critical", title: "Public service-role key in browser bundle", explanation: "A decoded legacy JWT has a service_role claim in browser code. Rotate it at the provider first, then move access server-side.", owasp: "A07 Authentication Failures", references: ["https://supabase.com/docs/guides/api/api-keys"] },
  { id: "KT-SEC-002", category: "Secrets", severity: "High", title: "AI provider key in browser bundle", explanation: "An AI provider key is downloadable by visitors and should be rotated before moving server-side.", owasp: "A07 Authentication Failures", references: ["https://platform.openai.com/docs/api-reference/authentication"] },
  { id: "KT-SB-001", category: "Supabase", severity: "Critical", title: "Personal data readable with public key", explanation: "A read-only public-key request returned rows with personal-looking columns; values were discarded.", owasp: "A01 Broken Access Control", references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"] },
  { id: "KT-SB-002", category: "Supabase", severity: "High", title: "RLS disabled on exposed table", explanation: "The owner-supplied policy export says row level security is disabled on an exposed table.", owasp: "A01 Broken Access Control", references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"] },
  { id: "KT-SB-003", category: "Supabase", severity: "High", title: "Policy trusts user metadata", explanation: "The owner-supplied policy export uses user-editable user_metadata for authorization.", owasp: "A01 Broken Access Control", references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"] },
  { id: "KT-SB-004", category: "Supabase", severity: "High", title: "Anonymous write policy", explanation: "The owner-supplied policy export grants an anonymous role a write command; Kote never attempted a write.", owasp: "A01 Broken Access Control", references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"] },
  { id: "KT-SB-005", category: "Supabase", severity: "High", title: "Non-invoker exposed view", explanation: "The owner-supplied policy export marks an exposed view as not security-invoker.", owasp: "A01 Broken Access Control", references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"] },
  { id: "KT-SB-006", category: "Supabase", severity: "Critical", title: "Anonymous access to auth.users", explanation: "The owner-supplied policy export grants anon access to auth.users.", owasp: "A01 Broken Access Control", references: ["https://supabase.com/docs/guides/database/postgres/row-level-security"] },
  { id: "KT-AC-001", category: "Access control", severity: "High", title: "Unauthenticated API response", explanation: "A discovered GET endpoint returned data without a session.", owasp: "A01 Broken Access Control", references: ["https://owasp.org/Top10/A01_2025-Broken_Access_Control/"] },
  { id: "KT-AC-002", category: "Access control", severity: "Critical", title: "Cross-account record access", explanation: "Account A received a record observed while signed in as account B.", owasp: "A01 Broken Access Control", references: ["https://owasp.org/Top10/A01_2025-Broken_Access_Control/"] },
  { id: "KT-EX-001", category: "Exposure", severity: "Medium", title: "Public source map", explanation: "A public source map exposes original source paths and code to visitors.", owasp: "A02 Security Misconfiguration", references: ["https://developer.mozilla.org/en-US/docs/Glossary/Source_map"] },
  { id: "KT-HD-001", category: "Headers", severity: "Medium", title: "Missing Content-Security-Policy", explanation: "The response does not define a Content-Security-Policy.", owasp: "A02 Security Misconfiguration", references: ["https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP"] },
  { id: "KT-HD-002", category: "Headers", severity: "Medium", title: "Plain HTTP origin", explanation: "The verified origin uses plain HTTP.", owasp: "A04 Cryptographic Failures", references: ["https://owasp.org/Top10/A04_2025-Cryptographic_Failures/"] },
  { id: "KT-HD-003", category: "Headers", severity: "Low", title: "Missing nosniff", explanation: "The response does not set X-Content-Type-Options to nosniff.", owasp: "A02 Security Misconfiguration", references: ["https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Content-Type-Options"] },
  { id: "KT-HD-004", category: "Headers", severity: "Low", title: "Missing Referrer-Policy", explanation: "The response does not define a Referrer-Policy.", owasp: "A02 Security Misconfiguration", references: ["https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Referrer-Policy"] },
  { id: "KT-HD-005", category: "Headers", severity: "Low", title: "Missing Permissions-Policy", explanation: "The response does not define a Permissions-Policy.", owasp: "A02 Security Misconfiguration", references: ["https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Permissions-Policy"] },
  { id: "KT-DEP-001", category: "Dependencies", severity: "Medium", title: "jQuery 3.4.1 dependency advisory", explanation: "The bundled jQuery 3.4.1 matches CVE-2020-11022.", owasp: "A03 Software Supply Chain Failures", references: ["https://nvd.nist.gov/vuln/detail/CVE-2020-11022"] },
] as const satisfies readonly ScannerRuleDefinition[];
