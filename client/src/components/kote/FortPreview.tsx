/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowUpRight } from "lucide-react";
import { FORT_IMAGE, FortMark } from "./brand";
const Scene = lazy(() => import("./FortScene"));
class SceneBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
export default function FortPreview() {
  const ref = useRef<HTMLDivElement>(null);
  const [requested, setRequested] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reason, setReason] = useState("");
  const [imageFailed, setImageFailed] = useState(false);
  const [theme, setTheme] = useState(
    document.documentElement.classList.contains("dark") ? "dark" : "light"
  );
  useEffect(() => {
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    let blocked = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "Reduced motion uses the illustration."
      : nav.connection?.saveData
        ? "Save-Data uses the illustration."
        : nav.deviceMemory !== undefined && nav.deviceMemory <= 4
          ? "Low-memory devices use the illustration."
          : "";
    if (!blocked) {
      try {
        const c = document.createElement("canvas");
        const gl = c.getContext("webgl2") || c.getContext("webgl");
        if (!gl) blocked = "WebGL is unavailable; the illustration is shown.";
        else gl.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        blocked = "WebGL is unavailable; the illustration is shown.";
      }
    }
    setReason(blocked);
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting)
    );
    if (ref.current) observer.observe(ref.current);
    const themeObserver = new MutationObserver(() =>
      setTheme(
        document.documentElement.classList.contains("dark") ? "dark" : "light"
      )
    );
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      observer.disconnect();
      themeObserver.disconnect();
    };
  }, []);
  const poster = imageFailed ? (
    <div
      className="fort-poster-fallback"
      role="img"
      aria-label="Kote fort mark: a stone rampart protecting an app"
    >
      <FortMark />
      <span>Kote protects what you build.</span>
    </div>
  ) : (
    <img
      className="fort-hero-image"
      src={FORT_IMAGE}
      alt="An isometric limestone fort protecting an app, with a gap ready to be repaired"
      width="640"
      height="640"
      fetchPriority="high"
      onError={() => setImageFailed(true)}
    />
  );
  return (
    <>
      <div className="fort-preview" ref={ref}>
        {requested && visible && !reason ? (
          <SceneBoundary fallback={poster}>
            <Suspense fallback={poster}>
              <Scene key={theme} />
            </Suspense>
          </SceneBoundary>
        ) : (
          poster
        )}
      </div>
      <button
        className="fort-explore"
        title={reason || undefined}
        disabled={Boolean(reason)}
        onClick={() => setRequested(v => !v)}
      >
        {reason
          ? "Illustration mode"
          : requested
            ? "Show illustration"
            : "Explore the fort in 3D"}{" "}
        <ArrowUpRight size={13} />
      </button>
    </>
  );
}
