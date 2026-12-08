/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

const FILM = path.resolve(import.meta.dirname);
const AUDIO = path.join(FILM, 'audio');
const BUILD_AUDIO = path.join(FILM, 'generated', 'audio');
const ids = ['01', '02', '03', '04', '05', '06', '07', '08', 'outro'];
const GAP = 0.5;
const SAMPLE_RATE = 48000;
function mkdir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed with ${result.status}`);
}
function duration(file) { return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' }).trim()); }
function createSilence(file, seconds) { run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `anullsrc=r=${SAMPLE_RATE}:cl=mono`, '-t', String(seconds), '-c:a', 'pcm_s16le', file]); }
function createPad(file, seconds) {
  const frames = Math.ceil(seconds * SAMPLE_RATE);
  const data = Buffer.alloc(frames * 2);
  let seed = 314159;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 4294967296) * 2 - 1; };
  for (let i = 0; i < frames; i += 1) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 2);
    const release = Math.min(1, Math.max(0, (seconds - t) / 2));
    const env = attack * release;
    const slow = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.07 * t);
    const tone = Math.sin(2 * Math.PI * 146.83 * t) * 0.42 + Math.sin(2 * Math.PI * 220 * t) * 0.25 + Math.sin(2 * Math.PI * 293.66 * t) * 0.12;
    const shimmer = Math.sin(2 * Math.PI * 440 * t + Math.sin(t * 0.4) * 0.6) * 0.035;
    const sample = Math.max(-1, Math.min(1, (tone + shimmer + rand() * 0.004) * env * (0.14 + slow * 0.04)));
    data.writeInt16LE(Math.round(sample * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, data]));
}
function prepare() {
  mkdir(BUILD_AUDIO);
  const normalized = [];
  const durations = [];
  for (const id of ids) {
    const input = path.join(AUDIO, `${id}.wav`);
    if (!fs.existsSync(input)) throw new Error(`Missing narration: ${input}`);
    const output = path.join(BUILD_AUDIO, `${id}-48k.wav`);
    run('ffmpeg', ['-y', '-i', input, '-ar', String(SAMPLE_RATE), '-ac', '1', '-af', 'atempo=1.0', '-c:a', 'pcm_s16le', output]);
    normalized.push(output);
    durations.push(duration(output));
  }
  const silence = path.join(BUILD_AUDIO, 'gap-0.5.wav');
  createSilence(silence, GAP);
  const concatList = path.join(BUILD_AUDIO, 'voice-concat.txt');
  const lines = [];
  normalized.forEach((file, index) => { lines.push(`file '${file.replaceAll("'", "'\\''")}'`); if (index < normalized.length - 1) lines.push(`file '${silence.replaceAll("'", "'\\''")}'`); });
  fs.writeFileSync(concatList, `${lines.join('\n')}\n`);
  const voice = path.join(AUDIO, 'voice.wav');
  run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-ar', String(SAMPLE_RATE), '-ac', '1', '-c:a', 'pcm_s16le', voice]);
  const total = duration(voice);
  const pad = path.join(AUDIO, 'pad.wav');
  createPad(pad, total + 0.2);
  const mix = path.join(AUDIO, 'mix.wav');
  run('ffmpeg', ['-y', '-i', voice, '-i', pad, '-filter_complex', '[1:a]volume=0.12[bed];[0:a][bed]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,loudnorm=I=-16.5:TP=-1.65:LRA=7:print_format=summary', '-ar', String(SAMPLE_RATE), '-ac', '1', '-c:a', 'pcm_s16le', mix]);
  const manifest = { sampleRate: SAMPLE_RATE, chapterGap: GAP, sourceDurations: Object.fromEntries(ids.map((id, index) => [id, durations[index]])), voice, pad, mix, target: { integratedLufs: '-16.5', truePeakDbtp: '<=-1.5', bedUnderVoiceDb: '10-12', atempoMax: 1.0 } };
  fs.writeFileSync(path.join(FILM, 'audio-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify(manifest, null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) prepare();
