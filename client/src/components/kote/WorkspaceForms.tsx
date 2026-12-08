/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Check,
  Clipboard,
  Copy,
  FileKey2,
  Globe2,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  Upload,
  WandSparkles,
} from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Severity } from "./brand";
import {
  errorMessage,
  request,
  type AppDetailPayload,
  type AppRecord,
  type MePayload,
  type VerificationPayload,
  type VerificationRecord,
} from "./WorkspaceData";
import {
  InlineError,
  QueryError,
  SectionHeader,
  SkeletonBlock,
} from "./WorkspaceShell";

const verificationMethods = [
  {
    id: "meta",
    label: "Meta tag",
    description: "Add one line to the home page head.",
    icon: FileKey2,
  },
  {
    id: "file",
    label: "Verification file",
    description: "Serve a text file at /.well-known/kote-verify.txt.",
    icon: Upload,
  },
  {
    id: "dns",
    label: "DNS record",
    description: "Add a TXT record to _kote on the app host.",
    icon: Globe2,
  },
] as const;
const scanProfiles = [
  {
    id: "standard",
    label: "Standard check",
    description:
      "Crawl, bundles, secrets, headers, exposed files, dependencies, and unauthenticated access.",
  },
  {
    id: "supabase",
    label: "Standard + Supabase",
    description:
      "Inspect the public key and table access with read-only count checks.",
  },
  {
    id: "two-account",
    label: "Standard + two accounts",
    description:
      "Compare two owner-supplied test accounts without writing to the app.",
  },
  {
    id: "full",
    label: "Full check",
    description:
      "Run both opt-in checks after confirming ownership and a recent step-up.",
  },
] as const;
type ScanProfile = (typeof scanProfiles)[number]["id"];
function Field({
  label,
  name,
  value,
  onChange,
  placeholder,
  type = "text",
  required = false,
  helper,
  error,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  helper?: string;
  error?: string;
}) {
  return (
    <div className="field workspace-field">
      <label htmlFor={name}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        placeholder={placeholder}
        required={required}
        onChange={event => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={helper || error ? `${name}-help` : undefined}
      />
      {(helper || error) && (
        <small
          id={`${name}-help`}
          className={error ? "field-error" : "field-help"}
        >
          {error || helper}
        </small>
      )}
    </div>
  );
}
function useAppDetail(id?: string) {
  return useQuery({
    queryKey: ["app", id],
    queryFn: () => request<AppDetailPayload>(`/api/v1/apps/${id}`),
    enabled: Boolean(id),
    retry: 1,
  });
}

export function AddAppPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [origin, setOrigin] = useState("");
  const [platform, setPlatform] = useState("other");
  const [repoUrl, setRepoUrl] = useState("");
  const [formError, setFormError] = useState("");
  const create = useMutation({
    mutationFn: () =>
      request<{ app: AppRecord }>("/api/v1/apps", {
        method: "POST",
        json: {
          name,
          origin,
          platform: platform === "other" ? undefined : platform,
          repoUrl: repoUrl || undefined,
        },
      }),
    onSuccess: ({ app }) => navigate(`/app/apps/${app.id}/verify`),
    onError: error => setFormError(errorMessage(error)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    try {
      const url = new URL(origin);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.search ||
        url.hash ||
        url.username ||
        url.password
      )
        throw new Error("Use a clean http or https origin.");
      create.mutate();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Enter a valid app origin."
      );
    }
  };
  return (
    <div className="workspace-page workspace-form-page">
      <SectionHeader
        eyebrow="Register an app"
        title="Start with an origin you control"
        description="Kote verifies ownership before it sends a scan request. You can change the details later."
      />
      <div className="workspace-form-layout">
        <form className="card workspace-form-card" onSubmit={submit} noValidate>
          <div className="workspace-form-step">
            <span>01</span>
            <div>
              <h2 className="section-title">App details</h2>
              <p className="muted">
                The exact origin becomes the scan boundary.
              </p>
            </div>
          </div>
          <Field
            label="App name"
            name="app-name"
            value={name}
            onChange={setName}
            placeholder="Chai Corner Orders"
            required
            helper="Use a name your team will recognise."
          />
          <Field
            label="App origin"
            name="app-origin"
            value={origin}
            onChange={setOrigin}
            placeholder="https://orders.example.com"
            required
            helper="Kote will not follow redirects to another host."
          />
          <div className="field workspace-field">
            <label htmlFor="platform">
              Builder or platform <span className="muted">(optional)</span>
            </label>
            <select
              id="platform"
              value={platform}
              onChange={event => setPlatform(event.target.value)}
            >
              <option value="other">Detect automatically</option>
              <option value="lovable">Lovable</option>
              <option value="bolt">Bolt</option>
              <option value="replit">Replit</option>
              <option value="v0">v0</option>
              <option value="base44">Base44</option>
            </select>
            <small className="field-help">
              This makes fix prompts more precise; it does not change what Kote
              checks.
            </small>
          </div>
          <Field
            label="Repository link"
            name="repo-url"
            value={repoUrl}
            onChange={setRepoUrl}
            placeholder="https://github.com/you/project"
            helper="Optional. Kote never clones or changes the repository."
          />
          {formError && <InlineError message={formError} />}
          <div className="workspace-form-actions">
            <Link className="btn btn-outline" to="/app">
              Cancel
            </Link>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={create.isPending}
            >
              {create.isPending ? "Registering…" : "Register app"}
            </button>
          </div>
        </form>
        <aside className="workspace-form-aside">
          <div className="workspace-aside-mark">
            <ShieldCheck size={20} aria-hidden="true" />
          </div>
          <h2 className="section-title">Ownership comes first</h2>
          <p className="muted">
            Choose one proof method, publish the exact token, then check the
            origin.
          </p>
          <ol className="workspace-mini-steps">
            <li>
              <span>1</span>Register the origin
            </li>
            <li>
              <span>2</span>Publish the proof token
            </li>
            <li>
              <span>3</span>Check ownership
            </li>
          </ol>
        </aside>
      </div>
    </div>
  );
}

