/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Check,
  CircleAlert,
  Download,
  KeyRound,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  Waypoints,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  errorMessage,
  normalizeRole,
  request,
  roleLabel,
  type MePayload,
  type WorkspaceUser,
} from "./WorkspaceData";
import {
  InlineError,
  QueryError,
  SectionHeader,
  SkeletonBlock,
} from "./WorkspaceShell";
import "./SettingsOperations.css";

export type SettingsSection =
  | "team"
  | "account"
  | "integrations"
  | "data"
  | "workspace-switch"
  | "workspace";

export interface SettingsOperationsProps {
  section?: SettingsSection | string;
  role?: string;
  user?: WorkspaceUser;
}

type TeamMember = {
  id: number;
  userId: number;
  email: string;
  name?: string | null;
  role: string;
  clientId?: number | null;
  createdAt?: string;
};

type TeamPayload = { members?: TeamMember[] };
type InvitePayload = {
  invite?: { email?: string; role?: string; expiresAt?: string };
  demoLink?: string;
};
type Integration = {
  kind?: string;
  status?: string;
  simulated?: boolean;
  config?: { repoUrl?: string | null } | null;
  updatedAt?: string | null;
};
type IntegrationsPayload = { integrations?: Integration[] };
type WorkspaceMembership = { role?: string; clientId?: number | null };
type WorkspaceSwitchRecord = {
  workspace?: {
    id?: number | string;
    name?: string;
    plan?: string;
    agency?: boolean;
    watermarkOn?: boolean;
  };
  membership?: WorkspaceMembership;
  members?: Array<{
    userId?: number;
    email?: string;
    name?: string;
    role?: string;
    clientId?: number | null;
  }>;
};
type WorkspacesPayload = { workspaces?: WorkspaceSwitchRecord[] };
type SettingsRecord = {
  workspace?: { id?: number | string; name?: string; plan?: string };
  retentionDays?: number;
  notifications?: Record<string, unknown> | boolean;
};
type ExportPayload = Record<string, unknown>;
type LifecycleAction = "reset" | "delete";
type LifecycleVariables = {
  action: LifecycleAction;
  password: string;
  typedConfirm: string;
};
type LifecyclePayload = {
  success?: boolean;
  reset?: boolean;
  deleted?: boolean;
};

type InviteValues = z.infer<typeof inviteSchema>;
type PasswordValues = z.infer<typeof passwordSchema>;
type GithubValues = z.infer<typeof githubSchema>;
type RetentionValues = z.infer<typeof retentionSchema>;
type WorkspaceValues = z.infer<typeof workspaceSchema>;

const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .max(320, "Email addresses must be 320 characters or fewer."),
  role: z.enum(["admin", "member"]),
});
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(10, "Use at least 10 characters.")
      .regex(/[A-Za-z]/, "Include at least one letter.")
      .regex(/\d/, "Include at least one number."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine(values => values.newPassword === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });
const githubSchema = z.object({
  enabled: z.boolean(),
  repoUrl: z.union([
    z.literal(""),
    z.string().url("Enter a complete repository URL.").max(2048),
  ]),
});
const retentionSchema = z.object({
  retentionDays: z
    .number()
    .int("Use a whole number of days.")
    .min(1, "Retention must be at least 1 day.")
    .max(3650, "Retention cannot exceed 3,650 days."),
});
const workspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a workspace name.")
    .max(160, "Workspace names must be 160 characters or fewer."),
  notifications: z.boolean(),
});

const sectionMeta: Record<
  SettingsSection,
  { title: string; description: string }
> = {
  team: {
    title: "Team access",
    description:
      "See who belongs to this workspace and invite teammates when your role allows it.",
  },
  account: {
    title: "Account security",
    description:
      "Change your password without changing the seeded demo credentials unless you explicitly submit this form.",
  },
  integrations: {
    title: "Integrations",
    description:
      "Connect the simulated GitHub adapter with a repository URL. No external calls are made.",
  },
  data: {
    title: "Data controls",
    description:
      "Set workspace retention and download a redacted export. Destructive operations remain unavailable until their backend jobs are complete.",
  },
  "workspace-switch": {
    title: "Switch workspace",
    description:
      "Choose one of the workspaces this account belongs to. Workspace membership is the only access list shown here.",
  },
  workspace: {
    title: "Workspace settings",
    description:
      "Update the workspace name and notification preference with an explicit save.",
  },
};

function normalizedSection(value?: string): SettingsSection {
  if (value && value in sectionMeta) return value as SettingsSection;
  return "team";
}

function canManage(role?: string): boolean {
  return Boolean(role) && ["owner", "admin"].includes(normalizeRole(role));
}
function canSeeTeam(role?: string): boolean {
  return (
    Boolean(role) && ["owner", "admin", "member"].includes(normalizeRole(role))
  );
}
function isOwnerOrAdmin(role?: string): boolean {
  return canManage(role);
}

