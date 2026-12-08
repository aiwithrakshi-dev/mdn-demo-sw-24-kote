/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { useRef, useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Play, ArrowUpRight, MessageCircle } from "lucide-react";
import { APP_NAME, CREDIT } from "@shared/credits";
import { api, FortMark } from "./brand";
export function FilmSection() {
  const video = useRef<HTMLVideoElement>(null);
  const [played, setPlayed] = useState(false);
  const [error, setError] = useState(false);
  const [seek, setSeek] = useState(0);
  const { data } = useQuery({
    queryKey: ["public-videos"],
    queryFn: () => api("/videos"),
    retry: false,
  });
  const m = data?.videos?.find((v: any) => v.kind === "product");
  const ready = Boolean(m?.syncPassed && m?.mp4 && m?.captions && m?.poster);
  const duration = Number(m?.durationS || m?.duration || 0);
  const time = `${Math.floor(duration / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(duration % 60)
    .toString()
    .padStart(2, "0")}`;
  const mobile = typeof window !== "undefined" && window.innerWidth < 768;
  useEffect(() => {
    if (!played || !video.current) return;
    const v = video.current;
    const start = () => {
      v.currentTime = seek;
      v.play().catch(() => setError(true));
    };
    if (v.readyState >= 1) start();
    else v.addEventListener("loadedmetadata", start, { once: true });
    return () => v.removeEventListener("loadedmetadata", start);
  }, [played, seek]);
  const play = (start = 0) => {
    if (!ready) return;
    setError(false);
    setSeek(start);
    setPlayed(true);
  };
  return (
    <section id="film" className="film-section">
      <div className="landing-wrap">
        <div className="section-heading">
          <div>
            <span className="eyebrow">THE PRODUCT, NOT JUST THE PROMISE</span>
            <h2>
              {ready
                ? `See ${APP_NAME} in ${Math.round(duration / 60)} minutes.`
                : `See ${APP_NAME} in action.`}
            </h2>
          </div>
          <Link className="text-link" to="/guides">
            Explore the walkthrough <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="film-frame">
          {ready && played && (
            <video
              ref={video}
              className="film-video is-playing"
              controls
              playsInline
              preload="none"
              crossOrigin="anonymous"
              poster={m.poster}
              aria-label={`${APP_NAME} narrated product film`}
              onError={() => setError(true)}
            >
              {!mobile && m.webm && <source src={m.webm} type="video/webm" />}
              <source
                src={mobile && m.mp4720 ? m.mp4720 : m.mp4}
                type="video/mp4"
              />
              <track
                kind="captions"
                src={m.captions}
                srcLang="en"
                label="English"
                default
              />
              {m.chapterTrack && (
                <track kind="chapters" src={m.chapterTrack} srcLang="en" />
              )}
            </video>
          )}
          {!played && (
            <button
              className={`film-poster ${ready ? "has-poster" : ""}`}
              onClick={() => play()}
              disabled={!ready}
              aria-describedby={!ready ? "film-readiness" : undefined}
              aria-label={
                ready
                  ? `Play the ${APP_NAME} product film`
                  : "Product film awaits final quality checks"
              }
            >
              {ready ? (
                <>
                  <img
                    className="actual-film-poster"
                    src={m.poster}
                    alt=""
                    width="1920"
                    height="1080"
                    loading="lazy"
                  />
                  <span className="film-play poster-play">
                    <Play size={18} fill="currentColor" /> Watch the product
                    film <span>{time}</span>
                  </span>
                </>
              ) : (
                <>
                  <div className="film-poster-copy">
                    <span className="eyebrow">
                      PROVE IT’S YOURS. FIND IT. FIX IT.
                    </span>
                    <h3>
                      Real checks.
                      <br />A clear explanation.
                      <br />
                      Your next step.
                    </h3>
                    <span className="film-play">
                      Final walkthrough quality checks are pending
                    </span>
                  </div>
                  <div className="film-preview-fort">
                    <FortMark />
                    <p>
                      Your app.
                      <br />
                      <strong>A clearer picture.</strong>
                    </p>
                  </div>
                  <span className="video-watermark">
                    {CREDIT.watermark}
                    <span>{CREDIT.watermarkSub}</span>
                  </span>
                </>
              )}
            </button>
          )}
          {error && (
            <div className="film-error" role="alert">
              <p>
                The film could not load. Retry or open the downloadable version.
              </p>
              <button
                className="btn btn-outline"
                onClick={() => {
                  setPlayed(false);
                  setError(false);
                }}
              >
                Try again
              </button>
              <a className="btn btn-primary" href={m.mp4}>
                Open film
              </a>
            </div>
          )}
        </div>
        {ready ? (
          <>
            <div className="film-details">
              <span>
                Voiceover generated with AI · English captions · {time}
              </span>
              <Link to="/guides#transcript">
                Read the transcript <ArrowUpRight size={14} />
              </Link>
            </div>
            {m.chapters?.length > 0 && (
              <div className="chapter-chips" aria-label="Film chapters">
                {m.chapters.map((c: any) => (
                  <button
                    key={c.title}
                    onClick={() => play(Number(c.start || 0))}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <p id="film-readiness" className="muted">
            The narrated film is not available until the interface, feature and
            sync checks pass. You can try the live demo now.
          </p>
        )}
        <a
          className="text-link film-question"
          href={CREDIT.contact.link}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={16} /> Questions? Chat on WhatsApp{" "}
          <ArrowUpRight size={16} />
        </a>
      </div>
    </section>
  );
}
