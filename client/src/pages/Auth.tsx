/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Check, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Credit, Logo, WhatsAppButton } from "@/components/kote/brand";
import { errorMessage, request, type MePayload } from "@/components/kote/WorkspaceData";
import "@/components/kote/auth.css";

type AuthMode = "login" | "signup" | "forgot" | "reset" | "invite";
type ForgotPasswordPayload = { success?: boolean; demoLink?: string };

const demoAccounts = [
  { email: "owner@pixelkatte.demo", role: "Owner" },
  { email: "admin@pixelkatte.demo", role: "Admin" },
  { email: "member@pixelkatte.demo", role: "Member" },
  { email: "client@chaicorner.demo", role: "Client viewer" },
  { email: "owner@solo.demo", role: "Owner · Solo Maker" },
  { email: "admin@kote.demo", role: "Platform admin" },
];

function getMode(pathname: string): AuthMode {
  if (pathname.startsWith("/signup")) return "signup";
  if (pathname.startsWith("/forgot-password")) return "forgot";
  if (pathname.startsWith("/reset-password")) return "reset";
  if (pathname.startsWith("/invite")) return "invite";
  return "login";
}

function passwordChecks(password: string) {
  return [
    ["10 or more characters", password.length >= 10],
    ["One letter", /[A-Za-z]/.test(password)],
    ["One number", /\d/.test(password)],
  ] as const;
}

function isPlatformAdmin(payload: MePayload, email: string): boolean {
  const role = String(payload.user?.role || "");
  // The current API should return platformAdmin/platform_admin. Until its user shape
  // does so, the seeded platform-admin account is the only safe compatibility case.
  return ["platformAdmin", "platform_admin"].includes(role) || (email.toLowerCase() === "admin@kote.demo" && role === "admin");
}

