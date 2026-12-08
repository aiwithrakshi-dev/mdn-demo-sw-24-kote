/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const FILM = path.resolve(import.meta.dirname);
const DIST = path.join(FILM, 'dist');
const OUT = path.join(FILM, 'output');
const FRAME_DIR = path.join(FILM, 'generated', 'frames');
const timeline = JSON.parse(fs.readFileSync(path.join(FILM, 'timeline.json'), 'utf8'));
const metadata = ['-metadata', 'title=Kote product film', '-metadata', 'artist=mydesignnexus', '-metadata', 'comment=Design & developed by mydesignnexus — https://www.mydesignnexus.in/'];
const requiredClips = ['01', '02', '03', '04', '05', '06', '07', '08'];
function mkdir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function run(command, args, options = {}) { const result = spawnSync(command, args, { stdio: options.quiet ? 'ignore' : 'inherit', ...options }); if (result.status !== 0) throw new Error(`${command} failed (${result.status})`); }
function duration(file) { return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' }).trim()); }
function serve() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url || '/', 'http://127.0.0.1');
    const root = url.pathname.startsWith('/clips/') ? FILM : DIST;
    const file = path.resolve(root, `.${url.pathname}`);
    if (!file.startsWith(root)) { response.writeHead(403); response.end(); return; }
    const target = url.pathname === '/' ? path.join(DIST, 'index.html') : file;
    fs.createReadStream(target).on('error', () => { response.writeHead(404); response.end(); }).on('open', () => response.writeHead(200)).pipe(response);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}
async function captureFrames(page) {
  mkdir(FRAME_DIR);
  const ffmpeg = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-vcodec', 'png', '-r', String(timeline.fps), '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', path.join(OUT, 'raw-picture.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = Math.ceil(timeline.duration * timeline.fps);
  for (let frame = 0; frame < frames; frame += 1) {
    const seconds = frame / timeline.fps;
    await page.evaluate((time) => window.__film.seek(time), seconds);
    const png = await page.screenshot({ type: 'png' });
    if (!ffmpeg.stdin.write(png)) await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
    if (frame % 150 === 0) console.log(`frame ${frame}/${frames}`);
  }
  ffmpeg.stdin.end();
  await new Promise((resolve, reject) => { ffmpeg.once('close', (code) => code === 0 ? resolve() : reject(new Error(`frame encoder exited ${code}`))); });
}
function encodeOutputs() {
  const raw = path.join(OUT, 'raw-picture.mp4');
  const mix = path.join(FILM, 'audio', 'mix.wav');
  if (!fs.existsSync(mix)) throw new Error('Missing film/audio/mix.wav; run node film/audio.mjs first.');
  run('ffmpeg', ['-y', '-i', raw, '-i', mix, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-shortest', '-movflags', '+faststart', ...metadata, path.join(OUT, 'kote-product-film-1080p.mp4')]);
  run('ffmpeg', ['-y', '-i', path.join(OUT, 'kote-product-film-1080p.mp4'), '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-profile:v', 'high', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', ...metadata, path.join(OUT, 'kote-product-film-720p.mp4')]);
  run('ffmpeg', ['-y', '-i', path.join(OUT, 'kote-product-film-1080p.mp4'), '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', '-c:a', 'libopus', '-b:a', '128k', ...metadata, path.join(OUT, 'kote-product-film-1080p.webm')]);
  const outro = timeline.chapters.at(-1);
  for (const chapter of timeline.chapters.filter((item) => item.id !== '01' && item.id !== 'outro')) {
    const part = path.join(OUT, `chapter-${chapter.id}.mp4`);
    const mini = path.join(OUT, `minioutro-${chapter.id}.mp4`);
    const clip = path.join(OUT, `clips-${chapter.id}.mp4`);
    const length = chapter.end - chapter.start;
    run('ffmpeg', ['-y', '-ss', String(chapter.start), '-i', path.join(OUT, 'kote-product-film-1080p.mp4'), '-t', String(length), '-c', 'copy', part], { quiet: true });
    run('ffmpeg', ['-y', '-sseof', '-3', '-i', path.join(OUT, 'kote-product-film-1080p.mp4'), '-t', '3', '-c', 'copy', mini], { quiet: true });
    const list = path.join(OUT, `concat-${chapter.id}.txt`);
    fs.writeFileSync(list, `file '${part.replaceAll("'", "'\\''")}'\nfile '${mini.replaceAll("'", "'\\''")}'\n`);
    run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', ...metadata, clip], { quiet: true });
  }
  const posterTime = Math.min(4, timeline.chapters[0].end - 0.1);
  run('ffmpeg', ['-y', '-ss', String(posterTime), '-i', path.join(OUT, 'kote-product-film-1080p.mp4'), '-frames:v', '1', '-c:v', 'libwebp', '-quality', '92', path.join(OUT, 'poster.webp')], { quiet: true });
  fs.copyFileSync(path.join(FILM, 'captions.en.vtt'), path.join(OUT, 'captions.en.vtt'));
  fs.copyFileSync(path.join(FILM, 'chapters.vtt'), path.join(OUT, 'chapters.vtt'));
  fs.copyFileSync(path.join(FILM, 'transcript.md'), path.join(OUT, 'transcript.md'));
  const probes = ['kote-product-film-1080p.mp4', 'kote-product-film-720p.mp4', 'kote-product-film-1080p.webm'].map((file) => ({ file, duration: duration(path.join(OUT, file)) }));
  fs.writeFileSync(path.join(OUT, 'render-manifest.json'), `${JSON.stringify({ ...probes, duration: timeline.duration, fps: timeline.fps, renderedAt: new Date().toISOString(), status: 'rendered' }, null, 2)}\n`);
}
async function main() {
  if (process.env.KOTE_FILM_AUDIT_PASSED !== '1' || !fs.existsSync(path.join(FILM, 'AUDIT_READY'))) throw new Error('Full render is paused until Sections 15 and 16 audit completion is recorded in film/AUDIT_READY.');
  const missing = requiredClips.filter((id) => !fs.existsSync(path.join(FILM, 'clips', `${id}.mp4`)));
  if (missing.length) throw new Error(`Real route recordings missing: ${missing.join(', ')}. Run the capture script after the app is ready.`);
  mkdir(OUT);
  const { server, port } = await serve();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  try { await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__filmReady === true); await page.waitForTimeout(250); await captureFrames(page); } finally { await browser.close(); server.close(); }
  encodeOutputs();
}
main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
