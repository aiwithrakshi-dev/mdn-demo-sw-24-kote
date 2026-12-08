/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  BookOpen,
  Boxes,
  CheckCircle2,
  ChevronDown,
  Command,
  FileCheck2,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Credit, Logo, WhatsAppButton } from "./brand";
import {
  displayName,
  errorMessage,
  isClientViewer,
  normalizeRole,
  request,
  roleLabel,
  type MePayload,
  type Role,
} from "./WorkspaceData";

interface WorkspaceShellProps {
  children: ReactNode;
  title?: string;
  eyebrow?: string;
  role?: Role | string;
  workspaceName?: string;
  onRefresh?: () => void;
}
type NavItem = {
  label: string;
  path: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
};
const primaryNav: NavItem[] = [
  { label: "Apps", path: "/app", icon: LayoutDashboard, exact: true },
  { label: "Findings", path: "/app/findings", icon: ShieldCheck },
  { label: "Fixes", path: "/app/fixes", icon: FileCheck2 },
  { label: "Monitors", path: "/app/monitors", icon: Gauge },
  { label: "Clients", path: "/app/clients", icon: Users },
];
const utilityNav: NavItem[] = [
  { label: "Activity", path: "/app/activity", icon: Activity },
  { label: "Settings", path: "/app/settings", icon: Settings },
];

function isActive(pathname: string, item: NavItem) {
  return item.exact
    ? pathname === item.path || pathname === `${item.path}/`
    : pathname.startsWith(item.path);
}
function SidebarLink({
  item,
  pathname,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      className={`workspace-nav-link${isActive(pathname, item) ? " is-active" : ""}`}
      to={item.path}
      onClick={onNavigate}
    >
      <Icon aria-hidden="true" size={17} strokeWidth={1.8} />
      <span>{item.label}</span>
    </Link>
  );
}
function RoleChip({ role }: { role?: string }) {
  return (
    <span className="workspace-role-chip">
      <span className="workspace-avatar-mark" aria-hidden="true">
        {roleLabel(role).slice(0, 1)}
      </span>
      {roleLabel(role)}
    </span>
  );
}

