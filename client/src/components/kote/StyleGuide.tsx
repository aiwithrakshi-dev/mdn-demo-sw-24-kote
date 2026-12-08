/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * Living style guide: fixture-only UI states, no API writes.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { gsap } from "gsap";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Loader2,
  LockKeyhole,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sun,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { motion } from "@/motion/tokens";
import { Credit, FORT_IMAGE, Severity, WhatsAppButton } from "./brand";
import "./StyleGuide.css";

const TOKEN_GROUPS = [
  { title: "Surfaces", tokens: ["--bg", "--surface", "--surface-2", "--line"] },
  {
    title: "Text and action",
    tokens: ["--ink", "--ink-2", "--primary", "--on-primary", "--ok"],
  },
  {
    title: "Severity",
    tokens: ["--critical", "--high", "--medium", "--low", "--info"],
  },
] as const;

const CONTRAST_PAIRS = [
  ["Primary on background", "--primary", "--bg"],
  ["Ink on background", "--ink", "--bg"],
  ["Ink on surface", "--ink", "--surface"],
  ["Ink 2 on surface", "--ink-2", "--surface"],
  ["On-primary on action", "--on-primary", "--primary"],
  ["Critical on surface", "--critical", "--surface"],
  ["High on surface", "--high", "--surface"],
  ["Medium on surface", "--medium", "--surface"],
  ["Low on surface", "--low", "--surface"],
  ["Info on surface", "--info", "--surface"],
  ["Ok on surface", "--ok", "--surface"],
] as const;

const TYPE_SCALE = [
  ["Display", "--display", "800", "Landing hero only"],
  ["Heading 1", "--h1", "700", "Page titles"],
  ["Heading 2", "--h2", "600", "Section titles"],
  ["Heading 3", "--h3", "600", "Card titles"],
  ["Body", "--body", "400", "Default text"],
  ["Body small", "--body-sm", "400", "Tables and meta"],
  ["Code", "--code", "400", "Evidence and rule IDs"],
  ["Label", "--label", "600", "Labels and pills"],
  ["Figure XL", "--figure-xl", "700", "KPI counts"],
] as const;

const SPACING = [
  "--s4",
  "--s8",
  "--s12",
  "--s16",
  "--s20",
  "--s24",
  "--s32",
  "--s40",
  "--s56",
  "--s80",
] as const;
const RADII = ["--r6", "--r10", "--r16"] as const;
const SEVERITIES = ["Critical", "High", "Medium", "Low", "Info"] as const;
const FINDING_STATUSES = [
  "Open",
  "Fixed",
  "Reopened",
  "Accepted risk",
  "False positive",
] as const;
const VERIFICATION_STATES = [
  "Unverified",
  "Checking",
  "Verified",
  "Expired",
  "Failed",
] as const;

type ContrastResult = { foreground: string; background: string; ratio: string };

