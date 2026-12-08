/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, FileText } from "lucide-react";
import { APP_NAME, CREDIT } from "@shared/credits";
import { api, Severity, WhatsAppButton, Logo } from "@/components/kote/brand";
import { PublicNav, PublicFooter, FilmSection } from "./Landing";

function PublicReport({ data, badge }: { data: any; badge: boolean }) {
  const app = data.app || data.report?.app || {};
  const scan = data.scan || data.report?.scan;
  const findings = data.findings || data.report?.findings || [];
  const date = scan?.finishedAt || data.badge?.lastScanAt || data.lastScanAt;
  return (
    <>
      <Logo />
      <h1>{app.name || data.badge?.appName || "App check"}</h1>
      <div className="public-report-summary card">
        <Severity level={app.riskLevel || data.badge?.riskLevel || "Info"} />
        <h2>
          {badge
            ? data.badge?.state || "Checked status"
            : "A read-only scan report"}
        </h2>
        <p>
          {date
            ? `Scanned ${new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
            : "No completed scan date available."}
        </p>
        <p className="mono muted">
          {app.origin}
          {app.scopePath === "/" ? "" : app.scopePath}
        </p>
      </div>
      <p className="lead">
        Automated checks cannot prove an app is safe. This report describes only
        the checked scope and findings at the recorded date.
      </p>
      {!badge && (
        <section className="public-rules" aria-label="Scan findings">
          {findings.length ? (
            findings.map((f: any) => (
              <article className="card public-rule" key={f.id || f.fingerprint}>
                <div>
                  <span className="mono muted">{f.ruleId || f.rule_id}</span>
                  <Severity level={f.severity} />
                </div>
                <h2>{f.title || f.ruleTitle || f.ruleId}</h2>
                <p>{f.explanation || f.explanationMd}</p>
                <p className="muted">
                  Status:{" "}
                  {String(f.status || "Open").replace(/([A-Z])/g, " $1")}
                </p>
                <p className="mono public-evidence">
                  {typeof f.location === "string"
                    ? f.location
                    : f.location?.url ||
                      f.location?.path ||
                      f.location?.table ||
                      f.location?.header}
                </p>
                {f.evidenceRedacted && (
                  <details>
                    <summary>Redacted evidence</summary>
                    <pre className="public-json">
                      {JSON.stringify(f.evidenceRedacted, null, 2)}
                    </pre>
                  </details>
                )}
              </article>
            ))
          ) : (
            <article className="card">
              <h2>No findings in this shared scan.</h2>
              <p>
                This is not a guarantee of safety. Only the recorded checks are
                covered.
              </p>
            </article>
          )}
        </section>
      )}
      <article>
        <h2>What was checked</h2>
        {scan?.evidence?.seededHistory?<p>Fictional seeded history, not a live scan. These findings illustrate the product and are not current scan evidence.</p>:Array.isArray(data.whatWeChecked||scan?.checkedRules)&&(data.whatWeChecked||scan?.checkedRules).length?<ul>{(data.whatWeChecked||scan.checkedRules).map((rule:string)=><li className="mono" key={rule}>{rule}</li>)}</ul>:<p>No completed check metadata is available.</p>}
        <h2>What automated checks can’t tell you</h2>
        <p>
          Business logic, unreachable flows, authenticated paths that were not
          supplied and issues outside the verified scope need separate review.
        </p>
      </article>
      <footer className="public-report-credit">
        Checked with {APP_NAME} · Design &amp; developed by{" "}
        <a href={CREDIT.url} target="_blank" rel="noopener noreferrer">
          {CREDIT.name}
        </a>
      </footer>
    </>
  );
}

function Guides() {
  const { data } = useQuery({
    queryKey: ["public-videos"],
    queryFn: () => api("/videos"),
  });
  const product =
    data?.videos?.find((v: any) => v.kind === "product") || data?.videos?.[0];
  const ready = Boolean(
    product?.syncPassed && product?.mp4 && product?.captions
  );
  const clips = (
    product?.clips ||
    data?.videos?.filter((v: any) => v.kind === "chapter") ||
    []
  ).filter(
    (clip: any) =>
      clip.syncPassed && (clip.mp4 || clip.filePath) && clip.captions
  );
  const transcript = useQuery({
    queryKey: ["transcript", product?.transcript],
    enabled: ready && Boolean(product?.transcript),
    queryFn: async () => {
      const r = await fetch(product.transcript);
      if (!r.ok) throw new Error("Transcript could not be loaded.");
      return r.text();
    },
  });
  return (
    <>
      <span className="eyebrow">SEE THE REAL WORKFLOW</span>
      <h1>A clearer picture, chapter by chapter.</h1>
      <p className="lead">
        {ready
          ? "Watch with English captions, then try the same steps in the demo workspace."
          : "Try the ownership-first workflow in the live demo. The narrated clips are awaiting the final interface, feature and sync checks."}
      </p>
      <FilmSection />
      <div className="public-rules guide-clips">
        {clips.map((clip: any, i: number) => (
          <article className="card" key={clip.title || i}>
            <h2>{clip.title || `Chapter ${i + 2}`}</h2>
            <video
              controls
              playsInline
              preload="none"
              poster={clip.poster || product?.poster}
              style={{ width: "100%", aspectRatio: "16/9" }}
            >
              <source src={clip.mp4 || clip.filePath} type="video/mp4" />
              {clip.captions && (
                <track
                  kind="captions"
                  src={clip.captions}
                  srcLang="en"
                  label="English"
                  default
                />
              )}
            </video>
            <a className="text-link" href={clip.mp4 || clip.filePath} download>
              Download chapter <ArrowUpRight size={16} />
            </a>
          </article>
        ))}
      </div>
      <article id="transcript">
        <h2>
          <FileText size={20} /> Read the transcript
        </h2>
        {transcript.isSuccess ? (
          <div className="transcript-copy">
            {transcript.data
              .replace(/^<!--.*?-->\s*/s, "")
              .replace(/^#+ /gm, "")}
          </div>
        ) : (
          <p>
            {ready
              ? "English captions accompany the verified film."
              : "A final transcript is not yet available."}{" "}
            {ready && product?.transcript && (
              <a href={product.transcript}>Open the full transcript</a>
            )}
          </p>
        )}
      </article>
      <Link className="btn btn-primary" to="/login">
        Try these steps <ArrowRight size={16} />
      </Link>
    </>
  );
}

export default function PublicPage({
  notFound = false,
}: {
  notFound?: boolean;
}) {
  const { pathname } = useLocation();
  const { slug, token } = useParams();
  const [search, setSearch] = useState("");
  const [origin, setOrigin] = useState("");
  const [message, setMessage] = useState("");
  const [passwordDraft, setPasswordDraft] = useState("");
  const [sharePassword, setSharePassword] = useState("");
  const [unlockAttempt, setUnlockAttempt] = useState(0);
  const rules = useQuery({
    queryKey: ["rules"],
    queryFn: () => api("/rules"),
    enabled: pathname === "/rules",
  });
  const report = useQuery({
    queryKey: ["public-report", slug, token, unlockAttempt],
    queryFn: () =>
      api(
        slug ? `/checked/${slug}` : `/r/${token}`,
        sharePassword ? { headers: { "X-Share-Password": sharePassword } } : {}
      ),
    enabled: Boolean(slug || token),
    retry: false,
  });
  const concern = useMutation({
    mutationFn: () =>
      api("/abuse-reports", {
        method: "POST",
        body: JSON.stringify({
          origin,
          reason: "Scanner concern",
          details: message,
        }),
      }),
  });
  const privatePublic = Boolean(slug || token);
  let content;
  if (notFound)
    content = (
      <>
        <span className="eyebrow">404 · THIS GAP IS ON US</span>
        <h1>There’s nothing at this address.</h1>
        <p className="lead">
          The page may have moved, or the link may be incomplete.
        </p>
        <Link className="btn btn-primary" to="/">
          Back to {APP_NAME} <ArrowRight size={16} />
        </Link>
      </>
    );
  else if (pathname === "/rules")
    content = (
      <>
        <span className="eyebrow">THE RULE CATALOGUE</span>
        <h1>Know exactly what we check.</h1>
        <p className="lead">
          A finding is a specific check, not a verdict on your whole app. Browse
          the rules, their severity and how they’re checked.
        </p>
        <div className="field rule-search">
          <label htmlFor="rule-search">Search checks</label>
          <input
            id="rule-search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by rule, category or keyword"
          />
        </div>
        {rules.isPending ? (
          <div
            className="loading-block"
            role="status"
            aria-label="Loading rules"
          />
        ) : rules.isError ? (
          <div className="error-box">
            <p>Couldn’t load the rule catalogue.</p>
            <button className="btn btn-outline" onClick={() => rules.refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="public-rules">
            {(rules.data?.rules || [])
              .filter((r: any) =>
                `${r.id} ${r.title} ${r.category}`
                  .toLowerCase()
                  .includes(search.toLowerCase())
              )
              .map((r: any) => (
                <article key={r.id} className="public-rule card">
                  <div>
                    <span className="mono muted">
                      {r.id} · {r.category}
                    </span>
                    <Severity level={r.severity} />
                  </div>
                  <h2>{r.title}</h2>
                  <p>{r.explanation || r.explanationMd || r.explanation_md}</p>
                  <small className="muted">
                    {r.owasp} · {r.confidence}% confidence
                  </small>
                </article>
              ))}
          </div>
        )}
      </>
    );
  else if (pathname === "/scanner")
    content = (
      <>
        <span className="eyebrow">THE SCANNER’S CODE OF CONDUCT</span>
        <h1>A check. Not an attack.</h1>
        <p className="lead">
          KoteScanner/1.0 checks only an app’s verified origin and the scope the
          owner approved.
        </p>
        {[
          [
            "Ownership before every scan",
            "Prove control with a DNS TXT record, meta tag or file. An unsuccessful check stops work.",
          ],
          [
            "Read-only requests",
            "Only GET, HEAD and OPTIONS are permitted, except signing in with owner-supplied test accounts. Nothing is created, changed or deleted.",
          ],
          [
            "No attacks or key use",
            "No payloads, fuzzing, password guessing, port scans or load testing. A discovered secret is never used.",
          ],
          [
            "Polite, bounded work",
            "At most two requests per second and two at a time. Caps: 200 pages, 600 requests, 15 minutes and 50 MB. Repeated rate-limit or server errors stop work.",
          ],
          [
            "Nothing sensitive retained",
            "Secrets retain a masked preview and hash. Database checks retain counts and column names, never row values. Response bodies are discarded.",
          ],
          [
            "Every request shown",
            "Owners can inspect the log and cancel. Private, loopback, link-local and metadata addresses are blocked; built-in demo apps are the only exception.",
          ],
        ].map(([title, text]) => (
          <article key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
        <article className="card">
          <h2>Report a concern</h2>
          <p>
            If you believe the scanner reached your app without permission, tell
            the platform administrator.
          </p>
          <form
            onSubmit={e => {
              e.preventDefault();
              concern.mutate();
            }}
          >
            <div className="field">
              <label htmlFor="concern-origin">App origin</label>
              <input
                type="url"
                id="concern-origin"
                value={origin}
                onChange={e => setOrigin(e.target.value)}
                required
                placeholder="https://your-app.example"
              />
            </div>
            <div className="field">
              <label htmlFor="concern-message">What happened?</label>
              <textarea
                id="concern-message"
                value={message}
                onChange={e => setMessage(e.target.value)}
                required
                minLength={10}
                maxLength={2000}
              />
            </div>
            <button className="btn btn-primary" disabled={concern.isPending}>
              {concern.isPending ? "Sending…" : "Send concern"}
            </button>
            {concern.isSuccess && (
              <p role="status">Your concern has been recorded for review.</p>
            )}
            {concern.isError && <p role="alert">{concern.error.message}</p>}
          </form>
        </article>
      </>
    );
  else if (pathname === "/guides") content = <Guides />;
  else if (pathname === "/privacy")
    content = (
      <>
        <span className="eyebrow">PLAIN-LANGUAGE PRIVACY</span>
        <h1>Keep less. Explain more.</h1>
        <article>
          <h2>What Kote stores</h2>
          <p>
            Account and workspace records, verified origins, scan metadata,
            request logs, redacted findings, fixes, monitoring preferences and
            audit activity use the managed application database.
          </p>
          <h2>What it doesn’t keep</h2>
          <p>
            Full discovered keys, customer database rows and scan response
            bodies are not retained. Owner-supplied credentials require
            encryption and a stated deletion window.
          </p>
          <h2>Demo data and simulated delivery</h2>
          <p>
            People and businesses are fictional. Demo email and GitHub pull
            requests are labelled simulated. There is no payment gateway.
          </p>
          <h2>Your choices</h2>
          <p>
            Workspace owners and admins can export redacted data in Settings →
            Data. Workspace deletion is currently unavailable; contact
            mydesignnexus below for a data-removal request.
          </p>
        </article>
      </>
    );
  else if (pathname === "/terms")
    content = (
      <>
        <span className="eyebrow">RESPONSIBLE USE</span>
        <h1>Your app. Your permission.</h1>
        <article>
          <h2>Only scan what you control</h2>
          <p>
            You must be authorized to verify and scan the origin. Don’t scan
            third-party systems or submit other people’s credentials.
          </p>
          <h2>Automated checks have limits</h2>
          <p>
            Kote reports what it checked and found. It cannot prove an app is
            safe, assess every business-logic path or replace a professional
            assessment.
          </p>
          <h2>Review before applying</h2>
          <p>
            Prompts, SQL, configuration and patches require owner review. Kote
            does not execute SQL in your database. Rotate leaked keys with the
            provider first.
          </p>
          <h2>Demo plan, no billing</h2>
          <p>
            Plans use administrator-set quotas. There is no checkout or
            automatic charge.
          </p>
        </article>
      </>
    );
  else if (privatePublic)
    content = report.isPending ? (
      <>
        <div
          className="loading-block"
          role="status"
          aria-label="Loading report"
        />
        <footer className="public-report-credit">
          Checked with {APP_NAME} · {CREDIT.line.split(" — ")[0]}
        </footer>
      </>
    ) : report.isError ? (
      <>
        <Logo />
        <h1>This report isn’t available.</h1>
        <p>
          {unlockAttempt
            ? "The link or password could not be verified. Ask the sender for a fresh link."
            : "The link may have expired, been revoked, or require a password."}
        </p>
        {token && (
          <form
            className="card"
            onSubmit={event => {
              event.preventDefault();
              setSharePassword(passwordDraft);
              setPasswordDraft("");
              setUnlockAttempt(value => value + 1);
            }}
          >
            <div className="field">
              <label htmlFor="share-password">Report password</label>
              <p id="share-password-help" className="muted">
                If the sender added a password, enter it here. It is sent in a
                request header, never in the URL.
              </p>
              <input
                id="share-password"
                type="password"
                autoComplete="off"
                aria-describedby="share-password-help"
                required
                maxLength={200}
                value={passwordDraft}
                onChange={event => setPasswordDraft(event.target.value)}
              />
            </div>
            <button className="btn btn-primary" type="submit">
              Unlock report
            </button>
          </form>
        )}
        <footer className="public-report-credit">
          Checked with {APP_NAME} · Design &amp; developed by{" "}
          <a href={CREDIT.url} target="_blank" rel="noopener noreferrer">
            {CREDIT.name}
          </a>
        </footer>
      </>
    ) : (
      <PublicReport data={report.data} badge={Boolean(slug)} />
    );
  return (
    <>
      {!privatePublic && <PublicNav />}
      <main className="public-content landing-wrap">{content}</main>
      {!privatePublic && (
        <>
          <PublicFooter />
          <WhatsAppButton floating />
        </>
      )}
    </>
  );
}