export default function Auth() {
  const location = useLocation();
  const navigate = useNavigate();
  const { token } = useParams();
  const mode = getMode(location.pathname);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitError, setSubmitError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [demoLink, setDemoLink] = useState("");
  const [inviteName, setInviteName] = useState("");
  const checks = passwordChecks(mode === "reset" ? newPassword : password);
  const emailError = touched.email && email && !/^\S+@\S+\.\S+$/.test(email) ? "Enter a valid email address." : "";
  const nameError = touched.name && mode === "signup" && !name.trim() ? "Enter your name." : "";
  const workspaceError = touched.workspaceName && mode === "signup" && !workspaceName.trim() ? "Enter a workspace name." : "";
  const inviteNameError = touched.inviteName && mode === "invite" && !inviteName.trim() ? "Enter your name." : "";
  const passwordRequired = mode === "signup" || mode === "reset" || mode === "invite";
  const passwordError = touched.password && passwordRequired && !checks.every(([, valid]) => valid) ? "Use the requirements below to create a password." : "";
  const actionLabel = mode === "login" ? "Log in" : mode === "signup" ? "Create account" : mode === "forgot" ? "Send reset link" : mode === "reset" ? "Set new password" : "Accept invitation";
  const submit = useMutation({
    mutationFn: async () => {
      if (mode === "login") return request<MePayload>("/api/v1/auth/login", { method: "POST", json: { email, password } });
      if (mode === "signup") return request<MePayload>("/api/v1/auth/signup", { method: "POST", json: { email, password, name: name.trim(), workspaceName: workspaceName.trim() } });
      if (mode === "forgot") return request<ForgotPasswordPayload>("/api/v1/auth/forgot-password", { method: "POST", json: { email } });
      if (mode === "reset") return request<unknown>("/api/v1/auth/reset-password", { method: "POST", json: { token, password: newPassword } });
      return request<MePayload>("/api/v1/auth/invite-accept", { method: "POST", json: { token, password, name: inviteName.trim() } });
    },
    onSuccess: (result) => {
      setSubmitError("");
      if (mode === "forgot") {
        const recovery = result as ForgotPasswordPayload;
        setDemoLink(recovery.demoLink || "");
        setSuccessMessage("If an account uses that email, a reset link is on its way. Delivery is simulated in demo mode.");
      } else if (mode === "reset") {
        setSuccessMessage("Your password has been changed. You can log in with it now.");
        window.setTimeout(() => navigate("/login"), 900);
      } else if (mode === "login") {
        navigate(isPlatformAdmin(result as MePayload, email) ? "/admin" : "/app");
      } else {
        navigate("/app");
      }
    },
    onError: (error) => setSubmitError(errorMessage(error)),
  });

  const chooseDemo = (demoEmail: string) => { setEmail(demoEmail); setPassword("Demo@12345"); setSubmitError(""); setTouched({}); };
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched({ email: true, password: true, name: true, workspaceName: true, inviteName: true });
    setSubmitError("");
    if ((mode !== "reset" && mode !== "invite" && !email) || emailError || (mode === "signup" && (nameError || workspaceError)) || (mode === "invite" && inviteNameError) || (passwordRequired && (!password && mode !== "reset" || passwordError)) || (mode === "reset" && !checks.every(([, valid]) => valid))) return;
    submit.mutate();
  };

  return <div className="auth-page"><header className="auth-header"><Logo /><Link className="auth-header-link" to="/scanner">How scanning works <ArrowRight size={15} aria-hidden="true" /></Link></header><main className="auth-main"><section className="auth-panel"><div className="auth-panel-inner"><div className="auth-kicker"><span className="auth-kicker-mark"><ShieldCheck size={15} aria-hidden="true" /></span>Ownership-first security checks</div><AuthCopy mode={mode} /><div className="auth-switch">{mode === "login" || mode === "forgot" || mode === "reset" ? <>New to Kote? <Link to="/signup">Create an account</Link></> : <>Already have an account? <Link to="/login">Log in</Link></>}</div><form className="auth-form" onSubmit={handleSubmit} noValidate>{mode === "signup" && <><AuthField label="Your name" id="auth-name" value={name} onChange={setName} placeholder="Asha Rao" autoComplete="name" onBlur={() => setTouched((current) => ({ ...current, name: true }))} error={nameError} /><AuthField label="Workspace name" id="auth-workspace-name" value={workspaceName} onChange={setWorkspaceName} placeholder="Asha's studio" autoComplete="organization" onBlur={() => setTouched((current) => ({ ...current, workspaceName: true }))} error={workspaceError} /></>}{mode === "invite" && <AuthField label="Your name" id="invite-name" value={inviteName} onChange={setInviteName} placeholder="Asha Rao" autoComplete="name" onBlur={() => setTouched((current) => ({ ...current, inviteName: true }))} error={inviteNameError} />}{mode !== "reset" && <AuthField label="Email address" id="auth-email" value={email} onChange={setEmail} placeholder="you@example.com" type="email" autoComplete="email" onBlur={() => setTouched((current) => ({ ...current, email: true }))} error={emailError} icon={<Mail size={16} aria-hidden="true" />} />}{mode !== "forgot" && mode !== "reset" && <PasswordField label="Password" id="auth-password" value={password} onChange={setPassword} show={showPassword} onToggle={() => setShowPassword((value) => !value)} onBlur={() => setTouched((current) => ({ ...current, password: true }))} autoComplete={mode === "login" ? "current-password" : "new-password"} error={passwordError} />}{mode === "reset" && <PasswordField label="New password" id="auth-new-password" value={newPassword} onChange={setNewPassword} show={showNewPassword} onToggle={() => setShowNewPassword((value) => !value)} onBlur={() => setTouched((current) => ({ ...current, password: true }))} autoComplete="new-password" error={passwordError} />}{(mode === "signup" || mode === "reset" || mode === "invite") && <PasswordChecklist checks={checks} />}{mode === "login" && <div className="auth-under-row"><Link to="/forgot-password">Forgot password?</Link></div>}{submitError && <div className="auth-error" role="alert"><span aria-hidden="true">!</span><p>{submitError}</p></div>}{successMessage && <div className="auth-success" role="status"><Check size={16} aria-hidden="true" /><div><p>{successMessage}</p>{demoLink && <a className="auth-demo-link" href={demoLink}>Demo mode: this link would be emailed. Open reset link</a>}</div></div>}<button className="btn btn-primary auth-submit" type="submit" disabled={submit.isPending}>{submit.isPending ? "Working…" : actionLabel}<ArrowRight size={16} aria-hidden="true" /></button></form>{mode === "login" && <DemoAccounts onChoose={chooseDemo} />}{mode === "login" && <p className="auth-disclaimer">Demo accounts use <span className="mono">Demo@12345</span>. Use only the fictional data provided for this workspace.</p>}</div></section><aside className="auth-aside"><div className="auth-aside-architecture" aria-hidden="true"><div className="auth-aside-block"><span /><span /><span /></div><div className="auth-aside-wall"><i /><i /><i /><i /><i /><i /><i /><i /></div></div><div className="auth-aside-copy"><span className="auth-kicker">A quieter way to check</span><h2>Check it before someone else does.</h2><p>See the evidence, understand the risk, and get a fix prompt you can review before you change your app.</p><div className="auth-aside-rule" /></div><div className="auth-aside-footer"><Credit /><WhatsAppButton /></div></aside></main></div>;
}