function parseColor(value: string): [number, number, number] | null {
  const hex = value.trim().match(/^#([\da-f]{3,8})$/i);
  if (hex) {
    const raw = hex[1];
    const normalized =
      raw.length <= 4
        ? raw
            .split("")
            .map(char => char + char)
            .join("")
        : raw;
    return [
      parseInt(normalized.slice(0, 2), 16),
      parseInt(normalized.slice(2, 4), 16),
      parseInt(normalized.slice(4, 6), 16),
    ];
  }
  const rgb = value.match(/[\d.]+/g);
  return rgb && rgb.length >= 3
    ? [Number(rgb[0]), Number(rgb[1]), Number(rgb[2])]
    : null;
}

function luminance(color: [number, number, number]) {
  return color.reduce((sum, channel, index) => {
    const normalized = channel / 255;
    const linear =
      normalized <= 0.03928
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
}

function computedContrast(
  foregroundToken: string,
  backgroundToken: string
): ContrastResult {
  if (typeof window === "undefined")
    return { foreground: "—", background: "—", ratio: "—" };
  const styles = getComputedStyle(document.documentElement);
  const foreground = styles.getPropertyValue(foregroundToken).trim();
  const background = styles.getPropertyValue(backgroundToken).trim();
  const fg = parseColor(foreground);
  const bg = parseColor(background);
  if (!fg || !bg) return { foreground, background, ratio: "—" };
  const light = Math.max(luminance(fg), luminance(bg));
  const dark = Math.min(luminance(fg), luminance(bg));
  return {
    foreground,
    background,
    ratio: `${((light + 0.05) / (dark + 0.05)).toFixed(2)}:1`,
  };
}

function FixtureTag({
  children = "UI fixture · fictional state",
}: {
  children?: ReactNode;
}) {
  return (
    <span className="styleguide-fixture">
      <CircleDot size={12} aria-hidden="true" />
      {children}
    </span>
  );
}

function Section({
  eyebrow,
  title,
  description,
  children,
  className = "",
}: {
  eyebrow: string;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`styleguide-section ${className}`}
      aria-labelledby={`styleguide-${title.replaceAll(" ", "-").toLowerCase()}`}
    >
      <div className="styleguide-section-heading">
        <div>
          <span className="styleguide-eyebrow">{eyebrow}</span>
          <h2 id={`styleguide-${title.replaceAll(" ", "-").toLowerCase()}`}>
            {title}
          </h2>
          {description && <p>{description}</p>}
        </div>
        <FixtureTag />
      </div>
      {children}
    </section>
  );
}

function ThemeControl() {
  const [dark, setDark] = useState(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark")
  );
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("kt-theme", next ? "dark" : "light");
  };
  return (
    <button
      className="styleguide-theme-control"
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={`Switch to ${dark ? "light" : "dark"} theme`}
    >
      <span aria-hidden="true">
        {dark ? <Moon size={16} /> : <Sun size={16} />}
      </span>
      <span>{dark ? "Dark" : "Light"}</span>
      <span className="styleguide-theme-switch" aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

function TokenBoard() {
  const [contrastSeed, setContrastSeed] = useState(0);
  const contrasts = useMemo(
    () =>
      CONTRAST_PAIRS.map(([label, foreground, background]) => {
        const result = computedContrast(foreground, background);
        return { label, foreground, background, ratio: result.ratio };
      }),
    [contrastSeed]
  );
  useEffect(() => {
    const update = () => setContrastSeed(value => value + 1);
    window.addEventListener("storage", update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      window.removeEventListener("storage", update);
      observer.disconnect();
    };
  }, []);
  return (
    <div className="styleguide-token-layout">
      <div className="styleguide-token-groups">
        {TOKEN_GROUPS.map(group => (
          <div className="styleguide-token-group" key={group.title}>
            <h3>{group.title}</h3>
            {group.tokens.map(token => (
              <div className="styleguide-token-row" key={token}>
                <span
                  className="styleguide-swatch"
                  style={{ background: `var(${token})` }}
                  aria-hidden="true"
                />
                <code>{token}</code>
                <span className="styleguide-token-value">
                  {typeof window === "undefined"
                    ? "—"
                    : getComputedStyle(document.documentElement)
                        .getPropertyValue(token)
                        .trim()}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="styleguide-contrast-wrap">
        <div className="styleguide-subheading">
          <h3>Computed contrast pairs</h3>
          <button
            type="button"
            className="styleguide-icon-button"
            onClick={() => setContrastSeed(value => value + 1)}
            aria-label="Refresh computed contrast ratios"
            title="Refresh computed contrast ratios"
          >
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </div>
        <Table>
          <TableCaption>
            Ratios read from the active theme's computed CSS variables. AA
            normal text target is 4.5:1.
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Pair</TableHead>
              <TableHead>Foreground</TableHead>
              <TableHead>Background</TableHead>
              <TableHead>Ratio</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contrasts.map(pair => (
              <TableRow key={pair.label}>
                <TableCell>{pair.label}</TableCell>
                <TableCell>
                  <span className="styleguide-pair-value">
                    <span
                      className="styleguide-swatch"
                      style={{ background: `var(${pair.foreground})` }}
                      aria-hidden="true"
                    />
                    <code>{pair.foreground}</code>
                  </span>
                </TableCell>
                <TableCell>
                  <code>{pair.background}</code>
                </TableCell>
                <TableCell>
                  <strong
                    className={
                      pair.ratio !== "—" && Number.parseFloat(pair.ratio) >= 4.5
                        ? "styleguide-pass"
                        : "styleguide-review"
                    }
                  >
                    {pair.ratio}
                  </strong>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ScaleBoard() {
  return (
    <div className="styleguide-scale-grid">
      <div>
        <h3>Type scale</h3>
        <div className="styleguide-type-list">
          {TYPE_SCALE.map(([label, token, weight, use]) => (
            <div className="styleguide-type-row" key={label}>
              <span
                className="styleguide-type-sample"
                style={{
                  fontSize: `var(${token})`,
                  fontWeight: Number(weight),
                }}
              >
                {label}
              </span>
              <code>{token}</code>
              <span>
                {weight} · {use}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h3>Spacing and shape</h3>
        <div className="styleguide-spacing-list">
          {SPACING.map(token => (
            <div className="styleguide-spacing-row" key={token}>
              <code>{token}</code>
              <span
                className="styleguide-spacing-bar"
                style={{ width: `var(${token})` }}
                aria-hidden="true"
              />
              <span>
                {typeof window === "undefined"
                  ? "—"
                  : getComputedStyle(document.documentElement)
                      .getPropertyValue(token)
                      .trim()}
              </span>
            </div>
          ))}
        </div>
        <div className="styleguide-radius-list">
          {RADII.map(token => (
            <span
              key={token}
              className="styleguide-radius-sample"
              style={{ borderRadius: `var(${token})` }}
            >
              <code>{token}</code>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function MotionReplay() {
  const root = useRef<HTMLDivElement>(null);
  const replay = () => {
    const element = root.current;
    if (!element) return;
    const items = element.querySelectorAll("[data-motion-item]");
    const line = element.querySelector("[data-motion-line]");
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set(items, { clearProps: "all" });
      gsap.set(line, { strokeDashoffset: 0 });
    });
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        items,
        { opacity: 0.35, y: motion.offset },
        {
          opacity: 1,
          y: 0,
          duration: motion.duration.md,
          stagger: motion.stagger,
          ease: motion.ease.enter,
        }
      );
      gsap.fromTo(
        line,
        { strokeDashoffset: 120 },
        {
          strokeDashoffset: 0,
          duration: motion.duration.lg,
          ease: motion.ease.enter,
        }
      );
    });
    window.setTimeout(() => mm.revert(), motion.duration.lg * 1000 + 50);
  };
  useEffect(() => {
    replay();
  }, []);
  return (
    <div className="styleguide-motion-demo" ref={root}>
      <div className="styleguide-motion-controls">
        <div>
          <span className="styleguide-eyebrow">Motion tokens</span>
          <h3>The sweep, reduced-motion safe</h3>
          <p>
            Only opacity, transform and SVG stroke are animated. Final labels
            remain in the DOM.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={replay}>
          <Play size={15} aria-hidden="true" />
          Replay
        </Button>
      </div>
      <div className="styleguide-phase-list" aria-label="Scan phase fixture">
        <div data-motion-item>
          <span
            className="styleguide-phase-dot styleguide-phase-done"
            aria-hidden="true"
          >
            <Check size={12} />
          </span>
          <span>Crawl and inventory</span>
          <span className="styleguide-phase-meta">Done</span>
        </div>
        <div data-motion-item>
          <span
            className="styleguide-phase-dot styleguide-phase-active"
            aria-hidden="true"
          >
            <Loader2 size={12} />
          </span>
          <span>Inspect bundles</span>
          <span className="styleguide-phase-meta">12 findings</span>
        </div>
        <div data-motion-item>
          <span className="styleguide-phase-dot" aria-hidden="true" />
          <span>Check access rules</span>
          <span className="styleguide-phase-meta">Queued</span>
        </div>
        <svg
          className="styleguide-motion-line"
          viewBox="0 0 400 8"
          role="img"
          aria-label="Teal scan sweep line"
        >
          <path data-motion-line d="M2 4H398" pathLength="120" />
        </svg>
      </div>
    </div>
  );
}

function ButtonStates() {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("No action yet");
  const run = () => {
    setLoading(true);
    setMessage("Checking fixture ownership…");
    window.setTimeout(() => {
      setLoading(false);
      setMessage("Fixture ownership verified");
    }, 700);
  };
  return (
    <div className="styleguide-state-grid">
      <div className="styleguide-state-card">
        <h3>Button states</h3>
        <div className="styleguide-control-row">
          <Button
            type="button"
            onClick={() => setMessage("Primary action selected")}
          >
            Primary
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setMessage("Secondary action selected")}
          >
            Secondary
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setMessage("Quiet action selected")}
          >
            Ghost
          </Button>
        </div>
        <div className="styleguide-control-row">
          <Button type="button" onClick={run} disabled={loading}>
            {loading ? (
              <>
                <Loader2
                  size={15}
                  className="styleguide-spin"
                  aria-hidden="true"
                />
                Checking…
              </>
            ) : (
              <>
                <ShieldCheck size={15} aria-hidden="true" />
                Run fixture check
              </>
            )}
          </Button>
          <Button type="button" disabled>
            Disabled
          </Button>
        </div>
        <p className="styleguide-live-message" role="status" aria-live="polite">
          {message}
        </p>
      </div>
      <div className="styleguide-state-card">
        <h3>Focus and touch target</h3>
        <p>
          Tab to each control to inspect the 2 px primary ring with offset.
          Mobile controls expand to the 44-unit touch minimum.
        </p>
        <button
          className="styleguide-focus-demo"
          type="button"
          onClick={() => setMessage("Focus demo selected")}
        >
          Keyboard focus demo <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function FieldStates() {
  const [value, setValue] = useState("");
  const [valid, setValid] = useState(false);
  return (
    <div className="styleguide-field-grid">
      <div className="styleguide-field-demo">
        <Label htmlFor="styleguide-url">App origin</Label>
        <Input
          id="styleguide-url"
          value={value}
          onChange={event => setValue(event.target.value)}
          placeholder="https://fixture.example"
          aria-describedby="styleguide-url-hint"
        />
        <span id="styleguide-url-hint" className="styleguide-field-hint">
          Persistent label, supplemental placeholder, and helper text.
        </span>
      </div>
      <div className="styleguide-field-demo is-error">
        <Label htmlFor="styleguide-error">Ownership token</Label>
        <Input
          id="styleguide-error"
          defaultValue="wrong-token"
          aria-invalid="true"
          aria-describedby="styleguide-error-message"
        />
        <span
          id="styleguide-error-message"
          className="styleguide-field-message"
        >
          <AlertCircle size={14} aria-hidden="true" />
          Token does not match this fixture origin.
        </span>
      </div>
      <div className="styleguide-field-demo is-valid">
        <Label htmlFor="styleguide-valid">Verified origin</Label>
        <Input
          id="styleguide-valid"
          defaultValue="https://chai-corner.fixture"
          aria-invalid="false"
          aria-describedby="styleguide-valid-message"
        />
        <span
          id="styleguide-valid-message"
          className="styleguide-field-message"
        >
          <CheckCircle2 size={14} aria-hidden="true" />
          Verified 04 Dec 2026 · read-only check.
        </span>
      </div>
      <div className="styleguide-field-demo">
        <Label htmlFor="styleguide-disabled">Disabled while checking</Label>
        <Input
          id="styleguide-disabled"
          defaultValue="Scanning fixture…"
          disabled
        />
        <span className="styleguide-field-hint">
          Reason is visible next to the disabled state.
        </span>
      </div>
      <button
        type="button"
        className="styleguide-compact-action"
        onClick={() => setValid(value => !value)}
        aria-pressed={valid}
      >
        {valid ? "Valid state selected" : "Toggle valid fixture"}
      </button>
    </div>
  );
}

function StatusBoard() {
  const [selectedStatus, setSelectedStatus] = useState("Open");
  const [verification, setVerification] = useState("Verified");
  return (
    <div className="styleguide-status-board">
      <div>
        <h3>Severity</h3>
        <div className="styleguide-pill-grid">
          {SEVERITIES.map(level => (
            <Severity key={level} level={level} />
          ))}
        </div>
        <div
          className="styleguide-severity-bar"
          role="img"
          aria-label="Severity bar fixture"
        >
          <span
            className="styleguide-severity-segment critical"
            style={{ flex: 3 }}
          />
          <span
            className="styleguide-severity-segment high"
            style={{ flex: 5 }}
          />
          <span
            className="styleguide-severity-segment medium"
            style={{ flex: 8 }}
          />
          <span
            className="styleguide-severity-segment low"
            style={{ flex: 11 }}
          />
          <span
            className="styleguide-severity-segment info"
            style={{ flex: 14 }}
          />
        </div>
        <p className="styleguide-bar-label">
          3 critical · 5 high · 8 medium · 11 low · 14 info
        </p>
      </div>
      <div>
        <h3>Finding status</h3>
        <div className="styleguide-selectable-list">
          {FINDING_STATUSES.map(status => (
            <button
              key={status}
              type="button"
              className={selectedStatus === status ? "is-selected" : ""}
              onClick={() => setSelectedStatus(status)}
              aria-pressed={selectedStatus === status}
            >
              <StatusMark status={status} />
              {status}
            </button>
          ))}
        </div>
        <p className="styleguide-live-message" role="status">
          Selected fixture status: <strong>{selectedStatus}</strong>
        </p>
      </div>
      <div>
        <h3>Verification state</h3>
        <div className="styleguide-selectable-list">
          {VERIFICATION_STATES.map(status => (
            <button
              key={status}
              type="button"
              className={verification === status ? "is-selected" : ""}
              onClick={() => setVerification(status)}
              aria-pressed={verification === status}
            >
              <VerificationMark state={status} />
              {status}
            </button>
          ))}
        </div>
        <p className="styleguide-live-message" role="status">
          Selected fixture state: <strong>{verification}</strong>
        </p>
      </div>
    </div>
  );
}

function StatusMark({ status }: { status: string }) {
  if (status === "Fixed") return <CheckCircle2 size={15} aria-hidden="true" />;
  if (status === "Reopened") return <RefreshCw size={15} aria-hidden="true" />;
  if (status === "Accepted risk")
    return <LockKeyhole size={15} aria-hidden="true" />;
  if (status === "False positive") return <X size={15} aria-hidden="true" />;
  return <AlertCircle size={15} aria-hidden="true" />;
}
function VerificationMark({ state }: { state: string }) {
  if (state === "Verified")
    return <CheckCircle2 size={15} aria-hidden="true" />;
  if (state === "Checking") return <Loader2 size={15} aria-hidden="true" />;
  if (state === "Failed") return <TriangleAlert size={15} aria-hidden="true" />;
  return state === "Expired" ? (
    <RefreshCw size={15} aria-hidden="true" />
  ) : (
    <CircleDot size={15} aria-hidden="true" />
  );
}

function TabAndDialog() {
  const [open, setOpen] = useState(false);
  return (
    <div className="styleguide-interaction-grid">
      <div className="styleguide-state-card">
        <h3>Tabs</h3>
        <Tabs defaultValue="summary">
          <TabsList aria-label="Fixture report views">
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="evidence">Evidence</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          <TabsContent value="summary">
            <p className="styleguide-tab-copy">
              <strong>Summary</strong> explains the finding in plain words
              first.
            </p>
          </TabsContent>
          <TabsContent value="evidence">
            <p className="styleguide-tab-copy">
              <strong>Evidence</strong> shows redacted source and the exact
              location.
            </p>
          </TabsContent>
          <TabsContent value="history">
            <p className="styleguide-tab-copy">
              <strong>History</strong> records status changes without hiding the
              past.
            </p>
          </TabsContent>
        </Tabs>
      </div>
      <div className="styleguide-state-card">
        <h3>Dialog</h3>
        <p>
          Radix focus management, Escape handling and an explicit close action.
        </p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button type="button" onClick={() => setOpen(true)}>
              <FileText size={15} aria-hidden="true" />
              Open fixture dialog
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Review read-only check</DialogTitle>
              <DialogDescription>
                This is a local UI fixture. No scan starts and no workspace data
                changes.
              </DialogDescription>
            </DialogHeader>
            <div className="styleguide-dialog-detail">
              <span className="styleguide-status-icon is-ok">
                <CheckCircle2 size={17} aria-hidden="true" />
              </span>
              <div>
                <strong>Ownership evidence is present</strong>
                <p>DNS TXT token is visible to the fixture verifier.</p>
              </div>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Close
                </Button>
              </DialogClose>
              <Button type="button" onClick={() => setOpen(false)}>
                <Check size={15} aria-hidden="true" />
                Acknowledge
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}

function StateCards() {
  const [emptyResolved, setEmptyResolved] = useState(false);
  const [loadingResolved, setLoadingResolved] = useState(false);
  const [errorResolved, setErrorResolved] = useState(false);
  return (
    <div className="styleguide-state-cards">
      <div className="styleguide-state-card styleguide-empty-state">
        <h3>Empty</h3>
        {emptyResolved ? (
          <>
            <CheckCircle2 size={22} aria-hidden="true" />
            <strong>No open fixture findings</strong>
            <p>
              The empty state explains what changed and keeps the next action
              visible.
            </p>
          </>
        ) : (
          <>
            <FileText size={22} aria-hidden="true" />
            <strong>No findings in this filter</strong>
            <p>Clear the filter or inspect another fixture report.</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEmptyResolved(true)}
            >
              Clear fixture filter
            </Button>
          </>
        )}
      </div>
      <div className="styleguide-state-card">
        <h3>Loading</h3>
        {loadingResolved ? (
          <>
            <CheckCircle2 size={22} aria-hidden="true" />
            <strong>Fixture loaded</strong>
            <p>
              The final value is now in the DOM and announced by the status
              line.
            </p>
          </>
        ) : (
          <>
            <Skeleton className="styleguide-loading-skeleton" />
            <Skeleton className="styleguide-loading-skeleton short" />
            <p className="styleguide-live-message" role="status">
              Loading fixture report…
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLoadingResolved(true)}
            >
              Show loaded state
            </Button>
          </>
        )}
      </div>
      <div
        className="styleguide-state-card styleguide-error-state"
        role="alert"
      >
        <h3>Error and recovery</h3>
        {errorResolved ? (
          <>
            <CheckCircle2 size={22} aria-hidden="true" />
            <strong>Recovered</strong>
            <p>The retry action has a visible, local result.</p>
          </>
        ) : (
          <>
            <AlertCircle size={22} aria-hidden="true" />
            <strong>Could not load this fixture</strong>
            <p>
              Nothing was written. Try again to return to the report fixture.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setErrorResolved(true)}
            >
              Try again
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function ProductCards() {
  const [monitoring, setMonitoring] = useState(true);
  const [copied, setCopied] = useState(false);
  const [prCreated, setPrCreated] = useState(false);
  const chartRef = useRef<SVGPathElement>(null);
  const replayChart = () => {
    if (!chartRef.current) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: reduce)", () =>
      gsap.set(chartRef.current, { strokeDashoffset: 0 })
    );
    mm.add("(prefers-reduced-motion: no-preference)", () =>
      gsap.fromTo(
        chartRef.current,
        { strokeDashoffset: 120 },
        {
          strokeDashoffset: 0,
          duration: motion.duration.lg,
          ease: motion.ease.enter,
        }
      )
    );
    window.setTimeout(() => mm.revert(), motion.duration.lg * 1000 + 50);
  };
  return (
    <div className="styleguide-product-grid">
      <Card>
        <CardHeader>
          <CardTitle>KPI cards</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <div className="styleguide-kpi-row">
            <div>
              <span>Open findings</span>
              <strong>16</strong>
              <small>3 critical · 5 high</small>
            </div>
            <div>
              <span>Last checked</span>
              <strong>04 Dec</strong>
              <small>14:02 IST · fixture</small>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Chart card</CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={replayChart}
          >
            <Play size={13} aria-hidden="true" />
            Replay
          </Button>
        </CardHeader>
        <CardContent>
          <div className="styleguide-chart-legend">
            <span>
              <i className="styleguide-chart-dot" aria-hidden="true" />
              Open findings
            </span>
            <span>90-day fixture trend</span>
          </div>
          <svg
            viewBox="0 0 420 120"
            className="styleguide-chart"
            role="img"
            aria-label="Fixture line chart showing open findings trending down"
          >
            <path
              className="styleguide-chart-gridline"
              d="M0 24H420M0 60H420M0 96H420"
            />
            <path
              ref={chartRef}
              className="styleguide-chart-line"
              d="M6 26C50 34 65 28 96 46S140 45 170 61S225 58 252 72S306 68 330 83S378 80 414 101"
              pathLength="120"
            />
          </svg>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Monitor card</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <div className="styleguide-monitor">
            <div>
              <span className="styleguide-status-icon is-ok">
                <CheckCircle2 size={16} aria-hidden="true" />
              </span>
              <div>
                <strong>Weekly ownership check</strong>
                <p>
                  {monitoring
                    ? "Next check · 11 Dec 2026"
                    : "Paused by workspace owner"}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="styleguide-switch"
              aria-pressed={monitoring}
              onClick={() => setMonitoring(value => !value)}
            >
              <span className="sr-only">
                {monitoring ? "Pause" : "Resume"} fixture monitor
              </span>
              <span aria-hidden="true" />
            </button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Finding row</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <div className="styleguide-finding-row">
            <Severity level="Critical" />
            <div>
              <strong>Public service key can read order records</strong>
              <p>
                <code>KT-SB-001</code> · <code>/assets/app.js:184</code>
              </p>
            </div>
            <button
              type="button"
              className="styleguide-row-action"
              onClick={() => setCopied(value => !value)}
              aria-label="Copy fixture finding rule ID"
            >
              {copied ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
            </button>
          </div>
          <p className="styleguide-row-note">
            {copied
              ? "Rule ID copied for this fixture."
              : "Plain explanation first; technical location second."}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function EvidenceCards() {
  const [consents, setConsents] = useState({
    supabase: false,
    accounts: false,
  });
  const [shareCopied, setShareCopied] = useState(false);
  const [prCreated, setPrCreated] = useState(false);
  const allConsented = consents.supabase && consents.accounts;
  return (
    <div className="styleguide-evidence-grid">
      <Card>
        <CardHeader>
          <CardTitle>Read-only code</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <div
            className="styleguide-code-block"
            role="region"
            aria-label="Read-only code fixture"
          >
            <div className="styleguide-code-head">
              <span>
                <Code2 size={14} aria-hidden="true" />
                evidence.ts
              </span>
              <span>line 184</span>
            </div>
            <pre
              tabIndex={0}
              role="region"
              aria-label="Scrollable redacted code fixture"
            >
              <code>
                <span className="styleguide-code-line">
                  <b>184</b> const key = <mark>"sk_l…9fQa"</mark>;
                </span>
                <span className="styleguide-code-line">
                  <b>185</b> fetch("/api/orders", {"{"} method: "GET" {"}"});
                </span>
              </code>
            </pre>
          </div>
          <p className="styleguide-code-note">
            <LockKeyhole size={14} aria-hidden="true" />
            Secret evidence is redacted to first and last four characters.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Request log</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <div className="styleguide-request-log">
            <div>
              <span className="styleguide-method">GET</span>
              <code>/assets/app.js</code>
              <span className="styleguide-http-ok">200</span>
            </div>
            <div>
              <span className="styleguide-method">HEAD</span>
              <code>/.well-known/kote-verify.txt</code>
              <span className="styleguide-http-ok">200</span>
            </div>
            <div>
              <span className="styleguide-method">GET</span>
              <code>/api/orders</code>
              <span className="styleguide-http-warn">403</span>
            </div>
          </div>
          <p className="styleguide-row-note">
            Fixture requests use safe read-only methods.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Consent checklist</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <fieldset className="styleguide-consent">
            <legend>Optional checks need explicit consent</legend>
            <label>
              <input
                type="checkbox"
                checked={consents.supabase}
                onChange={event =>
                  setConsents(current => ({
                    ...current,
                    supabase: event.target.checked,
                  }))
                }
              />
              <span>
                <strong>Supabase policy check</strong>
                <small>Read counts and policy text only.</small>
              </span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={consents.accounts}
                onChange={event =>
                  setConsents(current => ({
                    ...current,
                    accounts: event.target.checked,
                  }))
                }
              />
              <span>
                <strong>Two-account check</strong>
                <small>Use only owner-supplied test accounts.</small>
              </span>
            </label>
            <Button
              type="button"
              disabled={!allConsented}
              onClick={() => setShareCopied(true)}
            >
              {allConsented
                ? "Consent recorded for fixture"
                : "Select both to continue"}
            </Button>
            {shareCopied && (
              <p className="styleguide-live-message" role="status">
                No request sent. This is a visible fixture response.
              </p>
            )}
          </fieldset>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Badge and share card</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <div className="styleguide-badge-preview">
            <span className="styleguide-badge-mark">
              <ShieldCheck size={15} aria-hidden="true" />
            </span>
            <span>
              <strong>Checked · issues found</strong>
              <small>Last checked 04 Dec 2026</small>
            </span>
          </div>
          <div className="styleguide-share-row">
            <div>
              <strong>Client report link</strong>
              <p>
                <code>/r/fixture-report</code>
              </p>
            </div>
            <button
              type="button"
              className="styleguide-row-action"
              onClick={() => setShareCopied(value => !value)}
              aria-label="Copy fixture share link"
            >
              {shareCopied ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
            </button>
          </div>
          <p className="styleguide-row-note" role="status">
            {shareCopied
              ? "Share link copied in this fixture."
              : "Read-only scope · expires in 7 days."}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Simulated pull request</CardTitle>
          <FixtureTag />
        </CardHeader>
        <CardContent>
          <div className="styleguide-pr-card">
            <div>
              <span className="styleguide-simulated-label">
                <GitBranchIcon />
                Simulated
              </span>
              <strong>Fix public key access rule</strong>
              <p>
                No GitHub write is performed. Download the patch or review the
                prompt.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPrCreated(value => !value)}
            >
              {prCreated ? (
                <>
                  <Check size={15} aria-hidden="true" />
                  Prepared
                </>
              ) : (
                <>
                  <FileCode2 size={15} aria-hidden="true" />
                  Prepare patch
                </>
              )}
            </Button>
          </div>
          <p className="styleguide-row-note" role="status">
            {prCreated
              ? "Patch fixture prepared for review."
              : "Adapter state is visible before any action."}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function GitBranchIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        d="M4 3v7m0 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm8-7v3a2 2 0 0 1-2 2H6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FilmAndFallbacks() {
  return (
    <div className="styleguide-media-grid">
      <div className="styleguide-fort-fallback">
        <div className="styleguide-media-heading">
          <div>
            <h3>Working-screen 3D boundary</h3>
            <p>
              Working screens do not render a canvas. The original poster is the
              honest fallback.
            </p>
          </div>
          <FixtureTag>Poster fallback</FixtureTag>
        </div>
        <img
          src={FORT_IMAGE}
          alt="Original Kote limestone fort poster used when the 3D scene is unavailable"
        />
        <div className="styleguide-media-footer">
          <span>Canvas allowed on landing, auth and onboarding only.</span>
          <a href="/">
            View the landing fort scene{" "}
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="styleguide-film-grid">
        <div className="styleguide-media-heading">
          <div>
            <h3>Product film layout frames</h3>
            <p>
              Static browser layouts for visual review; not a claim that the
              final film is complete.
            </p>
          </div>
          <FixtureTag>Static preview</FixtureTag>
        </div>
        <div className="styleguide-film-frames">
          <FilmFrame theme="light" />
          <FilmFrame theme="dark" />
        </div>
        <a className="styleguide-inline-link" href="/guides">
          Read the film chapter guide{" "}
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
function FilmFrame({ theme }: { theme: "light" | "dark" }) {
  return (
    <div className={`styleguide-film-frame ${theme}`}>
      <div className="styleguide-browser-bar">
        <span />
        <span />
        <span />
        <code>{theme === "light" ? "kote.app/report" : "kote.app/fix"}</code>
      </div>
      <div className="styleguide-film-screen">
        <div className="styleguide-film-screen-top">
          <span className="styleguide-film-logo">
            <ShieldCheck size={13} aria-hidden="true" />
            Kote
          </span>
          <span>04 Dec 2026</span>
        </div>
        <div className="styleguide-film-main">
          <div className="styleguide-film-block wide" />
          <div className="styleguide-film-block" />
          <div className="styleguide-film-block short" />
        </div>
        <span className="styleguide-film-caption">
          {theme === "light" ? "Light report layout" : "Dark fix layout"}
        </span>
      </div>
    </div>
  );
}

function CreditSection() {
  return (
    <div className="styleguide-credit-panel">
      <div>
        <span className="styleguide-eyebrow">Attribution and contact</span>
        <h3>Credit is a product surface, not hidden metadata.</h3>
        <p>
          Use the shared brand exports so the credit, watermark and WhatsApp
          contact stay consistent.
        </p>
      </div>
      <div className="styleguide-credit-example">
        <Credit />
        <WhatsAppButton />
      </div>
    </div>
  );
}

export default function StyleGuide() {
  return (
    <main className="styleguide-page">
      <header className="styleguide-hero">
        <div>
          <span className="styleguide-kicker">
            <ShieldCheck size={15} aria-hidden="true" />
            Living style guide · /app/design-system
          </span>
          <h1>Limestone fort, made inspectable.</h1>
          <p>
            One place to review Kote's tokens, accessible states, honest
            security language, and the quiet motion that connects them.
          </p>
          <div className="styleguide-hero-meta">
            <FixtureTag>Every preview is a UI fixture</FixtureTag>
            <span className="styleguide-readonly">
              <LockKeyhole size={13} aria-hidden="true" />
              No API writes
            </span>
          </div>
        </div>
        <div className="styleguide-hero-actions">
          <ThemeControl />
          <a className="styleguide-text-link" href="/app">
            Back to workspace <ChevronRight size={15} aria-hidden="true" />
          </a>
        </div>
      </header>
      <div className="styleguide-rampart" aria-hidden="true" />
      <Section
        eyebrow="Foundation"
        title="Tokens and computed contrast"
        description="The active theme is read from the same CSS variables used by the workspace. Values below update when the theme changes."
      >
        <TokenBoard />
      </Section>
      <Section
        eyebrow="Rhythm"
        title="Type, space and shape scales"
        description="The system stays legible at dense report sizes without introducing a second visual language."
      >
        <ScaleBoard />
      </Section>
      <Section
        eyebrow="States"
        title="Controls and form feedback"
        description="Every action has an observable local response; validation uses more than colour alone."
      >
        <ButtonStates />
        <FieldStates />
        <StateCards />
      </Section>
      <Section
        eyebrow="Navigation and status"
        title="Tabs, dialogs and status language"
        description="Words and shapes carry the state, with colour as a supporting signal."
      >
        <TabAndDialog />
        <StatusBoard />
      </Section>
      <Section
        eyebrow="Report surfaces"
        title="Cards that explain risk"
        description="These are representative reusable states, not live business data or hard-coded API fixtures."
      >
        <ProductCards />
      </Section>
      <Section
        eyebrow="Evidence and agency"
        title="Operational components"
        description="Read-only evidence, consent boundaries, monitoring and sharing are all visible in their useful states."
      >
        <EvidenceCards />
      </Section>
      <Section
        eyebrow="Media boundaries"
        title="Static fallbacks and film review"
        description="The style guide documents where rich media is allowed and what working screens show when it is not."
      >
        <FilmAndFallbacks />
      </Section>
      <Section
        eyebrow="Motion"
        title="Replay the reassurance"
        description="GSAP uses the shared motion tokens; reduced motion renders the final state immediately."
      >
        <MotionReplay />
      </Section>
      <CreditSection />
    </main>
  );
}