export function VerifyAppPage() {
  const { id } = useParams();
  const appQuery = useAppDetail(id);
  const verificationQuery = useQuery({
    queryKey: ["verification", id],
    queryFn: () =>
      request<VerificationPayload>(`/api/v1/apps/${id}/verification`),
    enabled: Boolean(id),
    retry: false,
  });
  const [method, setMethod] =
    useState<(typeof verificationMethods)[number]["id"]>("file");
  const [notice, setNotice] = useState("");
  const [verificationError, setVerificationError] = useState("");
  const [verification, setVerification] = useState<VerificationRecord | null>(
    null
  );
  const [instructions, setInstructions] = useState("");
  const [copied, setCopied] = useState("");
  useEffect(() => {
    const current = verificationQuery.data?.verification;
    if (current && !verification) {
      setVerification(current);
      setMethod((current.method as typeof method) || "file");
      setInstructions(verificationQuery.data?.instructions || "");
    }
  }, [verificationQuery.data, verification]);
  const issue = useMutation({
    mutationFn: () =>
      request<{ verification?: VerificationRecord; instructions?: string }>(
        `/api/v1/apps/${id}/verify`,
        { method: "POST", json: { method } }
      ),
    onSuccess: result => {
      setVerificationError("");
      setVerification(result.verification || null);
      setInstructions(result.instructions || "");
      setNotice("New instructions created for the selected method.");
      verificationQuery.refetch();
    },
    onError: error => setVerificationError(errorMessage(error)),
  });
  const check = useMutation({
    mutationFn: () =>
      request<VerificationPayload>(`/api/v1/apps/${id}/verification/check`, {
        method: "POST",
      }),
    onSuccess: result => {
      setVerification(result.verification || null);
      setNotice(
        result.verified
          ? "Ownership verified. You can start a scan."
          : "The proof was not found yet. Check the instructions and try again."
      );
      setVerificationError("");
      appQuery.refetch();
    },
    onError: error => setVerificationError(errorMessage(error)),
  });
  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      setCopied("");
    }
  };
  if (appQuery.isPending)
    return <FormSkeleton title="Loading verification steps" />;
  if (appQuery.isError)
    return (
      <QueryError error={appQuery.error} onRetry={() => appQuery.refetch()} />
    );
  const app = appQuery.data?.app;
  if (!app)
    return (
      <InlineError
        message="This app was not returned by the workspace."
        onRetry={() => appQuery.refetch()}
      />
    );
  const token = instructions.match(/kote-[A-Za-z0-9_-]+/)?.[0] || "";
  const currentInstructions =
    instructions ||
    verificationQuery.data?.instructions ||
    "Choose a method and create instructions to receive the current token.";
  return (
    <div className="workspace-page workspace-form-page">
      <SectionHeader
        eyebrow="Verify ownership"
        title={`Prove you control ${app.name || "this app"}`}
        description="Kote checks the selected proof on the live origin. Existing instructions stay visible until you deliberately choose another method."
      />
      <div className="workspace-form-layout">
        <div className="card workspace-form-card">
          <div className="workspace-origin-strip">
            <span className="workspace-app-favicon" aria-hidden="true">
              {(app.name || "A").slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{app.name || "Unnamed app"}</strong>
              <span className="mono">
                {app.origin || "Origin not provided"}
              </span>
            </div>
            <Severity level={app.riskLevel || "Info"} />
          </div>
          <div className="workspace-method-grid">
            {verificationMethods.map(item => {
              const Icon = item.icon;
              const selected = method === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  className={`workspace-method-card${selected ? " is-selected" : ""}`}
                  onClick={() => {
                    setMethod(item.id);
                    setNotice("");
                    setVerificationError("");
                  }}
                  aria-pressed={selected}
                >
                  <span className="workspace-method-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <strong>{item.label}</strong>
                  <span>{item.description}</span>
                  {selected && (
                    <Check
                      className="workspace-method-check"
                      size={16}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div className="workspace-verification-instructions">
            <div className="workspace-instruction-title">
              <KeyRound size={17} aria-hidden="true" />
              <strong>
                {method === "meta"
                  ? "Add the meta tag"
                  : method === "file"
                    ? "Serve the verification file"
                    : "Add the DNS TXT record"}
              </strong>
            </div>
            <p>{currentInstructions}</p>
            <div className="workspace-copy-row">
              {token && (
                <button
                  className="btn btn-outline"
                  type="button"
                  onClick={() => copy(token, "token")}
                >
                  <Copy size={14} aria-hidden="true" />
                  {copied === "token" ? "Copied" : "Copy token"}
                </button>
              )}
              <button
                className="btn btn-outline"
                type="button"
                onClick={() => copy(currentInstructions, "instructions")}
              >
                <Copy size={14} aria-hidden="true" />
                {copied === "instructions" ? "Copied" : "Copy instructions"}
              </button>
            </div>
            {verification && (
              <div
                className={`workspace-verification-state is-${String(verification.status || "pending").toLowerCase()}`}
                role="status"
              >
                <span aria-hidden="true" />
                {verification.status || "pending"}
                {verification.lastCheckedAt
                  ? ` · checked ${new Date(verification.lastCheckedAt).toLocaleString()}`
                  : ""}
              </div>
            )}
          </div>
          {verificationError && <InlineError message={verificationError} />}
          {notice && (
            <div className="workspace-success" role="status">
              <Check size={16} aria-hidden="true" />
              {notice}
            </div>
          )}
          <div className="workspace-form-actions">
            <Link className="btn btn-outline" to={`/app/apps/${app.id}`}>
              Not now
            </Link>
            <button
              className="btn btn-outline"
              type="button"
              onClick={() => issue.mutate()}
              disabled={issue.isPending}
            >
              {issue.isPending
                ? "Creating…"
                : verification?.method === method
                  ? "Choose another method to replace token"
                  : "Create instructions"}
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => check.mutate()}
              disabled={check.isPending || !verification}
            >
              {check.isPending ? "Checking…" : "Check now"}
            </button>
          </div>
        </div>
        <aside className="workspace-form-aside">
          <div className="workspace-aside-mark">
            <Clipboard size={20} aria-hidden="true" />
          </div>
          <h2 className="section-title">One boundary, every request</h2>
          <p className="muted">
            Only the verified origin and optional base path can be crawled. Kote
            never follows a redirect to another host.
          </p>
          <Link className="workspace-inline-link" to="/scanner">
            Read the scanner rules
          </Link>
        </aside>
      </div>
    </div>
  );
}

export { default as ScanConfigPage } from "./ScanSetup";

function FormSkeleton({ title }: { title: string }) {
  return (
    <div className="workspace-page workspace-form-page">
      <SectionHeader
        eyebrow="Workspace"
        title={title}
        description="Fetching the latest app details."
      />
      <div className="workspace-form-layout">
        <div className="card workspace-form-card">
          <SkeletonBlock lines={10} />
        </div>
        <aside className="workspace-form-aside">
          <SkeletonBlock lines={5} />
        </aside>
      </div>
    </div>
  );
}