export default function WorkspaceShell({
  children,
  title,
  role,
  workspaceName,
}: WorkspaceShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const [demoBannerVisible, setDemoBannerVisible] = useState(true);
  const commandInputRef = useRef<HTMLInputElement>(null);
  const commandReturnFocusRef = useRef<HTMLElement | null>(null);
  const userMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const userMenuItemsRef = useRef<Array<HTMLElement | null>>([]);
  const meQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => request<MePayload>("/api/v1/auth/me"),
    staleTime: 60_000,
    retry: 1,
  });
  const logoutMutation = useMutation({
    mutationFn: () =>
      request<unknown>("/api/v1/auth/logout", { method: "POST" }),
    onSuccess: () => navigate("/login"),
  });
  const me = meQuery.data;
  const currentRole = me?.user?.role || role || "owner";
  const normalizedRole = normalizeRole(currentRole);
  const isAdmin = normalizedRole === "platformadmin";
  const isViewer = isClientViewer(currentRole);
  const isMember = normalizedRole === "member";
  const canStartScan = !isAdmin && !isViewer;
  const currentWorkspace = workspaceName || me?.workspace?.name || "Workspace";
  const currentUser = displayName(me?.user);
  const visiblePrimaryNav = useMemo(
    () =>
      isAdmin
        ? []
        : primaryNav.filter(item => {
            if (isViewer)
              return ["/app", "/app/findings", "/app/fixes"].includes(
                item.path
              );
            if (isMember) return item.path !== "/app/clients";
            return true;
          }),
    [isAdmin, isMember, isViewer]
  );
  const visibleUtilityNav = useMemo(
    () =>
      isAdmin
        ? []
        : utilityNav.filter(
            item => !(isViewer || isMember) || item.path === "/app/activity"
          ),
    [isAdmin, isMember, isViewer]
  );
  const activeLabel =
    [...visiblePrimaryNav, ...visibleUtilityNav].find(item =>
      isActive(location.pathname, item)
    )?.label ||
    title ||
    "Workspace";
  const commandItems = useMemo(
    () => [
      ...(!isAdmin
        ? [
            { label: "Apps", path: "/app" },
            { label: "Findings", path: "/app/findings" },
            { label: "Alerts", path: "/app/alerts" },
          ]
        : []),
      ...(canStartScan ? [{ label: "New scan", path: "/app/apps/new" }] : []),
      ...(isAdmin
        ? [
            { label: "Admin console", path: "/admin" },
            { label: "Rules", path: "/admin/rules" },
            { label: "Platforms", path: "/admin/platforms" },
          ]
        : []),
    ],
    [canStartScan, isAdmin]
  );

  const openCommandMenu = () => {
    const active = document.activeElement;
    commandReturnFocusRef.current =
      active instanceof HTMLElement ? active : null;
    setCommandOpen(true);
  };
  const closeCommandMenu = () => {
    setCommandOpen(false);
    window.requestAnimationFrame(() => commandReturnFocusRef.current?.focus());
  };
  const closeUserMenu = () => {
    setUserMenuOpen(false);
    window.requestAnimationFrame(() => userMenuTriggerRef.current?.focus());
  };

  useEffect(() => {
    const open = () => openCommandMenu();
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openCommandMenu();
      }
      if (event.key === "Escape") {
        if (commandOpen) closeCommandMenu();
        else if (userMenuOpen) closeUserMenu();
      }
    };
    window.addEventListener("kote:command-menu", open as EventListener);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("kote:command-menu", open as EventListener);
      window.removeEventListener("keydown", onKey);
    };
  }, [commandOpen, userMenuOpen]);
  useEffect(() => {
    if (commandOpen)
      window.setTimeout(() => commandInputRef.current?.focus(), 0);
  }, [commandOpen]);
  useEffect(() => {
    if (userMenuOpen)
      window.requestAnimationFrame(() =>
        userMenuItemsRef.current.filter(Boolean)[0]?.focus()
      );
    else userMenuItemsRef.current = [];
  }, [userMenuOpen]);

  const handleUserMenuKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>
  ) => {
    const items = userMenuItemsRef.current.filter((item): item is HTMLElement =>
      Boolean(item)
    );
    if (!items.length) return;
    const currentIndex = Math.max(
      0,
      items.indexOf(document.activeElement as HTMLElement)
    );
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    }
    if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    }
    if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeUserMenu();
    }
  };

  const navContent = (
    <>
      <div className="workspace-sidebar-top">
        <div
          className="workspace-brand"
          onClick={() => setMobileMenuOpen(false)}
        >
          <Logo compact />
        </div>
        <button
          className="icon-btn workspace-sidebar-toggle"
          type="button"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-pressed={collapsed}
          onClick={() => setCollapsed(value => !value)}
        >
          {collapsed ? (
            <PanelLeftOpen size={18} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={18} aria-hidden="true" />
          )}
        </button>
      </div>
      <div className="workspace-workspace-switcher">
        <span className="workspace-switcher-label">Workspace</span>
        <Link
          className="workspace-switcher-button"
          to="/app/settings/workspaces"
          aria-label={`Manage workspace ${currentWorkspace}`}
          onClick={() => setMobileMenuOpen(false)}
        >
          <span className="workspace-workspace-dot" aria-hidden="true" />
          <span className="workspace-workspace-name">{currentWorkspace}</span>
          <ChevronDown size={15} aria-hidden="true" />
        </Link>
      </div>
      <nav className="workspace-nav" aria-label="Workspace navigation">
        <span className="workspace-nav-heading">Work</span>
        {visiblePrimaryNav.map(item => (
          <SidebarLink
            key={item.path}
            item={item}
            pathname={location.pathname}
            onNavigate={() => setMobileMenuOpen(false)}
          />
        ))}
        {visibleUtilityNav.length > 0 && (
          <>
            <span className="workspace-nav-heading workspace-nav-heading-spaced">
              Manage
            </span>
            {visibleUtilityNav.map(item => (
              <SidebarLink
                key={item.path}
                item={item}
                pathname={location.pathname}
                onNavigate={() => setMobileMenuOpen(false)}
              />
            ))}
          </>
        )}
        {isAdmin && (
          <>
            <span className="workspace-nav-heading workspace-nav-heading-spaced">
              Platform
            </span>
            <SidebarLink
              item={{
                label: "Admin console",
                path: "/admin",
                icon: Boxes,
                exact: true,
              }}
              pathname={location.pathname}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </>
        )}
      </nav>
      <div className="workspace-sidebar-bottom">
        <Link
          className="workspace-support-link"
          to="/app/about"
          onClick={() => setMobileMenuOpen(false)}
        >
          <BookOpen size={16} aria-hidden="true" />
          <span>About Kote</span>
        </Link>
        <Credit compact={collapsed && !mobileMenuOpen} />
        <WhatsAppButton compact={collapsed && !mobileMenuOpen} />
      </div>
    </>
  );

  return (
    <div
      inert={moreOpen || undefined}
      className={`workspace-shell${collapsed ? " is-collapsed" : ""}`}
    >
      <aside
        className={`workspace-sidebar${mobileMenuOpen ? " is-mobile-open" : ""}`}
        aria-label="Workspace sidebar"
      >
        {navContent}
      </aside>
      {mobileMenuOpen && (
        <button
          className="workspace-mobile-scrim"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <div className="workspace-content">
        <header className="workspace-header">
          <div className="workspace-header-leading">
            <button
              className="icon-btn workspace-mobile-menu"
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={19} aria-hidden="true" />
            </button>
            <div className="workspace-breadcrumbs" aria-label="Breadcrumb">
              <span>{activeLabel}</span>
              {title && activeLabel !== title && (
                <>
                  <span aria-hidden="true">/</span>
                  <strong>{title}</strong>
                </>
              )}
            </div>
          </div>
          <div className="workspace-header-actions">
            <button
              className="workspace-command-button"
              type="button"
              aria-label="Open command menu"
              onClick={openCommandMenu}
            >
              <Command size={15} aria-hidden="true" />
              <span>Search</span>
              <kbd>⌘ K</kbd>
            </button>
            {canStartScan && (
              <Link
                className="btn btn-primary workspace-new-scan"
                to="/app/apps/new"
              >
                <Plus size={16} aria-hidden="true" />
                New scan
              </Link>
            )}
            {!isAdmin && (
              <Link
                className="icon-btn workspace-notification-button"
                to="/app/alerts"
                aria-label="Open alerts and notifications"
                title="Open alerts and notifications"
              >
                <Bell size={18} aria-hidden="true" />
                <span
                  className="workspace-notification-dot"
                  aria-hidden="true"
                />
              </Link>
            )}
            <div className="workspace-user-wrap">
              <button
                ref={userMenuTriggerRef}
                className="workspace-user-button"
                type="button"
                aria-label={`Account menu for ${currentUser}`}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-controls="workspace-user-menu"
                onClick={() =>
                  userMenuOpen ? closeUserMenu() : setUserMenuOpen(true)
                }
              >
                <span className="workspace-avatar" aria-hidden="true">
                  {currentUser.slice(0, 1).toUpperCase()}
                </span>
                <span className="workspace-user-copy">
                  <strong>{currentUser}</strong>
                  <small>{roleLabel(currentRole)}</small>
                </span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
              {userMenuOpen && (
                <div
                  id="workspace-user-menu"
                  className="workspace-user-menu"
                  role="menu"
                  aria-label="Account actions"
                  onKeyDown={handleUserMenuKeyDown}
                >
                  <div className="workspace-user-menu-head">
                    <strong>{me?.user?.email || "Signed-in account"}</strong>
                    <RoleChip role={currentRole} />
                  </div>
                  {!isAdmin && (
                    <Link
                      ref={element => {
                        userMenuItemsRef.current[0] = element;
                      }}
                      to="/app/settings/account"
                      role="menuitem"
                      onClick={closeUserMenu}
                    >
                      <Settings size={15} aria-hidden="true" />
                      Account settings
                    </Link>
                  )}
                  <button
                    ref={element => {
                      userMenuItemsRef.current[isAdmin ? 0 : 1] = element;
                    }}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeUserMenu();
                      logoutMutation.mutate();
                    }}
                    disabled={logoutMutation.isPending}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    {logoutMutation.isPending ? "Logging out…" : "Log out"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {demoBannerVisible && (
          <div className="workspace-demo-banner" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>
              <strong>Demo workspace</strong> — data is fictional and scans are
              read-only.
            </span>
            <button
              className="icon-btn"
              type="button"
              aria-label="Dismiss demo workspace notice"
              onClick={() => setDemoBannerVisible(false)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        <main
          className="workspace-main"
          onClick={() => userMenuOpen && closeUserMenu()}
        >
          {children}
        </main>
        <div className="workspace-mobile-credit">
          <Credit />
          <WhatsAppButton />
        </div>
      </div>
      <nav
        className="workspace-bottom-nav"
        aria-label="Mobile navigation"
        style={{
          gridTemplateColumns: `repeat(${Math.min(4, visiblePrimaryNav.length) + 1},minmax(0,1fr))`,
        }}
      >
        {visiblePrimaryNav.slice(0, 4).map(item => {
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              className={isActive(location.pathname, item) ? "is-active" : ""}
              to={item.path}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          ref={moreRef}
          type="button"
          aria-label="More workspace views"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={18} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="workspace-more-sheet"
          onCloseAutoFocus={event => {
            event.preventDefault();
            moreRef.current?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>More workspace views</SheetTitle>
            <SheetDescription>
              Workspace navigation, credit and contact.
            </SheetDescription>
          </SheetHeader>
          <nav
            className="workspace-more-links"
            aria-label="More workspace navigation"
          >
            {[
              ...visiblePrimaryNav.slice(4),
              ...visibleUtilityNav,
              ...(isAdmin
                ? [{ label: "Admin console", path: "/admin", icon: Boxes }]
                : []),
            ].map(item => (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMoreOpen(false)}
              >
                {item.label}
              </Link>
            ))}
            <Link to="/app/about" onClick={() => setMoreOpen(false)}>
              About Kote
            </Link>
          </nav>
          <Credit />
          <WhatsAppButton />
        </SheetContent>
      </Sheet>
      {commandOpen && (
        <CommandMenu
          items={commandItems}
          inputRef={commandInputRef}
          returnFocusRef={commandReturnFocusRef}
          onClose={closeCommandMenu}
        />
      )}
    </div>
  );
}

function CommandMenu({
  items,
  inputRef,
  returnFocusRef,
  onClose,
}: {
  items: Array<{ label: string; path: string }>;
  inputRef: RefObject<HTMLInputElement | null>;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = items.filter(item =>
    item.label.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="workspace-command-dialog"
        showCloseButton={false}
        onOpenAutoFocus={event => {
          event.preventDefault();
          window.setTimeout(() => inputRef.current?.focus(), 0);
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          window.requestAnimationFrame(() => returnFocusRef.current?.focus());
        }}
      >
        <DialogHeader className="workspace-command-head">
          <div>
            <span className="workspace-eyebrow">Quick navigation</span>
            <DialogTitle>Go to a workspace view</DialogTitle>
            <DialogDescription className="sr-only">
              Search and choose a workspace destination. Escape closes this
              dialog.
            </DialogDescription>
          </div>
          <button
            className="icon-btn"
            type="button"
            aria-label="Close command menu"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </DialogHeader>
        <label className="workspace-command-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search workspace views</span>
          <input
            ref={inputRef}
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search apps, findings, reports…"
          />
        </label>
        <div className="workspace-command-list" aria-label="Workspace views">
          {filtered.length ? (
            filtered.map(item => (
              <Link key={item.path} to={item.path} onClick={onClose}>
                {item.label}
                <span aria-hidden="true">↵</span>
              </Link>
            ))
          ) : (
            <p className="muted">No matching workspace views.</p>
          )}
        </div>
        <div className="workspace-command-foot">
          <kbd>Esc</kbd>
          <span>Close</span>
          <kbd>Ctrl K</kbd>
          <span>Open anytime</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function InlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="workspace-error" role="alert">
      <div>
        <strong>We couldn't load this view.</strong>
        <p>{message}</p>
      </div>
      {onRetry && (
        <button className="btn btn-outline" type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
export function QueryError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  return <InlineError message={errorMessage(error)} onRetry={onRetry} />;
}
export function SkeletonBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div
      className="workspace-skeleton"
      role="status"
      aria-live="polite"
      aria-label="Loading"
      aria-busy="true"
    >
      {Array.from({ length: lines }).map((_, index) => (
        <span key={index} style={{ width: `${72 - index * 11}%` }} />
      ))}
    </div>
  );
}
export function SectionHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="workspace-section-header">
      <div>
        {eyebrow && <span className="workspace-eyebrow">{eyebrow}</span>}
        <h1 className="page-heading">{title}</h1>
        {description && (
          <p className="workspace-page-description">{description}</p>
        )}
      </div>
      {action && <div className="workspace-section-action">{action}</div>}
    </div>
  );
}
export { request };