function FieldError({ message, id }: { message?: string; id?: string }) {
  return message ? (
    <span id={id} className="kote-settings-field-error" role="alert">
      <CircleAlert size={14} aria-hidden="true" />
      {message}
    </span>
  ) : null;
}

function PermissionNote({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="kote-settings-notice kote-settings-notice-muted"
      role="note"
    >
      <ShieldCheck size={17} aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

function MutationFeedback({
  error,
  success,
}: {
  error?: unknown;
  success?: string;
}) {
  if (error) return <InlineError message={errorMessage(error)} />;
  if (success)
    return (
      <div className="kote-settings-success" role="status">
        <Check size={16} aria-hidden="true" />
        {success}
      </div>
    );
  return null;
}

function SettingsLoading({ title }: { title: string }) {
  return (
    <div className="workspace-page">
      <SectionHeader
        eyebrow="Settings"
        title={title}
        description="Loading the current values from the workspace API."
      />
      <section
        className="workspace-section-block card kote-settings-card"
        aria-busy="true"
      >
        <SkeletonBlock lines={5} />
      </section>
    </div>
  );
}

function SettingsNav({ active }: { active: SettingsSection }) {
  const items: Array<[SettingsSection, string]> = [
    ["team", "Team"],
    ["account", "Account"],
    ["integrations", "Integrations"],
    ["data", "Data"],
    ["workspace-switch", "Switch workspace"],
  ];
  return (
    <nav
      className="workspace-settings-nav kote-settings-nav"
      aria-label="Settings sections"
    >
      {items.map(([key, label]) => (
        <Link
          key={key}
          to={`/app/settings/${key === "workspace-switch" ? "workspace-switch" : key}`}
          className={active === key ? "is-active" : ""}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

function TeamSection({
  role,
  payload,
  refetch,
}: {
  role?: string;
  payload?: TeamPayload;
  refetch: () => void;
}) {
  const manageable = canManage(role);
  const owner = normalizeRole(role) === "owner";
  const [success, setSuccess] = useState("");
  const invite = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: owner ? "member" : "member" },
    mode: "onBlur",
  });
  const mutation = useMutation({
    mutationFn: (values: InviteValues) =>
      request<InvitePayload>("/api/v1/team/invites", {
        method: "POST",
        json: values,
      }),
    onSuccess: result => {
      invite.reset({ email: "", role: owner ? "member" : "member" });
      setSuccess(
        result.demoLink
          ? `Invitation created. Demo link: ${result.demoLink}`
          : "Invitation created. The simulated delivery queue has the invite."
      );
      refetch();
    },
  });
  const members = payload?.members || [];
  return (
    <div className="kote-settings-stack">
      <div className="kote-settings-section-heading">
        <div>
          <span className="workspace-eyebrow">Current members</span>
          <h2 className="section-title">People with workspace access</h2>
        </div>
        <span className="kote-settings-count">
          {members.length} {members.length === 1 ? "person" : "people"}
        </span>
      </div>
      {members.length === 0 ? (
        <div className="kote-settings-empty">
          <Users size={18} aria-hidden="true" />
          <p>No team members were returned by the workspace API.</p>
        </div>
      ) : (
        <div className="kote-settings-member-list">
          {members.map(member => (
            <div
              className="kote-settings-member"
              key={member.id || member.userId}
            >
              <span className="workspace-avatar" aria-hidden="true">
                {(member.name || member.email || "?").slice(0, 1).toUpperCase()}
              </span>
              <div>
                <strong>{member.name || member.email}</strong>
                <small>{member.name ? member.email : ""}</small>
              </div>
              <span className="pill">{roleLabel(member.role)}</span>
            </div>
          ))}
        </div>
      )}
      {!manageable && (
        <PermissionNote>
          {normalizeRole(role) === "member"
            ? "Members can view the team roster, but only owners and admins can send invitations."
            : "Team management is not available to this role."}
        </PermissionNote>
      )}
      {manageable && (
        <form
          className="kote-settings-form kote-settings-invite"
          onSubmit={invite.handleSubmit(values => {
            setSuccess("");
            mutation.mutate(values);
          })}
          noValidate
        >
          <div className="kote-settings-section-heading">
            <div>
              <span className="workspace-eyebrow">Invite</span>
              <h2 className="section-title">Add a teammate</h2>
            </div>
          </div>
          <div className="kote-settings-form-grid">
            <div className="workspace-field">
              <label htmlFor="team-invite-email">
                Email address <span aria-hidden="true">*</span>
              </label>
              <input
                id="team-invite-email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                {...invite.register("email")}
                aria-invalid={Boolean(invite.formState.errors.email)}
                aria-describedby="team-invite-email-help team-invite-email-error"
              />
              <span className="field-help" id="team-invite-email-help">
                The invite expires after seven days.
              </span>
              <FieldError message={invite.formState.errors.email?.message} />
            </div>
            <div className="workspace-field">
              <label htmlFor="team-invite-role">
                Role <span aria-hidden="true">*</span>
              </label>
              <select
                id="team-invite-role"
                {...invite.register("role")}
                aria-invalid={Boolean(invite.formState.errors.role)}
              >
                <option value="member">Member</option>
                {owner && <option value="admin">Admin</option>}
              </select>
              <span className="field-help">
                {owner
                  ? "Admins can manage workspace settings; members remain read-only here."
                  : "Admins can invite members but cannot create another admin."}
              </span>
              <FieldError message={invite.formState.errors.role?.message} />
            </div>
          </div>
          <div className="kote-settings-actions">
            <button
              className="btn btn-primary"
              type="submit"
              disabled={mutation.isPending}
            >
              <Send size={16} aria-hidden="true" />
              {mutation.isPending ? "Sending…" : "Send invitation"}
            </button>
          </div>
          <MutationFeedback error={mutation.error} success={success} />
        </form>
      )}
    </div>
  );
}

function AccountSection({ user }: { user?: WorkspaceUser }) {
  const [success, setSuccess] = useState("");
  const form = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
    mode: "onBlur",
  });
  const mutation = useMutation({
    mutationFn: (values: PasswordValues) =>
      request<{ success?: boolean }>("/api/v1/account/password", {
        method: "POST",
        json: {
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        },
      }),
    onSuccess: () => {
      form.reset();
      setSuccess(
        "Password changed. Your other sessions remain governed by the current authentication policy."
      );
    },
  });
  return (
    <div className="kote-settings-stack">
      <div className="kote-settings-account">
        <span className="workspace-avatar" aria-hidden="true">
          {(user?.name || user?.email || "?").slice(0, 1).toUpperCase()}
        </span>
        <div>
          <strong>{user?.name || "Signed-in account"}</strong>
          <span>{user?.email || "Email not returned"}</span>
          <small>{roleLabel(user?.role)}</small>
        </div>
      </div>
      <form
        className="kote-settings-form"
        onSubmit={form.handleSubmit(values => {
          setSuccess("");
          mutation.mutate(values);
        })}
        noValidate
      >
        <div className="kote-settings-section-heading">
          <div>
            <span className="workspace-eyebrow">Password</span>
            <h2 className="section-title">Change your password</h2>
          </div>
        </div>
        <div className="kote-settings-form-grid kote-settings-form-grid-single">
          <div className="workspace-field">
            <label htmlFor="account-current-password">
              Current password <span aria-hidden="true">*</span>
            </label>
            <input
              id="account-current-password"
              type="password"
              autoComplete="current-password"
              {...form.register("currentPassword")}
              aria-invalid={Boolean(form.formState.errors.currentPassword)}
            />
            <FieldError
              message={form.formState.errors.currentPassword?.message}
            />
          </div>
          <div className="workspace-field">
            <label htmlFor="account-new-password">
              New password <span aria-hidden="true">*</span>
            </label>
            <input
              id="account-new-password"
              type="password"
              autoComplete="new-password"
              {...form.register("newPassword")}
              aria-invalid={Boolean(form.formState.errors.newPassword)}
              aria-describedby="account-new-password-help"
            />
            <span className="field-help" id="account-new-password-help">
              At least 10 characters, including a letter and a number.
            </span>
            <FieldError message={form.formState.errors.newPassword?.message} />
          </div>
          <div className="workspace-field">
            <label htmlFor="account-confirm-password">
              Confirm new password <span aria-hidden="true">*</span>
            </label>
            <input
              id="account-confirm-password"
              type="password"
              autoComplete="new-password"
              {...form.register("confirmPassword")}
              aria-invalid={Boolean(form.formState.errors.confirmPassword)}
            />
            <FieldError
              message={form.formState.errors.confirmPassword?.message}
            />
          </div>
        </div>
        <div className="kote-settings-actions">
          <button
            className="btn btn-primary"
            type="submit"
            disabled={mutation.isPending}
          >
            <KeyRound size={16} aria-hidden="true" />
            {mutation.isPending ? "Changing…" : "Change password"}
          </button>
        </div>
        <MutationFeedback error={mutation.error} success={success} />
      </form>
    </div>
  );
}

function IntegrationsSection({ role }: { role?: string }) {
  const manageable = canManage(role);
  const query = useQuery({
    queryKey: ["settings-integrations"],
    queryFn: () => request<IntegrationsPayload>("/api/v1/integrations"),
    retry: 1,
  });
  const [success, setSuccess] = useState("");
  const form = useForm<GithubValues>({
    resolver: zodResolver(githubSchema),
    defaultValues: { enabled: false, repoUrl: "" },
    mode: "onBlur",
  });
  useEffect(() => {
    const github = query.data?.integrations?.find(
      item => item.kind === "github"
    );
    form.reset({
      enabled: github?.status === "configured_simulated",
      repoUrl: github?.config?.repoUrl || "",
    });
  }, [query.data, form]);
  const mutation = useMutation({
    mutationFn: (values: GithubValues) =>
      request<{ integration?: Integration }>("/api/v1/integrations/github", {
        method: "PATCH",
        json: {
          kind: "github",
          enabled: values.enabled,
          ...(values.repoUrl ? { repoUrl: values.repoUrl } : {}),
        },
      }),
    onSuccess: () => {
      setSuccess(
        "GitHub simulation saved. Kote will not call GitHub or open a pull request."
      );
      query.refetch();
    },
  });
  if (query.isPending) return <SkeletonBlock lines={5} />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const github = query.data?.integrations?.find(item => item.kind === "github");
  return (
    <div className="kote-settings-stack">
      <div className="kote-settings-integration-head">
        <div className="kote-settings-icon">
          <Waypoints size={20} aria-hidden="true" />
        </div>
        <div>
          <h2 className="section-title">
            GitHub <span className="pill">Simulated</span>
          </h2>
          <p className="muted">
            {github?.status === "configured_simulated"
              ? "Configured for a simulated adapter."
              : "Not configured."}{" "}
            No external calls are made.
          </p>
        </div>
      </div>
      <form
        className="kote-settings-form"
        onSubmit={form.handleSubmit(values => {
          setSuccess("");
          mutation.mutate(values);
        })}
        noValidate
      >
        <label className="kote-settings-toggle">
          <input
            type="checkbox"
            {...form.register("enabled")}
            disabled={!manageable}
          />
          <span>
            <strong>Enable simulated GitHub integration</strong>
            <small>
              Stores only the repository URL and enabled state for demo flows.
            </small>
          </span>
        </label>
        <div className="workspace-field">
          <label htmlFor="github-repo-url">
            Repository URL{" "}
            <span className="kote-settings-optional">(optional)</span>
          </label>
          <input
            id="github-repo-url"
            type="url"
            autoComplete="url"
            placeholder="https://github.com/owner/repository"
            {...form.register("repoUrl")}
            disabled={!manageable}
            aria-invalid={Boolean(form.formState.errors.repoUrl)}
          />
          <FieldError message={form.formState.errors.repoUrl?.message} />
        </div>
        {!manageable && (
          <PermissionNote>
            Only owners and admins can change integrations. You can still see
            the current simulated status.
          </PermissionNote>
        )}
        <div className="kote-settings-actions">
          <button
            className="btn btn-primary"
            type="submit"
            disabled={!manageable || mutation.isPending}
          >
            <Check size={16} aria-hidden="true" />
            {mutation.isPending ? "Saving…" : "Save integration"}
          </button>
        </div>
        <MutationFeedback error={mutation.error} success={success} />
      </form>
    </div>
  );
}

function DataSection({ role }: { role?: string }) {
  const owner = normalizeRole(role) === "owner";
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const settings = useQuery({
    queryKey: ["settings-data"],
    queryFn: () => request<SettingsRecord>("/api/v1/settings"),
    retry: 1,
  });
  const [success, setSuccess] = useState("");
  const [dialogAction, setDialogAction] = useState<LifecycleAction | null>(
    null
  );
  const [password, setPassword] = useState("");
  const [typedConfirm, setTypedConfirm] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [typedConfirmError, setTypedConfirmError] = useState("");
  const retention = useForm<RetentionValues>({
    resolver: zodResolver(retentionSchema),
    defaultValues: { retentionDays: 90 },
    mode: "onBlur",
  });
  useEffect(() => {
    if (settings.data?.retentionDays != null)
      retention.reset({ retentionDays: settings.data.retentionDays });
  }, [settings.data, retention]);
  const save = useMutation({
    mutationFn: (values: RetentionValues) =>
      request<SettingsRecord>("/api/v1/settings", {
        method: "PATCH",
        json: { retentionDays: values.retentionDays },
      }),
    onSuccess: () => {
      setSuccess("Retention setting saved.");
      settings.refetch();
    },
  });
  const exportMutation = useMutation({
    mutationFn: () => request<ExportPayload>("/api/v1/data/export"),
    onSuccess: payload => {
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "kote-workspace-export.json";
      anchor.click();
      URL.revokeObjectURL(url);
      setSuccess("Redacted workspace export downloaded.");
    },
  });
  const lifecycle = useMutation({
    mutationFn: async ({
      action,
      password: currentPassword,
      typedConfirm: confirmation,
    }: LifecycleVariables) => {
      await request<{ success?: boolean }>("/api/v1/auth/step-up", {
        method: "POST",
        json: { password: currentPassword },
      });
      if (action === "delete")
        return request<LifecyclePayload>("/api/v1/workspace", {
          method: "DELETE",
          json: { typedConfirm: confirmation },
        });
      return request<LifecyclePayload>("/api/v1/workspace/reset-demo", {
        method: "POST",
        json: { typedConfirm: confirmation },
      });
    },
    onSuccess: (_result, variables) => {
      setDialogAction(null);
      setPassword("");
      setTypedConfirm("");
      setDialogError("");
      setPasswordError("");
      setTypedConfirmError("");
      if (variables.action === "delete") {
        queryClient.invalidateQueries();
        navigate("/login", { replace: true });
        return;
      }
      queryClient.invalidateQueries();
      setSuccess(
        `Demo data reset for ${settings.data?.workspace?.name || "the current workspace"}. Workspace views are refreshing.`
      );
    },
    onError: error => setDialogError(errorMessage(error)),
  });
  if (settings.isPending) return <SkeletonBlock lines={5} />;
  if (settings.isError)
    return (
      <QueryError error={settings.error} onRetry={() => settings.refetch()} />
    );

  const workspace = settings.data?.workspace;
  const workspaceName = workspace?.name || "Unnamed workspace";
  const workspaceId = Number(workspace?.id);
  const isDemoWorkspace =
    workspace?.plan === "demo" && [1, 2].includes(workspaceId);
  const canDeleteWorkspace = owner && Boolean(workspace?.name);
  const expectedConfirmation =
    dialogAction === "delete" ? workspaceName : `demo${workspaceId}`;
  const openLifecycleDialog = (action: LifecycleAction) => {
    setDialogAction(action);
    setPassword("");
    setTypedConfirm("");
    setDialogError("");
    setPasswordError("");
    setTypedConfirmError("");
    setSuccess("");
  };
  const submitLifecycle = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialogAction || lifecycle.isPending) return;
    const nextPasswordError = password ? "" : "Enter your current password.";
    const nextTypedConfirmError =
      typedConfirm === expectedConfirmation
        ? ""
        : `Type exactly ${expectedConfirmation} to continue.`;
    setPasswordError(nextPasswordError);
    setTypedConfirmError(nextTypedConfirmError);
    if (nextPasswordError || nextTypedConfirmError) return;
    setDialogError("");
    lifecycle.mutate({
      action: dialogAction,
      password,
      typedConfirm,
    });
  };
  const closeLifecycleDialog = () => {
    if (lifecycle.isPending) return;
    setDialogAction(null);
    setDialogError("");
    setPasswordError("");
    setTypedConfirmError("");
  };
  const isDeleteDialog = dialogAction === "delete";
  return (
    <div className="kote-settings-stack">
      <form
        className="kote-settings-form"
        onSubmit={retention.handleSubmit(values => {
          setSuccess("");
          save.mutate(values);
        })}
        noValidate
      >
        <div className="kote-settings-section-heading">
          <div>
            <span className="workspace-eyebrow">Retention</span>
            <h2 className="section-title">Keep workspace records</h2>
          </div>
        </div>
        <div className="workspace-field kote-settings-retention-field">
          <label htmlFor="data-retention-days">
            Retention days <span aria-hidden="true">*</span>
          </label>
          <input
            id="data-retention-days"
            type="number"
            min="1"
            max="3650"
            inputMode="numeric"
            {...retention.register("retentionDays", { valueAsNumber: true })}
            disabled={!isOwnerOrAdmin(role)}
            aria-invalid={Boolean(retention.formState.errors.retentionDays)}
            aria-describedby="data-retention-help"
          />
          <span className="field-help" id="data-retention-help">
            The current setting is{" "}
            {settings.data?.retentionDays ?? "not returned"} days.
          </span>
          <FieldError
            message={retention.formState.errors.retentionDays?.message}
          />
        </div>
        {!isOwnerOrAdmin(role) && (
          <PermissionNote>
            Only owners and admins can change workspace retention or export
            workspace data.
          </PermissionNote>
        )}
        <div className="kote-settings-actions">
          <button
            className="btn btn-primary"
            type="submit"
            disabled={!isOwnerOrAdmin(role) || save.isPending}
          >
            <Check size={16} aria-hidden="true" />
            {save.isPending ? "Saving…" : "Save retention"}
          </button>
          <button
            className="btn btn-outline"
            type="button"
            onClick={() => exportMutation.mutate()}
            disabled={!isOwnerOrAdmin(role) || exportMutation.isPending}
          >
            <Download size={16} aria-hidden="true" />
            {exportMutation.isPending ? "Preparing…" : "Download export"}
          </button>
        </div>
        <MutationFeedback
          error={save.error || exportMutation.error}
          success={success}
        />
      </form>
      <section
        className="kote-settings-danger"
        aria-labelledby="data-danger-heading"
      >
        <span className="workspace-eyebrow">Destructive actions</span>
        <h2 className="section-title" id="data-danger-heading">
          Change workspace data
        </h2>
        <div
          className="kote-settings-current-workspace"
          aria-label="Current workspace"
        >
          <span className="workspace-eyebrow">Current workspace</span>
          <strong>{workspaceName}</strong>
          <span>
            {workspace?.plan || "Plan not returned"} · ID{" "}
            {workspace?.id || "not returned"}
          </span>
        </div>
        {!owner && (
          <PermissionNote>
            Only the workspace owner can reset demo data or delete this
            workspace. These controls stay disabled for your role.
          </PermissionNote>
        )}
        <div className="kote-settings-danger-actions">
          <div className="kote-settings-danger-action">
            <div>
              <strong>Reset demo data</strong>
              <p>
                Replaces this selected built-in demo workspace&apos;s
                operational records with its deterministic fixture. Memberships,
                users, settings, and rules remain.
              </p>
            </div>
            <button
              className="btn btn-outline"
              type="button"
              onClick={() => openLifecycleDialog("reset")}
              disabled={!owner || !isDemoWorkspace || lifecycle.isPending}
              title={
                !owner
                  ? "Only the workspace owner can reset demo data"
                  : !isDemoWorkspace
                    ? "Reset is available only for selected demo workspace 1 or 2"
                    : undefined
              }
            >
              <RotateCcw size={16} aria-hidden="true" />
              Reset demo data
            </button>
          </div>
          <div className="kote-settings-danger-action is-delete">
            <div>
              <strong>Delete workspace</strong>
              <p>
                Permanently removes this workspace, its settings, memberships,
                and workspace-scoped records. Your user account and other
                workspaces are not deleted.
              </p>
            </div>
            <button
              className="btn btn-danger"
              type="button"
              onClick={() => openLifecycleDialog("delete")}
              disabled={!canDeleteWorkspace || lifecycle.isPending}
              title={
                !owner
                  ? "Only the workspace owner can delete this workspace"
                  : !workspace?.name
                    ? "The current workspace name is unavailable"
                    : undefined
              }
            >
              <Trash2 size={16} aria-hidden="true" />
              Delete workspace
            </button>
          </div>
        </div>
      </section>
      <Dialog
        open={dialogAction !== null}
        onOpenChange={open => {
          if (!open) closeLifecycleDialog();
        }}
      >
        <DialogContent className="kote-settings-lifecycle-dialog">
          <DialogHeader>
            <DialogTitle>
              {isDeleteDialog
                ? `Delete ${workspaceName}?`
                : `Reset demo data for ${workspaceName}?`}
            </DialogTitle>
            <DialogDescription>
              This confirmation protects the selected workspace and cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          <div className="kote-settings-dialog-workspace">
            <span className="workspace-eyebrow">Current workspace</span>
            <strong>{workspaceName}</strong>
            <span>
              {workspace?.plan || "Plan not returned"} · ID{" "}
              {workspace?.id || "not returned"}
            </span>
          </div>
          <div className="kote-settings-loss-list">
            <strong>
              {isDeleteDialog
                ? "This will permanently remove:"
                : "This will replace:"}
            </strong>
            <ul>
              {isDeleteDialog ? (
                <>
                  <li>
                    All apps, clients, scans, findings, fixes, monitors, alerts,
                    verifications, integrations, jobs, exports, badges, and
                    share links in this workspace.
                  </li>
                  <li>
                    This workspace&apos;s settings and memberships; you will be
                    signed out after deletion.
                  </li>
                  <li>
                    Your user account, password, sessions for other workspaces,
                    and other workspaces remain.
                  </li>
                </>
              ) : (
                <>
                  <li>
                    Operational records in this selected demo workspace,
                    including apps, clients, scans, findings, fixes, monitors,
                    alerts, verifications, integrations, jobs, exports, badges,
                    and share links.
                  </li>
                  <li>
                    Queued jobs are fenced and canceled; a running job prevents
                    reset rather than being interrupted.
                  </li>
                  <li>
                    Memberships, users, authentication, settings, rules, and the
                    other workspace remain.
                  </li>
                </>
              )}
            </ul>
          </div>
          <form
            className="kote-settings-dialog-form"
            onSubmit={submitLifecycle}
            noValidate
          >
            <div className="workspace-field">
              <label htmlFor="lifecycle-password">
                Confirm with your password <span aria-hidden="true">*</span>
              </label>
              <input
                id="lifecycle-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={event => {
                  setPassword(event.target.value);
                  setPasswordError("");
                  setDialogError("");
                }}
                aria-invalid={Boolean(passwordError)}
                aria-describedby="lifecycle-password-help lifecycle-password-error"
              />
              <span className="field-help" id="lifecycle-password-help">
                This enables the ten-minute password step-up required by the
                server.
              </span>
              <FieldError
                id="lifecycle-password-error"
                message={passwordError}
              />
            </div>
            <div className="workspace-field">
              <label htmlFor="lifecycle-typed-confirm">
                Type <span className="mono">{expectedConfirmation}</span> to
                confirm <span aria-hidden="true">*</span>
              </label>
              <input
                id="lifecycle-typed-confirm"
                type="text"
                autoComplete="off"
                value={typedConfirm}
                onChange={event => {
                  setTypedConfirm(event.target.value);
                  setTypedConfirmError("");
                  setDialogError("");
                }}
                aria-invalid={Boolean(typedConfirmError)}
                aria-describedby="lifecycle-typed-confirm-help lifecycle-typed-confirm-error"
              />
              <span className="field-help" id="lifecycle-typed-confirm-help">
                The value is case-sensitive and must match exactly.
              </span>
              <FieldError
                id="lifecycle-typed-confirm-error"
                message={typedConfirmError}
              />
            </div>
            {(dialogError || lifecycle.isError) && (
              <InlineError
                message={dialogError || errorMessage(lifecycle.error)}
              />
            )}
            <DialogFooter>
              <DialogClose asChild>
                <button className="btn btn-outline" type="button">
                  Cancel
                </button>
              </DialogClose>
              <button
                className="btn btn-danger"
                type="submit"
                disabled={lifecycle.isPending}
              >
                {lifecycle.isPending
                  ? isDeleteDialog
                    ? "Deleting…"
                    : "Resetting…"
                  : isDeleteDialog
                    ? "Delete workspace"
                    : "Reset demo data"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WorkspaceSection({ role }: { role?: string }) {
  const manageable = canManage(role);
  const settings = useQuery({
    queryKey: ["settings-workspace"],
    queryFn: () => request<SettingsRecord>("/api/v1/settings"),
    retry: 1,
  });
  const form = useForm<WorkspaceValues>({
    resolver: zodResolver(workspaceSchema),
    defaultValues: { name: "", notifications: false },
    mode: "onBlur",
  });
  const [success, setSuccess] = useState("");
  useEffect(() => {
    const notifications = settings.data?.notifications;
    form.reset({
      name: settings.data?.workspace?.name || "",
      notifications:
        typeof notifications === "object" &&
        notifications !== null &&
        notifications.email === true,
    });
  }, [settings.data, form]);
  const save = useMutation({
    mutationFn: (values: WorkspaceValues) =>
      request<SettingsRecord>("/api/v1/settings", {
        method: "PATCH",
        json: {
          workspaceName: values.name,
          notifications: { email: values.notifications },
        },
      }),
    onSuccess: () => {
      setSuccess("Workspace settings saved.");
      settings.refetch();
    },
  });
  if (settings.isPending) return <SkeletonBlock lines={5} />;
  if (settings.isError)
    return (
      <QueryError error={settings.error} onRetry={() => settings.refetch()} />
    );
  return (
    <form
      className="kote-settings-form"
      onSubmit={form.handleSubmit(values => {
        setSuccess("");
        save.mutate(values);
      })}
      noValidate
    >
      <div className="kote-settings-section-heading">
        <div>
          <span className="workspace-eyebrow">Identity</span>
          <h2 className="section-title">Workspace details</h2>
        </div>
      </div>
      <div className="workspace-field">
        <label htmlFor="workspace-settings-name">
          Workspace name <span aria-hidden="true">*</span>
        </label>
        <input
          id="workspace-settings-name"
          autoComplete="organization"
          {...form.register("name")}
          disabled={!manageable}
          aria-invalid={Boolean(form.formState.errors.name)}
        />
        <FieldError message={form.formState.errors.name?.message} />
      </div>
      <label className="kote-settings-toggle">
        <input
          type="checkbox"
          {...form.register("notifications")}
          disabled={!manageable}
        />
        <span>
          <strong>Email notifications</strong>
          <small>
            Use the notification preference returned by the settings API.
          </small>
        </span>
      </label>
      {!manageable && (
        <PermissionNote>
          Only owners and admins can change workspace settings. Your current
          values remain visible.
        </PermissionNote>
      )}
      <div className="kote-settings-actions">
        <button
          className="btn btn-primary"
          type="submit"
          disabled={!manageable || save.isPending}
        >
          {save.isPending ? "Saving…" : "Save settings"}
        </button>
      </div>
      <MutationFeedback error={save.error} success={success} />
    </form>
  );
}

function WorkspaceSwitchSection({
  currentWorkspaceId,
}: {
  currentWorkspaceId?: number | string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["settings-workspaces"],
    queryFn: () => request<WorkspacesPayload>("/api/v1/workspaces"),
    retry: 1,
  });
  const [success, setSuccess] = useState("");
  const mutation = useMutation({
    mutationFn: (workspaceId: number | string) =>
      request<{
        workspace?: WorkspaceSwitchRecord["workspace"];
        membership?: WorkspaceMembership;
      }>("/api/v1/auth/workspace-switch", {
        method: "POST",
        json: { workspaceId },
      }),
    onSuccess: result => {
      setSuccess(
        `Switched to ${result.workspace?.name || "the selected workspace"}.`
      );
      queryClient.invalidateQueries();
      navigate("/app");
    },
  });
  if (query.isPending) return <SkeletonBlock lines={5} />;
  if (query.isError)
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const workspaces = query.data?.workspaces || [];
  return (
    <div className="kote-settings-stack">
      <div className="kote-settings-section-heading">
        <div>
          <span className="workspace-eyebrow">Memberships</span>
          <h2 className="section-title">Workspaces for this account</h2>
        </div>
        <Waypoints size={19} aria-hidden="true" />
      </div>
      {workspaces.length === 0 ? (
        <div className="kote-settings-empty">
          <Waypoints size={18} aria-hidden="true" />
          <p>No workspace memberships were returned for this account.</p>
        </div>
      ) : (
        <div className="kote-settings-workspace-list">
          {workspaces.map((record, index) => {
            const workspace = record.workspace;
            const id = workspace?.id;
            const current = String(id) === String(currentWorkspaceId);
            return (
              <article
                className={`kote-settings-workspace${current ? " is-current" : ""}`}
                key={String(id || index)}
              >
                <div>
                  <strong>{workspace?.name || "Unnamed workspace"}</strong>
                  <span>
                    {roleLabel(record.membership?.role)} ·{" "}
                    {workspace?.plan || "Plan not returned"}
                  </span>
                </div>
                <button
                  className={current ? "btn btn-outline" : "btn btn-primary"}
                  type="button"
                  onClick={() => {
                    setSuccess("");
                    if (id != null) mutation.mutate(id);
                  }}
                  disabled={current || mutation.isPending}
                >
                  {current
                    ? "Current workspace"
                    : mutation.isPending
                      ? "Switching…"
                      : "Switch workspace"}
                </button>
              </article>
            );
          })}
        </div>
      )}
      <MutationFeedback error={mutation.error} success={success} />
    </div>
  );
}

