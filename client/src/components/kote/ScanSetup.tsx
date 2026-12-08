/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LockKeyhole, Check } from "lucide-react";
import {
  request,
  errorMessage,
  type AppDetailPayload,
  type MePayload,
} from "./WorkspaceData";
import {
  InlineError,
  QueryError,
  SectionHeader,
  SkeletonBlock,
} from "./WorkspaceShell";
const schema = z
  .object({
    profile: z.enum(["standard", "supabase", "two-account", "full"]),
    ownership: z.boolean().refine(v => v, "Confirm that you own this app."),
    supabase: z.boolean(),
    twoAccount: z.boolean(),
    password: z.string(),
    aEmail: z.string(),
    aPassword: z.string(),
    bEmail: z.string(),
    bPassword: z.string(),
    policy: z.string(),
    keep: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const sb = v.profile === "supabase" || v.profile === "full",
      two = v.profile === "two-account" || v.profile === "full";
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (sb && !v.supabase)
      issue("supabase", "Give explicit consent for the Supabase project.");
    if (two && !v.twoAccount)
      issue("twoAccount", "Authorise both owner-supplied test accounts.");
    if (v.profile !== "standard" && !v.password)
      issue("password", "Confirm your Kote password.");
    if (two) {
      for (const key of ["aEmail", "bEmail"] as const)
        if (!z.string().email().safeParse(v[key]).success)
          issue(key, "Enter a valid test-account email.");
      for (const key of ["aPassword", "bPassword"] as const)
        if (!v[key]) issue(key, "Enter the test-account password.");
    }
    if (sb && v.policy) {
      try {
        const p = JSON.parse(v.policy);
        if (!p || Array.isArray(p) || typeof p !== "object") throw new Error();
      } catch {
        issue("policy", "Paste a valid JSON object, not row data.");
      }
    }
  });
