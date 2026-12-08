<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Kote product film workspace

This directory contains the reusable React/GSAP renderer and deterministic media pipeline for the Section 13 product film. The source uses local Geist and Geist Mono files, exact 1920 × 1080 geometry, a paused GSAP master timeline, real route recordings, and FFmpeg export.

## Current status

Preparation is complete; full capture/render is intentionally paused until the parent agent confirms Sections 15 and 16 audits. Do not claim a finished film or passing sync report from this workspace yet. The supplied `audio/voice.wav` has a retained whole-film Manus word transcript at `audio/voice_transcription_20261204_081424.json`; `build.mjs prepare` now carries its measured source offsets into chapters and beats and refuses to invent fallback word timestamps. ASR/script divergence findings remain explicit in `asr-normalization.json`.

## Commands

From `/home/ubuntu/koteapp`:

```bash
node film/build.mjs prepare
node film/capture.mjs                 # only after the app is ready on localhost:3000
node film/audio.mjs                   # resample narration, synthesize the original pad, mix to target
KOTE_FILM_AUDIT_PASSED=1 node film/build.mjs render
```

The render command also requires an explicit `film/AUDIT_READY` file. This deliberate gate prevents accidental publication before the UI and feature audits. The capture script logs the real route, anchor visibility, login context, recording method, and any fallback to Playwright `recordVideo`; it does not invent screen UI or click unknown controls.

## Capture

The default live account is `owner@pixelkatte.demo` with `Demo@12345`, and the default base URL is `http://127.0.0.1:3000`. Override with `KOTE_BASE_URL`, `KOTE_DEMO_EMAIL`, and `KOTE_DEMO_PASSWORD`. Capture uses a 1440 × 934 browser viewport, attempts X11 availability detection, and truthfully records Playwright `recordVideo` when `x11grab`/`DISPLAY` is unavailable. It extracts the intro critical count from the live `/app` DOM; if no count is present, the renderer says `Issues found`, never a hard-coded number.

## Audio

`audio.mjs` keeps the supplied WAV files as source, resamples to 48 kHz mono with `atempo=1.0`, adds 0.5-second chapter gaps, synthesizes a deterministic soft pad in PCM code, and applies FFmpeg `loudnorm` with a target of −16.5 LUFS and ≤ −1.5 dBTP. The final script should be re-run after any narration replacement, including the regenerated `03.wav`.

## Deliverables produced after the gate

`output/kote-product-film-1080p.mp4`, `output/kote-product-film-720p.mp4`, `output/kote-product-film-1080p.webm`, seven `output/clips-02.mp4` through `output/clips-08.mp4` with a three-second mini outro, `output/poster.webp`, `output/captions.en.vtt`, `output/chapters.vtt`, `output/transcript.md`, and a render manifest. `media.json` is the parent-facing metadata shape; upload/stable file paths must be filled only after the final files are verified and persisted by the parent/backend agent.

## Provenance

Narration is Manus-generated audio supplied by the parent agent. No provider key is stored in this directory. The soft pad is original deterministic synthesis in `audio.mjs`. The renderer does not fabricate app screens: BrowserFrame content is sourced from `film/clips/*.mp4`, which must come from the live Kote app capture.

Design & developed by mydesignnexus — https://www.mydesignnexus.in/