export default function SettingsOperations({
  section = "team",
  role: roleProp,
  user: userProp,
}: SettingsOperationsProps) {
  const active = normalizedSection(section);
  const me = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/api/v1/auth/me"),
    staleTime: 60_000,
    retry: 1,
  });
  const role = roleProp || me.data?.user?.role;
  const user = userProp || me.data?.user;
  const team = useQuery({
    queryKey: ["settings-team"],
    queryFn: () => request<TeamPayload>("/api/v1/team"),
    enabled: active === "team" && Boolean(role) && canSeeTeam(role),
    retry: 1,
  });
  const integrations = active === "integrations";
  const meta = sectionMeta[active];
  if (me.isPending && !roleProp && !userProp)
    return <SettingsLoading title={meta.title} />;
  if (me.isError && !roleProp && !userProp)
    return (
      <div className="workspace-page">
        <QueryError error={me.error} onRetry={() => me.refetch()} />
      </div>
    );
  if (active === "team" && !canSeeTeam(role))
    return (
      <SettingsFrame active={active} meta={meta}>
        <PermissionNote>
          Team settings are not available to client viewers. This view does not
          request or list other workspace data for this role.
        </PermissionNote>
      </SettingsFrame>
    );
  if (active === "team" && team.isPending)
    return <SettingsLoading title={meta.title} />;
  if (active === "team" && team.isError)
    return (
      <SettingsFrame active={active} meta={meta}>
        <QueryError error={team.error} onRetry={() => team.refetch()} />
      </SettingsFrame>
    );
  return (
    <SettingsFrame active={active} meta={meta}>
      {active === "team" && (
        <TeamSection
          role={role}
          payload={team.data}
          refetch={() => team.refetch()}
        />
      )}
      {active === "account" && <AccountSection user={user} />}
      {integrations && <IntegrationsSection role={role} />}
      {active === "data" && <DataSection role={role} />}
      {active === "workspace" && <WorkspaceSection role={role} />}
      {active === "workspace-switch" && (
        <WorkspaceSwitchSection currentWorkspaceId={me.data?.workspace?.id} />
      )}
    </SettingsFrame>
  );
}

function SettingsFrame({
  active,
  meta,
  children,
}: {
  active: SettingsSection;
  meta: { title: string; description: string };
  children: React.ReactNode;
}) {
  return (
    <div className="workspace-page kote-settings-page">
      <SectionHeader
        eyebrow="Settings"
        title={meta.title}
        description={meta.description}
      />
      <div className="workspace-settings-layout kote-settings-layout">
        <SettingsNav active={active} />
        <section className="workspace-section-block card workspace-settings-card kote-settings-card">
          {children}
        </section>
      </div>
    </div>
  );
}