type Values = z.infer<typeof schema>;
const profiles = [
  [
    "standard",
    "Standard",
    "Pages, bundles, secrets, headers, exposed files, dependencies and unauthenticated endpoints.",
  ],
  [
    "supabase",
    "Standard + Supabase",
    "The public key already shipped by your app; counts, column names and optional policy lints.",
  ],
  [
    "two-account",
    "Standard + two accounts",
    "Two accounts supplied by you; compare only observed read-only requests.",
  ],
  [
    "full",
    "Full check",
    "Both opt-in checks, only after explicit consent and password confirmation.",
  ],
] as const;
const policyQuery = `-- Read-only metadata export; run in your own Supabase SQL editor.\nSELECT jsonb_build_object(\n 'tables', (SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,'rls',c.relrowsecurity)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'),\n 'policies', (SELECT jsonb_agg(to_jsonb(p)) FROM pg_policies p WHERE p.schemaname='public')\n);`;
export default function ScanSetup() {
  const { id } = useParams();
  const navigate = useNavigate();
  const appQuery = useQuery({
    queryKey: ["app", id],
    queryFn: () => request<AppDetailPayload>(`/api/v1/apps/${id}`),
    enabled: Boolean(id),
  });
  const me = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/api/v1/auth/me"),
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      profile: "standard",
      ownership: false,
      supabase: false,
      twoAccount: false,
      password: "",
      aEmail: "",
      aPassword: "",
      bEmail: "",
      bPassword: "",
      policy: "",
      keep: false,
    },
  });
  const profile = form.watch("profile");
  const sb = profile === "supabase" || profile === "full",
    two = profile === "two-account" || profile === "full";
  const optIn = ["owner", "admin"].includes(me.data?.user?.role || "");
  const scan = useMutation({
    mutationFn: async (v: Values) => {
      if (v.profile !== "standard")
        await request("/api/v1/auth/step-up", {
          method: "POST",
          json: { password: v.password },
        });
      const path = `/api/v1/apps/${id}`;
      if (two) {
        await request(path + "/test-accounts", { method: "DELETE" });
        const deleteAfter = new Date(
          Date.now() + (v.keep ? 7 : 1) * 86400000
        ).toISOString();
        await request(path + "/test-accounts", {
          method: "POST",
          json: {
            label: "Account A",
            username: v.aEmail,
            password: v.aPassword,
            deleteAfter,
          },
        });
        await request(path + "/test-accounts", {
          method: "POST",
          json: {
            label: "Account B",
            username: v.bEmail,
            password: v.bPassword,
            deleteAfter,
          },
        });
      }
      if (sb && v.policy)
        await request(path + "/policy-exports", {
          method: "POST",
          json: {
            policy: JSON.parse(v.policy),
            deleteAfter: new Date(Date.now() + 7 * 86400000).toISOString(),
          },
        });
      return request<{ scan: { id: number } }>("/api/v1/scans", {
        method: "POST",
        json: {
          appId: Number(id),
          profile: v.profile,
          consents: {
            ownership: true,
            supabase: sb && v.supabase,
            twoAccount: two && v.twoAccount,
            keepTestAccounts: v.keep,
          },
        },
      });
    },
    onSuccess: ({ scan }) => {
      form.reset();
      navigate(`/app/scans/${scan.id}`);
    },
  });
  const demo = useMutation({
    mutationFn: async () => {
      if (!form.getValues("password"))
        throw new Error("Confirm your Kote password first.");
      await request("/api/v1/auth/step-up", {
        method: "POST",
        json: { password: form.getValues("password") },
      });
      return request<{ accounts: { username: string; password: string }[] }>(
        `/api/v1/apps/${id}/demo-test-accounts`
      );
    },
    onSuccess: ({ accounts }) => {
      form.setValue("aEmail", accounts[0].username);
      form.setValue("aPassword", accounts[0].password);
      form.setValue("bEmail", accounts[1].username);
      form.setValue("bPassword", accounts[1].password);
    },
  });
  if (appQuery.isPending || me.isPending)
    return (
      <div className="workspace-page">
        <SectionHeader title="Loading scan setup" />
        <SkeletonBlock lines={8} />
      </div>
    );
  if (appQuery.isError)
    return (
      <QueryError error={appQuery.error} onRetry={() => appQuery.refetch()} />
    );
  const app = appQuery.data?.app;
  if (!app)
    return (
      <InlineError message="This app is not available in your workspace." />
    );
  const errors = form.formState.errors;
  const field = (
    name: "password" | "aEmail" | "aPassword" | "bEmail" | "bPassword",
    label: string,
    type: string
  ) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        type={type}
        autoComplete={name === "password" ? "current-password" : "off"}
        {...form.register(name)}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
      />
      {errors[name] && (
        <small className="field-error" id={`${name}-error`}>
          {errors[name]?.message}
        </small>
      )}
    </div>
  );
  return (
    <div className="workspace-page workspace-form-page">
      <SectionHeader
        eyebrow="New scan"
        title={`Check ${app.name}`}
        description="Only the verified origin and path will be checked. Choose your consent before work starts."
      />
      <div className="workspace-form-layout">
        <form
          className="card workspace-form-card"
          onSubmit={form.handleSubmit(v => scan.mutate(v))}
          noValidate
        >
          <div className="workspace-origin-strip">
            <div>
              <strong>{app.name}</strong>
              <span className="mono">
                {app.origin}
                {app.scopePath === "/" ? "" : app.scopePath}
              </span>
            </div>
            <span className="pill">
              {app.verified ? "Ownership verified" : "Verification required"}
            </span>
          </div>
          <fieldset className="workspace-fieldset">
            <legend>Scan profile</legend>
            <div className="workspace-profile-list">
              {profiles.map(([value, title, description]) => (
                <label
                  className={`workspace-profile-option${profile === value ? " is-selected" : ""}`}
                  key={value}
                >
                  <input
                    type="radio"
                    value={value}
                    {...form.register("profile")}
                    disabled={!optIn && value !== "standard"}
                  />
                  <span>
                    <strong>{title}</strong>
                    <small>
                      {description}
                      {!optIn && value !== "standard"
                        ? " Owner or Admin only."
                        : ""}
                    </small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="workspace-fieldset">
            <legend>Consent</legend>
            <label className="workspace-consent-option">
              <input type="checkbox" {...form.register("ownership")} />
              <span>
                <strong>I own this app and authorise read-only checks</strong>
                <small>Ownership is checked again before every scan.</small>
              </span>
            </label>
            {errors.ownership && (
              <small className="field-error">{errors.ownership.message}</small>
            )}
            {sb && (
              <>
                <label className="workspace-consent-option">
                  <input type="checkbox" {...form.register("supabase")} />
                  <span>
                    <strong>I own this app and its Supabase project</strong>
                    <small>
                      Counts and column names only. No writes, no discovered
                      secret-key use.
                    </small>
                  </span>
                </label>
                {errors.supabase && (
                  <small className="field-error">
                    {errors.supabase.message}
                  </small>
                )}
              </>
            )}
            {two && (
              <>
                <label className="workspace-consent-option">
                  <input type="checkbox" {...form.register("twoAccount")} />
                  <span>
                    <strong>
                      I supply both test accounts and authorise comparison
                    </strong>
                    <small>
                      Only sign-in and observed read-only requests may be
                      replayed.
                    </small>
                  </span>
                </label>
                {errors.twoAccount && (
                  <small className="field-error">
                    {errors.twoAccount.message}
                  </small>
                )}
              </>
            )}
          </fieldset>
          {profile !== "standard" &&
            field("password", "Confirm your Kote password", "password")}
          {two && (
            <fieldset className="workspace-fieldset">
              <legend>Owner-provided test accounts</legend>
              {field("aEmail", "Account A email", "email")}
              {field("aPassword", "Account A password", "password")}
              {field("bEmail", "Account B email", "email")}
              {field("bPassword", "Account B password", "password")}
              {Number(id) === 1 && (
                <button
                  className="btn btn-outline"
                  type="button"
                  onClick={() => demo.mutate()}
                  disabled={demo.isPending}
                >
                  {demo.isPending
                    ? "Loading…"
                    : "Use fictional Chai test accounts"}
                </button>
              )}
              {demo.isError && (
                <InlineError message={errorMessage(demo.error)} />
              )}
              <label className="workspace-consent-option">
                <input type="checkbox" {...form.register("keep")} />
                <span>
                  <strong>Keep encrypted accounts for seven days</strong>
                  <small>
                    Otherwise they are deleted after this scan. A new recheck
                    may need fresh accounts.
                  </small>
                </span>
              </label>
            </fieldset>
          )}
          {sb && (
            <fieldset className="workspace-fieldset">
              <legend>Optional policy export</legend>
              <details>
                <summary>Read-only export query for your SQL editor</summary>
                <pre className="public-json" tabIndex={0}>
                  {policyQuery}
                </pre>
              </details>
              <label htmlFor="policy">
                Policy metadata JSON, never table rows
              </label>
              <textarea
                id="policy"
                className="workspace-policy-input"
                rows={7}
                {...form.register("policy")}
                aria-invalid={Boolean(errors.policy)}
              />
              {errors.policy && (
                <small className="field-error">{errors.policy.message}</small>
              )}
              <p className="field-help">
                Encrypted at rest and deleted after seven days. Kote never
                executes the suggested SQL.
              </p>
            </fieldset>
          )}
          {scan.isError && <InlineError message={errorMessage(scan.error)} />}
          <p className="workspace-consent-note">
            <LockKeyhole size={16} />
            <span>
              2 requests/second · 2 concurrent · 200 pages · 600 requests · 15
              minutes · 50 MB. Cancel at any time.
            </span>
          </p>
          <div className="workspace-form-actions">
            <Link className="btn btn-outline" to={`/app/apps/${id}`}>
              Cancel
            </Link>
            <button
              className="btn btn-primary"
              disabled={scan.isPending || !app.verified}
            >
              {scan.isPending ? "Starting…" : "Start read-only scan"}
            </button>
          </div>
        </form>
        <aside className="workspace-form-aside">
          <Check size={20} />
          <h2>Permission before capability</h2>
          <p>
            Standard is available to members. Supabase and two-account checks
            need Owner or Admin consent and a fresh password confirmation.
          </p>
          <Link className="text-link" to="/scanner">
            Read the scanner’s code of conduct
          </Link>
        </aside>
      </div>
    </div>
  );
}
