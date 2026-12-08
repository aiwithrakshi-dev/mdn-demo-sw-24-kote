/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { useRef, useState, useEffect, lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Play,
  Check,
  ChevronDown,
  ScanLine,
  FileKey2,
  Database,
  Fingerprint,
  FileCode2,
  PanelsTopLeft,
  Package,
  CheckCheck,
  MessageCircle,
  Moon,
  Sun,
  Menu,
  X,
  Globe,
  Eye,
  Copy,
  ExternalLink,
} from "lucide-react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { motion } from "@/motion/tokens";
import FortPreview from "@/components/kote/FortPreview";
import { APP_NAME, CREDIT } from "@shared/credits";
import {
  Logo,
  Credit,
  WhatsAppButton,
  FORT_IMAGE,
  Severity,
  api,
  FortMark,
} from "@/components/kote/brand";
import "./landing.css";
import "./public.css";
import "./audit-fixes.css";
import { FilmSection } from "@/components/kote/FilmSection";
export { FilmSection } from "@/components/kote/FilmSection";
gsap.registerPlugin(useGSAP, SplitText, ScrollTrigger);

export function PublicNav() {
  const [menu, setMenu] = useState(false);
  const [dark, setDark] = useState(
    document.documentElement.classList.contains("dark")
  );
  return (
    <header className="public-nav">
      <div className="landing-wrap nav-inner">
        <Logo />
        <nav
          className={menu ? "nav-links nav-open" : "nav-links"}
          aria-label="Main navigation"
        >
          <a href="/#how-it-works" onClick={() => setMenu(false)}>
            How it works
          </a>
          <Link to="/rules" onClick={() => setMenu(false)}>
            What we check
          </Link>
          <Link to="/scanner" onClick={() => setMenu(false)}>
            Safe by design
          </Link>
        </nav>
        <div className="nav-actions">
          <button
            className="theme-button"
            aria-label={dark ? "Use light theme" : "Use dark theme"}
            onClick={() => {
              document.documentElement.classList.toggle("dark");
              setDark(!dark);
              localStorage.setItem("kt-theme", !dark ? "dark" : "light");
            }}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <Link className="nav-login" to="/login">
            Sign in
          </Link>
          <Link className="btn btn-primary" to="/login">
            Try the demo <ArrowUpRight size={16} />
          </Link>
          <button
            className="mobile-menu icon-btn"
            aria-label="Toggle navigation"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
    </header>
  );
}
export function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="landing-wrap">
        <div className="footer-top">
          <Logo />
          <p>Prove it’s yours. Find it. Fix it.</p>
          <div>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/scanner">Scanner code of conduct</Link>
          </div>
        </div>
        <div className="footer-bottom">
          <Credit />
          <span>ಕೋಟೆ means fort.</span>
        </div>
      </div>
    </footer>
  );
}
const checks = [
  {
    icon: FileKey2,
    name: "Leaked keys",
    desc: "Secret keys in JavaScript, source maps and exposed configuration.",
  },
  {
    icon: Database,
    name: "Database access",
    desc: "Supabase tables and policies that reveal more than they should.",
  },
  {
    icon: Fingerprint,
    name: "Login & permissions",
    desc: "Open endpoints, missing login checks and cross-account access.",
  },
  {
    icon: FileCode2,
    name: "Exposed files",
    desc: "Public source maps, backups, debug output and configuration.",
  },
  {
    icon: PanelsTopLeft,
    name: "Headers & transport",
    desc: "Browser security headers, cookies and certificate expiry.",
  },
  {
    icon: Package,
    name: "Vulnerable libraries",
    desc: "Known advisories for the dependencies shipped to browsers.",
  },
];
export function SampleReport() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["demo-report"],
    queryFn: () => api("/demo-report"),
  });
  const fs = data?.findings || [];
  return (
    <div className="sample-browser">
      <div className="mini-browser">
        <span />
        <span />
        <span />
        <p>kote.app / demo report</p>
        <span className="demo-label">Fictional app · real checks</span>
      </div>
      <div className="sample-content">
        <div className="sample-heading">
          <div className="sample-app-icon">CC</div>
          <div>
            <h3>{data?.app?.name || "Chai Corner Orders"}</h3>
            <span className="muted mono">Built with Lovable</span>
          </div>
          <Severity level={data?.app?.riskLevel || "Critical"} />
        </div>
        {isLoading ? (
          <div
            className="loading-block"
            role="status"
            aria-label="Loading demo report"
          />
        ) : isError ? (
          <div className="error-box">
            Couldn’t load the report.{" "}
            <button className="text-link" onClick={() => refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="sample-findings">
            {fs.slice(0, 4).map((f: any) => (
              <Link to="/login" className="sample-finding" key={f.id}>
                <Severity level={f.severity} />
                <div>
                  <strong>{f.title || f.ruleTitle}</strong>
                  <small>
                    {f.explanation ||
                      f.description ||
                      f.location?.url ||
                      f.ruleId}
                  </small>
                </div>
                <ArrowUpRight size={16} />
              </Link>
            ))}
          </div>
        )}
        <div className="sample-footer">
          <span>
            <Eye size={15} /> Redacted evidence. Plain-language findings.
          </span>
          <Link className="text-link" to="/login">
            Open the full demo <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </div>
  );
}
export default function Landing() {
  const root = useRef<HTMLDivElement>(null);

  const [faq, setFaq] = useState<number | null>(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ duration: 1.0 });
    let id: number;
    const raf = (time: number) => {
      lenis.raf(time);
      id = requestAnimationFrame(raf);
    };
    id = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(id);
      lenis.destroy();
    };
  }, []);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const split = SplitText.create(".hero-title", { type: "lines" });
        gsap.from(split.lines, {
          y: motion.offset,
          opacity: 0,
          duration: motion.duration.hero,
          ease: motion.ease.enter,
          stagger: 0.1,
        });
        gsap.from(".hero-support", {
          y: motion.offset,
          opacity: 0,
          duration: motion.duration.lg,
          delay: 0.3,
          ease: motion.ease.enter,
        });
        gsap.from(".hero-visual", {
          y: motion.offset,
          opacity: 0,
          duration: motion.duration.hero,
          ease: motion.ease.enter,
          delay: 0.1,
        });
        return () => split.revert();
      });
      mm.add(
        "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
        () => {
          const story = gsap.timeline({
            scrollTrigger: {
              trigger: ".how-section",
              start: "top top+=88",
              end: "+=600",
              pin: true,
              scrub: motion.duration.md,
            },
          });
          gsap.utils
            .toArray<HTMLElement>(".step-icon")
            .forEach((icon, index) => {
              story.to(
                icon,
                {
                  y: -motion.offset,
                  scale: 1.1,
                  duration: motion.duration.md,
                  ease: motion.ease.enter,
                },
                index
              );
              story.to(
                icon,
                {
                  y: 0,
                  scale: 1,
                  duration: motion.duration.md,
                  ease: motion.ease.enter,
                },
                index + motion.duration.lg
              );
            });
        }
      );
      return () => mm.revert();
    },
    { scope: root }
  );
  const watch = () => {
    document.getElementById("film")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
    window.setTimeout(
      () =>
        document
          .querySelector<HTMLButtonElement>(".film-poster")
          ?.focus({ preventScroll: true }),
      700
    );
  };
  const faqs = [
    [
      "Can Kote say my app is secure?",
      "No. Kote reports what it checked and what it found. Automated checks cannot prove an app is safe, and cannot replace a full security review.",
    ],
    [
      "Do I need to connect my repository?",
      "No. Standard checks work from the outside after you verify ownership. Downloadable patches are real; GitHub pull requests in this version are clearly labelled Simulated.",
    ],
    [
      "Will a scan change anything in my app?",
      "No. Checks use read-only requests. Kote does not submit forms, run SQL, use leaked secret keys or write to your database.",
    ],
    [
      "Which AI builders does Kote work with?",
      "Lovable, Bolt, Replit, v0, Base44 and other web app builders. Findings include fix prompts tailored to your builder.",
    ],
    [
      "Is there billing in the demo?",
      "No payments or checkout. The demo plan uses workspace quotas set by the platform administrator.",
    ],
  ];
  return (
    <div ref={root}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <PublicNav />
      <main id="main">
        <section className="hero">
          <div className="landing-wrap hero-grid">
            <div className="hero-text">
              <div className="hero-eyebrow">
                <span className="status-dot" /> A little certainty before you
                ship.
              </div>
              <h1 className="hero-title">
                Built it with AI?
                <br />
                Check it before
                <br />
                <span>someone else does.</span>
              </h1>
              <p className="hero-description hero-support">
                Find exposed data, leaked keys and missing login checks.
                <br className="desktop-break" /> Get a fix prompt for your
                builder. Keep building.
              </p>
              <div className="hero-actions hero-support">
                <Link className="btn btn-primary btn-large" to="/login">
                  Try the demo <ArrowUpRight size={18} />
                </Link>
                <button className="btn btn-ghost btn-large" onClick={watch}>
                  <Play size={16} /> Watch the product film
                </button>
              </div>
              <div className="hero-assurance hero-support">
                <span>
                  <Check size={15} /> Ownership first
                </span>
                <span>
                  <Check size={15} /> Read-only checks
                </span>
                <span>
                  <Check size={15} /> No API keys needed
                </span>
              </div>
              <div className="builder-row hero-support">
                <span>FOR APPS BUILT WITH</span>
                <div>
                  Lovable <i /> Bolt <i /> Replit <i /> v0 <i /> Base44
                </div>
              </div>
            </div>
            <div className="hero-visual">
              <FortPreview />
              <div className="fort-note note-ownership">
                <span className="note-icon">
                  <Check size={17} />
                </span>
                <div>
                  <strong>Your app. Your permission.</strong>
                  <small>Only scan what you own.</small>
                </div>
              </div>
              <div className="fort-note note-fix">
                <div className="note-severity">
                  <span /> A gap found. A fix ready.
                </div>
                <div className="note-progress">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
              </div>
              <span className="fort-caption">
                ಕೋಟೆ / KO-TAY / A FORT FOR WHAT YOU BUILD
              </span>
            </div>
          </div>
        </section>
        <FilmSection />
        <section className="problem-section">
          <div className="landing-wrap">
            <span className="eyebrow">SHIPPING FAST ISN’T THE PROBLEM.</span>
            <div className="problem-heading">
              <h2>
                It’s the things
                <br />
                you didn’t know to check.
              </h2>
              <p>
                AI can build your app. It doesn’t always know
                <br />
                who should be allowed inside.
              </p>
            </div>
            <div className="problem-list">
              <article>
                <Database size={22} />
                <h3>The table that’s open to everyone.</h3>
                <p>
                  Your booking form works. But anyone might be able to read
                  every booking.
                </p>
              </article>
              <article>
                <FileKey2 size={22} />
                <h3>The key hiding in plain sight.</h3>
                <p>
                  A secret key in your JavaScript is a secret shared with every
                  visitor.
                </p>
              </article>
              <article>
                <Eye size={22} />
                <h3>The button that isn’t a login check.</h3>
                <p>
                  Hiding an admin button doesn’t stop someone opening the
                  endpoint.
                </p>
              </article>
            </div>
          </div>
        </section>
        <section className="how-section" id="how-it-works">
          <div className="landing-wrap">
            <div className="rampart" />
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  A CLEAR PATH FROM FOUND TO FIXED
                </span>
                <h2>One app. Five practical steps.</h2>
              </div>
              <Link className="text-link" to="/guides">
                See it in action <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="how-steps">
              {[
                [
                  Globe,
                  "Prove it’s yours",
                  "Add a DNS record, meta tag or verification file.",
                ],
                [
                  ScanLine,
                  "Scan from the outside",
                  "Read-only checks, with every request recorded.",
                ],
                [
                  Eye,
                  "Understand the finding",
                  "Plain words first. Redacted evidence underneath.",
                ],
                [
                  Copy,
                  "Copy the fix",
                  "A practical prompt for the builder you already use.",
                ],
                [
                  CheckCheck,
                  "Keep it checked",
                  "Recheck fixes. Set a monitor. Share an honest badge.",
                ],
              ].map(([Icon, title, desc]: any) => (
                <article key={title}>
                  <div className="step-icon">
                    <Icon size={24} />
                  </div>
                  <h3>{title}</h3>
                  <p>{desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="sample-section">
          <div className="landing-wrap">
            <div className="section-heading">
              <div>
                <span className="eyebrow">LESS GUESSING. MORE EVIDENCE.</span>
                <h2>Here’s what a finding looks like.</h2>
                <p>
                  Meet Chai Corner. A fictional app with very real kinds of
                  mistakes.
                </p>
              </div>
              <span className="pill">Interactive demo report</span>
            </div>
            <SampleReport />
          </div>
        </section>
        <section className="checks-section" id="checks">
          <div className="landing-wrap">
            <div className="section-heading">
              <div>
                <span className="eyebrow">THE CHECKS THAT MATTER</span>
                <h2>Look beyond “it works on my screen.”</h2>
              </div>
              <Link className="text-link" to="/rules">
                Read the rule catalogue <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="checks-grid">
              {checks.map(c => (
                <Link
                  to={`/rules?category=${encodeURIComponent(c.name)}`}
                  className="check-item"
                  key={c.name}
                >
                  <c.icon size={22} />
                  <h3>{c.name}</h3>
                  <p>{c.desc}</p>
                  <ArrowUpRight className="check-arrow" size={16} />
                </Link>
              ))}
            </div>
          </div>
        </section>
        <section className="ethics-section" id="safe-by-design">
          <div className="landing-wrap ethics-grid">
            <div>
              <span className="eyebrow">CAREFUL BY DESIGN</span>
              <h2>
                A check.
                <br />
                Not an attack.
              </h2>
              <p>
                Kote is here to help you understand your app.
                <br />
                Not to put it under pressure.
              </p>
              <Link className="text-link" to="/scanner">
                Our scanner’s code of conduct <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="ethics-list">
              {[
                "Verified ownership before every scan.",
                "Read-only requests. Nothing changed or deleted.",
                "No attack payloads, guessing or load testing.",
                "Secrets redacted. Database values never kept.",
                "Every request visible. Cancel at any time.",
              ].map(t => (
                <div key={t}>
                  <Check size={17} />
                  <span>{t}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="fix-section">
          <div className="landing-wrap fix-grid">
            <div>
              <span className="eyebrow">THE NEXT STEP IS ALREADY WRITTEN</span>
              <h2>
                Find the issue.
                <br />
                Give your builder the fix.
              </h2>
              <p>
                No translating a security report into developer instructions.
                Copy a prompt shaped around the finding, your app and your
                builder.
              </p>
              <Link className="btn btn-outline" to="/login">
                Try a fix prompt <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="fix-prompt">
              <div className="fix-prompt-header">
                <span>
                  <FileCode2 size={17} /> Fix prompt
                </span>
                <span className="pill">For Lovable</span>
              </div>
              <p>
                Enable row level security on the <code>orders</code> table. Add
                an owner-only read policy using{" "}
                <code>auth.uid() = user_id</code>. Check that one signed-in user
                cannot read another user’s orders.
              </p>
              <div className="fix-prompt-footer">
                <span>
                  <Check size={14} /> Review, apply, then recheck.
                </span>
                <Link to="/login">
                  Copy the fix <Copy size={15} />
                </Link>
              </div>
            </div>
          </div>
        </section>
        <section className="agency-section">
          <div className="landing-wrap agency-grid">
            <div className="honest-badge">
              <FortMark />
              <div>
                <strong>Checked by Kote</strong>
                <span>No high-risk issues open</span>
                <small>A dated status, not a promise of safety.</small>
              </div>
              <CheckCheck size={25} />
            </div>
            <div>
              <span className="eyebrow">FOR YOUR APP. AND YOUR CLIENT’S.</span>
              <h2>Stay checked. Keep everyone in the loop.</h2>
              <p>
                Scheduled rescans, alerts and an honest badge. Share read-only
                reports with clients, without sharing your whole workspace.
              </p>
              <Link className="text-link" to="/login">
                Explore the agency workspace <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </section>
        <section className="faq-section">
          <div className="landing-wrap faq-grid">
            <div>
              <span className="eyebrow">GOOD QUESTIONS</span>
              <h2>
                Know what you’re
                <br />
                getting. And what you’re not.
              </h2>
              <p>
                Still have a question?
                <br />
                <a
                  href={CREDIT.contact.link}
                  className="text-link"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Let’s talk on WhatsApp <ArrowUpRight size={16} />
                </a>
              </p>
            </div>
            <div>
              {faqs.map(([q, a], i) => (
                <article className="faq-item" key={q}>
                  <button
                    onClick={() => setFaq(faq === i ? null : i)}
                    aria-expanded={faq === i}
                  >
                    {q}
                    <ChevronDown
                      size={18}
                      className={faq === i ? "rotated" : ""}
                    />
                  </button>
                  {faq === i && <p>{a}</p>}
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="final-cta">
          <div className="landing-wrap">
            <FortMark />
            <h2>
              You built something.
              <br />
              Let’s check the gaps.
            </h2>
            <Link className="btn btn-primary btn-large" to="/login">
              Try the demo <ArrowUpRight size={18} />
            </Link>
            <p>No keys. No billing. Just a clearer picture.</p>
          </div>
        </section>
        <section className="contact-section" id="contact">
          <div className="landing-wrap contact-inner">
            <div>
              <span className="eyebrow">A REAL PERSON, NOT ANOTHER BOT</span>
              <h2>Let’s talk about what you’re building.</h2>
              <p>
                {CREDIT.contact.label}:{" "}
                <a href="tel:+918861241984">{CREDIT.contact.whatsapp}</a>
              </p>
            </div>
            <WhatsAppButton />
          </div>
        </section>
      </main>
      <PublicFooter />
      <WhatsAppButton floating />
    </div>
  );
}