function AuthCopy({ mode }: { mode: AuthMode }) {
  const copy = useMemo(() => ({
    login: ["Welcome back", "Log in to inspect the apps your workspace owns."],
    signup: ["Start with a verified origin", "Create a Kote workspace and make your first app check readable."],
    forgot: ["Find your way back in", "Enter the email on your Kote account and we’ll send the next step."],
    reset: ["Choose a new password", "Use a password you do not reuse on the app you scan."],
    invite: ["You’re invited to Kote", "Accept your workspace invitation and choose your account password."],
  } as Record<AuthMode, [string, string]>)[mode], [mode]);
  return <><h1>{copy[0]}</h1><p className="auth-subtitle">{copy[1]}</p></>;
}

function AuthField({ label, id, value, onChange, placeholder, type = "text", autoComplete, onBlur, error, icon }: { label: string; id: string; value: string; onChange: (value: string) => void; placeholder: string; type?: string; autoComplete?: string; onBlur?: () => void; error?: string; icon?: React.ReactNode }) {
  return <div className="field auth-field"><label htmlFor={id}>{label}</label><div className="auth-input-wrap">{icon}<input id={id} type={type} value={value} placeholder={placeholder} autoComplete={autoComplete} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} /></div>{error && <small id={`${id}-error`} className="field-error">{error}</small>}</div>;
}

function PasswordField({ label, id, value, onChange, show, onToggle, autoComplete, onBlur, error }: { label: string; id: string; value: string; onChange: (value: string) => void; show: boolean; onToggle: () => void; autoComplete?: string; onBlur?: () => void; error?: string }) {
  return <div className="field auth-field"><label htmlFor={id}>{label}</label><div className="auth-input-wrap"><KeyRound size={16} aria-hidden="true" /><input id={id} type={show ? "text" : "password"} value={value} autoComplete={autoComplete} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} /><button className="auth-password-toggle" type="button" aria-label={show ? "Hide password" : "Show password"} onClick={onToggle}>{show ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button></div>{error && <small id={`${id}-error`} className="field-error">{error}</small>}</div>;
}

function PasswordChecklist({ checks }: { checks: readonly (readonly [string, boolean])[] }) {
  return <ul className="auth-password-checklist" aria-label="Password requirements">{checks.map(([label, valid]) => <li className={valid ? "is-valid" : ""} key={label}><span aria-hidden="true">{valid ? <Check size={12} /> : "·"}</span>{label}</li>)}</ul>;
}

function DemoAccounts({ onChoose }: { onChoose: (email: string) => void }) {
  return <section className="auth-demo-accounts" aria-labelledby="demo-accounts-title"><div className="auth-demo-heading"><div><span className="auth-kicker">Demo mode</span><h2 id="demo-accounts-title">Try a demo account</h2></div><span className="pill">No real data</span></div><div className="auth-demo-list">{demoAccounts.map((account) => <button type="button" key={account.email} onClick={() => onChoose(account.email)}><span className="auth-demo-avatar">{account.email.slice(0, 1).toUpperCase()}</span><span><strong>{account.role}</strong><small>{account.email}</small></span><ArrowRight size={15} aria-hidden="true" /></button>)}</div></section>;
}
