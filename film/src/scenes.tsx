/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { gsap } from 'gsap';
import type { Chapter, FilmData } from '../types';
import { CREDIT, FILM } from '../tokens';

const data = (window as unknown as Window & { __FILM_DATA__: FilmData }).__FILM_DATA__;

type RefMap = Record<string, HTMLElement | null>;

function Logo({ dark = false, large = false }: { dark?: boolean; large?: boolean }) {
  return <div className={`film-logo${dark ? ' film-logo-dark' : ''}${large ? ' film-logo-large' : ''}`} aria-label="Kote">
    <span className="film-logo-tile" aria-hidden="true"><i /><i /><i /><b /></span>
    <span className="film-logo-name">Kote</span>
  </div>;
}

function Badge({ dark = false }: { dark?: boolean }) {
  return <div className={`film-badge${dark ? ' film-badge-dark' : ''}`} aria-label="mydesignnexus watermark">
    <strong>{CREDIT.watermark}</strong><small>{CREDIT.watermarkSub}</small>
  </div>;
}

function Counter({ label }: { label: string }) {
  return <div className="film-counter">{label}</div>;
}

function Lines({ text, className }: { text: string; className?: string }) {
  return <span className={className}>{text.split('\n').map((line) => <React.Fragment key={line}>{line}<br /></React.Fragment>)}</span>;
}

function BrowserFrame({ chapter, intro = false }: { chapter: Chapter; intro?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const clip = chapter.screenClip ? `${data.clipBase}${chapter.id}.mp4` : `${data.clipBase}01.mp4`;
  useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    node.muted = true;
    node.preload = 'auto';
    node.addEventListener('error', () => node.classList.add('clip-missing'), { once: true });
    return () => node.pause();
  }, []);
  return <div className={`browser-frame${intro ? ' browser-frame-intro' : ' browser-frame-chapter'}`} data-route={chapter.route}>
    <div className="browser-toolbar"><span className="browser-dots"><i /><i /><i /></span><span className="browser-url">kote.app{chapter.route}</span></div>
    <div className="browser-content">
      <video ref={videoRef} src={clip} playsInline muted aria-label={`${chapter.route} live app recording`} />
      <div className="recording-pending" aria-hidden="true">Live route recording required before render</div>
    </div>
  </div>;
}

function IntroScene({ chapter, callout }: { chapter: Chapter; callout: FilmData['introCallout'] }) {
  return <section className="film-scene scene-intro" data-scene="01">
    <div className="intro-circle intro-circle-teal" /><div className="intro-circle intro-circle-limestone" />
    <header className="scene-header scene-header-intro"><Logo /><Counter label="01 / 08" /></header>
    <div className="intro-copy">
      <div className="eyebrow-pill">{chapter.eyebrow}</div>
      <h1><Lines text={chapter.headline} /></h1>
      <p className="intro-subline">{chapter.subline}</p>
      <div className="chip-row">{chapter.bullets.map((bullet) => <span className="outline-chip" key={bullet}>{bullet}</span>)}</div>
    </div>
    <BrowserFrame chapter={chapter} intro />
    <div className="intro-callout"><strong>{callout.title}</strong><span>{callout.subtitle}</span></div>
  </section>;
}

function FeatureScene({ chapter, setBulletRef }: { chapter: Chapter; setBulletRef: (index: number, element: HTMLElement | null) => void }) {
  return <section className="film-scene scene-feature" data-scene={chapter.id}>
    <header className="scene-header scene-header-feature"><Logo /><Counter label={`${chapter.id} / 08`} /></header>
    <main className="feature-copy">
      <div className="eyebrow-pill">{chapter.eyebrow}</div>
      <h2><Lines text={chapter.headline} /></h2>
      <ul className="feature-bullets">{chapter.bullets.map((bullet, index) => <li ref={(element) => setBulletRef(index, element)} key={bullet}><span className="check-circle">✓</span><span>{bullet}</span></li>)}</ul>
      <div className="highlight-card"><i /><div><strong>{chapter.highlight}</strong><span>{chapter.subline}</span></div></div>
    </main>
    <BrowserFrame chapter={chapter} />
  </section>;
}

function OutroScene({ chapter }: { chapter: Chapter }) {
  return <section className="film-scene scene-outro" data-scene="outro">
    <div className="outro-circle outro-circle-one" /><div className="outro-circle outro-circle-two" />
    <div className="outro-center"><Logo dark large /><h2><Lines text={chapter.headline} /></h2><p className="outro-features">{chapter.bullets.join(' | ')}</p><div className="contact-pill">{chapter.highlight} · Start Free Today</div><p className="credit-line">{CREDIT.line}</p></div>
  </section>;
}

function buildTimeline(sceneRefs: RefMap, bulletRefs: RefMap, timeline: FilmData['timeline']) {
  const master = gsap.timeline({ paused: true, defaults: { ease: FILM.motion.enterEase } });
  const scenes = timeline.chapters;
  scenes.forEach((chapter) => {
    const scene = sceneRefs[chapter.id];
    if (!scene) return;
    const chapterStart = chapter.start ?? 0;
    const chapterEnd = chapter.end ?? chapterStart;
    master.set(scene, { autoAlpha: 0 }, 0);
    master.set(scene, { autoAlpha: 1 }, chapterStart);
    master.set(scene, { autoAlpha: 0 }, chapterEnd);
    const headline = scene.querySelector('h1, h2');
    if (headline) master.fromTo(headline, { y: FILM.motion.offset, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: FILM.motion.lg }, chapterStart);
    if (chapter.id === '01') {
      const callout = scene.querySelector('.intro-callout');
      if (callout) master.fromTo(callout, { scale: FILM.motion.headlineScale, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: FILM.motion.md }, chapterStart + 4);
    } else if (chapter.id !== 'outro') {
      const browser = scene.querySelector('.browser-frame');
      if (browser) master.fromTo(browser, { scale: FILM.motion.browserScale }, { scale: 1, duration: FILM.motion.lg }, chapterStart);
      chapter.bullets.forEach((_, index) => {
        const bullet = bulletRefs[`${chapter.id}.${index}`];
        if (!bullet) return;
        const beat = chapter.beats?.[Math.min(index, (chapter.beats?.length || 1) - 1)];
        const at = chapterStart + (beat?.start ?? ((chapterEnd - chapterStart) * (index + 1)) / (chapter.bullets.length + 1));
        master.fromTo(bullet, { x: -FILM.motion.offset, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: FILM.motion.md }, at);
      });
      const highlight = scene.querySelector('.highlight-card');
      if (highlight) master.fromTo(highlight, { y: FILM.motion.offset, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: FILM.motion.md }, Math.max(chapterStart, chapterEnd - 2.3));
    }
    if (chapter.id === 'outro') {
      master.fromTo(scene.querySelector('.outro-center'), { y: FILM.motion.offset, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: FILM.motion.lg }, chapterStart);
    }
  });
  return master;
}

export function FilmApp() {
  const sceneRefs = useRef<RefMap>({});
  const bulletRefs = useRef<RefMap>({});
  const masterRef = useRef<gsap.core.Timeline | null>(null);
  const timeline = data.timeline;
  const chapters = useMemo(() => timeline.chapters, [timeline]);
  useEffect(() => {
    const master = buildTimeline(sceneRefs.current, bulletRefs.current, timeline);
    masterRef.current = master;
    const setVideoTime = async (seconds: number) => {
      await Promise.all(chapters.map((chapter) => {
        const video = sceneRefs.current[chapter.id]?.querySelector('video') as HTMLVideoElement | null;
        if (!video) return Promise.resolve();
        const local = Math.max(0, Math.min(seconds - (chapter.start ?? 0), Math.max(0, (chapter.end ?? 0) - (chapter.start ?? 0))));
        if (!Number.isFinite(local) || Math.abs(video.currentTime - local) <= 0.02) return Promise.resolve();
        return new Promise<void>((resolve) => {
          let settled = false;
          const done = () => { if (settled) return; settled = true; video.removeEventListener('seeked', done); resolve(); };
          video.addEventListener('seeked', done, { once: true });
          window.setTimeout(done, 120);
          try { video.currentTime = local; } catch { done(); }
        });
      }));
    };
    const api = {
      duration: timeline.duration,
      async seek(seconds: number) { const value = Math.max(0, Math.min(timeline.duration, seconds)); master.seek(value, false); await setVideoTime(value); return value; },
      getTime() { return master.time(); },
    };
    (window as Window & { __film?: typeof api; __filmReady?: boolean }).__film = api;
    (window as Window & { __filmReady?: boolean }).__filmReady = true;
    void api.seek(0);
    return () => { master.kill(); masterRef.current = null; };
  }, [chapters, timeline]);
  return <div className="film-stage" data-film-duration={timeline.duration}>
    {chapters.map((chapter) => {
      const ref = (element: HTMLElement | null) => { sceneRefs.current[chapter.id] = element; };
      if (chapter.id === '01') return <div key={chapter.id} ref={ref}><IntroScene chapter={chapter} callout={data.introCallout} /></div>;
      if (chapter.id === 'outro') return <div key={chapter.id} ref={ref}><OutroScene chapter={chapter} /></div>;
      return <div key={chapter.id} ref={ref}><FeatureScene chapter={chapter} setBulletRef={(index, element) => { bulletRefs.current[`${chapter.id}.${index}`] = element; }} /></div>;
    })}
    <Badge />
  </div>;
}
