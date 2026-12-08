/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const FILM = path.resolve(import.meta.dirname);
const DIST = path.join(FILM, 'dist');
const AUDIO = path.join(FILM, 'audio');
const GENERATED = path.join(FILM, 'generated');
const scriptPath = path.join(FILM, 'script.json');
const audioOrder = ['01', '02', '03', '04', '05', '06', '07', '08', 'outro'];
const CHAPTER_GAP = 0.5;
const stableAsrPath = path.join(AUDIO, 'voice_asr_word.json');

const exactHeadlines = {
  '02': "Verify ownership in a minute",
  '03': "See your app the way visitors can",
  '04': "Find secrets in your JavaScript",
  '05': "Check your Supabase access rules",
  '06': "Catch pages that only hide a button",
  '07': "A fix prompt for your builder",
  '08': "Monitors, alerts and an honest badge",
};

const introCalloutPathCandidates = [
  path.join(FILM, 'intro-report.json'),
  path.join(FILM, 'capture', 'intro-report.json'),
];

function mkdir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function write(file, content) { mkdir(path.dirname(file)); fs.writeFileSync(file, content); }
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function esc(value) { return String(value).replace(/[&<>\"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
function vttTime(seconds) {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
function levenshtein(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const next = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = next;
    }
  }
  return row[b.length];
}
function splitSentences(text) {
  return text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((part) => part.trim()).filter(Boolean) ?? [text];
}
const numberWords = new Map([
  ['zero', '0'], ['one', '1'], ['two', '2'], ['three', '3'], ['four', '4'],
  ['five', '5'], ['six', '6'], ['seven', '7'], ['eight', '8'], ['nine', '9'],
]);
const asrNormalizationRules = {
  brand: { canonical: 'Ko-tay', aliases: ['kote', 'kotei', 'kotay', 'codet'] },
  properNames: { canonical: ['Ko-tay', 'Supabase', 'MyDesignNexus'], sourcePreserved: true },
  spelling: { equivalent: [['labelled', 'labeled']] },
  phoneNumbers: { canonicalForm: 'digits-only comparison; retain each measured ASR group timestamp', sourcePreserved: true },
};
function wordTokens(text) { return String(text).match(/[+]?\d+|[A-Za-z]+(?:[-’'][A-Za-z]+)*/g) ?? []; }
function normalizeLexeme(text) {
  const value = String(text).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9+]/g, '');
  if (asrNormalizationRules.brand.aliases.includes(value)) return 'ko-tay';
  if (value === 'labelled') return 'labeled';
  return value;
}
function numberDigits(token) {
  const value = String(token).toLowerCase().replace(/[’']/g, '');
  if (/^\+?\d+$/.test(value)) return value.replace(/^\+/, '');
  return numberWords.get(value) ?? null;
}
function expectedUnits(text) {
  const tokens = wordTokens(text);
  const units = [];
  for (let index = 0; index < tokens.length;) {
    if (tokens[index].toLowerCase() === 'plus' && numberDigits(tokens[index + 1])) {
      const raw = [tokens[index]]; let digits = ''; index += 1;
      while (index < tokens.length && numberDigits(tokens[index])) { raw.push(tokens[index]); digits += numberDigits(tokens[index]); index += 1; }
      units.push({ key: `number:${digits}`, raw: raw.join(' '), expectedTokens: raw });
      continue;
    }
    units.push({ key: normalizeLexeme(tokens[index]), raw: tokens[index], expectedTokens: [tokens[index]] });
    index += 1;
  }
  return units;
}
function actualUnits(words) {
  const units = [];
  for (let index = 0; index < words.length;) {
    if (index + 2 < words.length && normalizeLexeme(words[index].text) === 'my' && normalizeLexeme(words[index + 1].text) === 'design' && normalizeLexeme(words[index + 2].text) === 'nexus') {
      units.push({ key: 'mydesignnexus', raw: words.slice(index, index + 3).map((word) => word.text).join(' '), wordIndexes: [index, index + 1, index + 2] });
      index += 3;
      continue;
    }
    const firstDigits = numberDigits(words[index].text);
    if (firstDigits !== null && /\d/.test(words[index].text)) {
      const rawWords = [index]; let digits = firstDigits; index += 1;
      while (index < words.length && numberDigits(words[index].text) !== null && /\d/.test(words[index].text)) {
        rawWords.push(index); digits += numberDigits(words[index].text); index += 1;
      }
      units.push({ key: `number:${digits}`, raw: rawWords.map((item) => words[item].text).join(' '), wordIndexes: rawWords });
      continue;
    }
    units.push({ key: normalizeLexeme(words[index].text), raw: words[index].text, wordIndexes: [index] });
    index += 1;
  }
  return units;
}
function alignUnits(expected, actual) {
  const dp = Array.from({ length: expected.length + 1 }, () => Array(actual.length + 1).fill(0));
  for (let i = 0; i <= expected.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= actual.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= expected.length; i += 1) {
    for (let j = 1; j <= actual.length; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (expected[i - 1].key === actual[j - 1].key ? 0 : 1),
      );
    }
  }
  const operations = [];
  let i = expected.length; let j = actual.length;
  while (i || j) {
    if (i && j && dp[i][j] === dp[i - 1][j - 1] + (expected[i - 1].key === actual[j - 1].key ? 0 : 1)) {
      operations.unshift({ expected: i - 1, actual: j - 1, kind: expected[i - 1].key === actual[j - 1].key ? 'match' : 'substitute' }); i -= 1; j -= 1;
    } else if (i && dp[i][j] === dp[i - 1][j] + 1) {
      operations.unshift({ expected: i - 1, actual: null, kind: 'missing' }); i -= 1;
    } else {
      operations.unshift({ expected: null, actual: j - 1, kind: 'unexpected' }); j -= 1;
    }
  }
  return { distance: dp[expected.length][actual.length], operations };
}
function latestFinalMixAsr() {
  if (fs.existsSync(stableAsrPath)) return stableAsrPath;
  const files = fs.readdirSync(AUDIO)
    .filter((name) => /^voice_transcription_\d{8}_\d{6}\.json$/.test(name))
    .sort();
  return files.length ? path.join(AUDIO, files.at(-1)) : null;
}
function normalizedAudioPath(id) { return path.join(GENERATED, 'audio', `${id}-48k.wav`); }
function audioDuration(file) {
  try {
    return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' }).trim());
  } catch {
    return 0;
  }
}
function loadCallout() {
  for (const candidate of introCalloutPathCandidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const report = readJson(candidate);
      const count = Number(report.criticalCount);
      if (Number.isFinite(count) && count >= 0) {
        return { title: `${count} critical issues found`, subtitle: 'Each with a one-click fix', source: candidate };
      }
      if (report.issueCount || report.phrase) {
        return { title: String(report.phrase || 'Issues found'), subtitle: 'Each with a practical next step', source: candidate };
      }
    } catch { /* keep the truthful fallback below */ }
  }
  return { title: 'Issues found', subtitle: 'Each with a practical next step', source: 'not captured yet' };
}

function prepareTimeline() {
  const source = readJson(scriptPath);
  const asrPath = latestFinalMixAsr();
  if (!asrPath) throw new Error(`Missing final-mix word transcript. Run manus-speech-to-text ${path.relative(ROOT, path.join(AUDIO, 'voice.wav'))} -g word once and retain its structured JSON.`);
  const asr = readJson(asrPath);
  if (!Array.isArray(asr.words) || !asr.words.length) throw new Error(`Final-mix ASR has no word timestamps: ${asrPath}`);
  const warnings = [];
  const normalizationFindings = [];
  let cursor = 0;
  const chapters = source.chapters.map((raw, index) => {
    const id = raw.id;
    const wav = normalizedAudioPath(id);
    const duration = audioDuration(wav) || audioDuration(path.join(AUDIO, `${id}.wav`));
    if (!duration) throw new Error(`${id}: missing or unreadable normalized audio ${wav}`);
    if (!fs.existsSync(wav)) warnings.push(`${id}: normalized audio missing; source WAV duration used for offset calculation`);
    const sourceOffset = cursor;
    const chapterWords = asr.words.filter((word) => Number(word.start) >= sourceOffset - 0.06 && Number(word.start) < sourceOffset + duration + 0.06);
    if (!chapterWords.length) throw new Error(`${id}: no measured words overlap source offset ${sourceOffset.toFixed(6)}s`);
    const sentences = splitSentences(raw.narration);
    const expected = [];
    sentences.forEach((text, beatIndex) => expectedUnits(text).forEach((unit) => expected.push({ ...unit, beatIndex })));
    const actual = actualUnits(chapterWords);
    const alignment = alignUnits(expected, actual);
    const mappedActual = new Map();
    const beatWordIndexes = sentences.map(() => new Set());
    const chapterFindings = [];
    for (const operation of alignment.operations) {
      if (operation.expected !== null && operation.actual !== null) {
        const expectedUnit = expected[operation.expected];
        const actualUnit = actual[operation.actual];
        mappedActual.set(operation.expected, operation.actual);
        actualUnit.wordIndexes.forEach((wordIndex) => beatWordIndexes[expectedUnit.beatIndex].add(wordIndex));
        if (operation.kind !== 'match') chapterFindings.push({ kind: operation.kind, expected: expectedUnit.raw, actual: actualUnit.raw });
      } else if (operation.expected !== null) {
        chapterFindings.push({ kind: 'missing', expected: expected[operation.expected].raw, actual: null });
      } else if (operation.actual !== null) {
        chapterFindings.push({ kind: 'unexpected', expected: null, actual: actual[operation.actual].raw });
      }
    }
    const wer = alignment.distance / Math.max(1, expected.length);
    if (chapterFindings.length) normalizationFindings.push({ chapter: id, wer, findings: chapterFindings });
    if (chapterFindings.length) warnings.push(`${id}: ASR/script mismatch (${chapterFindings.map((finding) => `${finding.expected ?? '—'} vs ${finding.actual ?? '—'}`).join('; ')})`);
    if (wer > 0.05) warnings.push(`${id}: ASR/script divergence ${(wer * 100).toFixed(1)}% (${asrPath})`);
    const beats = sentences.map((text, beatIndex) => {
      const wordIndexes = [...beatWordIndexes[beatIndex]].sort((a, b) => a - b);
      if (!wordIndexes.length) throw new Error(`${id}.${String(beatIndex + 1).padStart(2, '0')}: no measured words mapped; refusing to interpolate timing`);
      const words = wordIndexes.map((wordIndex) => {
        const measured = chapterWords[wordIndex];
        const canonical = normalizeLexeme(measured.text) === 'ko-tay' ? 'Ko-tay' : measured.text;
        return {
          text: canonical,
          sourceText: measured.text,
          start: Number(measured.start) - sourceOffset,
          end: Number(measured.end) - sourceOffset,
          measured: true,
        };
      });
      return {
        id: `${id}.${String(beatIndex + 1).padStart(2, '0')}`,
        text,
        start: words[0].start,
        end: words.at(-1).end,
        words,
      };
    });
    const start = cursor;
    const end = start + duration;
    cursor = end + (index < source.chapters.length - 1 ? CHAPTER_GAP : 0);
    const isFeature = id !== '01' && id !== 'outro';
    return {
      ...raw,
      headline: exactHeadlines[id] || raw.headline,
      beats,
      start,
      end,
      sourceOffset,
      sourceDuration: duration,
      measuredAsr: {
        path: path.relative(FILM, asrPath),
        text: chapterWords.map((word) => word.text).join(' '),
        wer,
        findings: chapterFindings,
      },
      screenClip: isFeature ? `clips/${id}.mp4` : null,
    };
  });
  const timeline = {
    fps: 30,
    width: 1920,
    height: 1080,
    duration: chapters.at(-1)?.end ?? 0,
    chapterGap: CHAPTER_GAP,
    chapters,
    wordsAreApproximate: false,
    wordTimingSource: path.relative(FILM, asrPath),
    wordTimingGranularity: 'word',
    warnings,
  };
  write(path.join(FILM, 'timeline.json'), `${JSON.stringify(timeline, null, 2)}\n`);
  write(path.join(FILM, 'generated', 'timeline.json'), `${JSON.stringify(timeline, null, 2)}\n`);
  write(path.join(FILM, 'asr-normalization.json'), `${JSON.stringify({ source: path.relative(FILM, asrPath), duration: asr.duration, language: asr.language, rules: asrNormalizationRules, chapters: normalizationFindings }, null, 2)}\n`);
  writeCaptions(timeline);
  writeTranscript(timeline);
  writeMedia(timeline);
  write(path.join(FILM, 'intro-callout.json'), `${JSON.stringify(loadCallout(), null, 2)}\n`);
  return timeline;
}

function writeCaptions(timeline) {
  const cues = ['WEBVTT', ''];
  for (const chapter of timeline.chapters) {
    for (const beat of chapter.beats || []) {
      cues.push(`${beat.id}`);
      cues.push(`${vttTime(chapter.start + beat.start)} --> ${vttTime(chapter.start + beat.end)}`);
      cues.push(beat.text);
      cues.push('');
    }
  }
  write(path.join(FILM, 'captions.en.vtt'), `${cues.join('\n')}\n`);
  const chapters = ['WEBVTT', ''];
  for (const chapter of timeline.chapters) {
    const title = chapter.id === '01' ? 'Introduction' : chapter.id === 'outro' ? 'Contact outro' : `${chapter.id} / 08 · ${chapter.headline}`;
    chapters.push(`${chapter.id}`);
    chapters.push(`${vttTime(chapter.start)} --> ${vttTime(chapter.end)}`);
    chapters.push(title);
    chapters.push('');
  }
  write(path.join(FILM, 'chapters.vtt'), `${chapters.join('\n')}\n`);
}

function writeTranscript(timeline) {
  const lines = ['<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->', '# Kote product film transcript', '', `Measured duration: ${timeline.duration.toFixed(2)} seconds`, '', `Word timestamps are measured from the whole-film word-level ASR at [${timeline.wordTimingSource}].`, 'Normalization is transparent: Ko-tay brand aliases and MyDesignNexus proper-name grouping are canonicalized for comparison, labelled/labeled is equivalent, and phone numbers are compared as digits while retaining each source group timestamp.', ''];
  const unresolved = timeline.chapters.flatMap((chapter) => chapter.measuredAsr?.findings?.map((finding) => `${chapter.id}: expected “${finding.expected ?? '—'}”, ASR “${finding.actual ?? '—'}”`) ?? []);
  if (unresolved.length) lines.push(`Unresolved ASR/script differences (no timing invented): ${unresolved.join('; ')}`, '');
  for (const chapter of timeline.chapters) {
    lines.push(`## ${chapter.id === '01' ? 'Introduction' : chapter.id === 'outro' ? 'Contact outro' : `${chapter.id} / 08 · ${chapter.headline}`}`);
    lines.push(`_${vttTime(chapter.start)}–${vttTime(chapter.end)}_`);
    lines.push('');
    lines.push(chapter.narration);
    lines.push('');
  }
  write(path.join(FILM, 'transcript.md'), `${lines.join('\n')}\n`);
}

function writeMedia(timeline) {
  const product = {
    kind: 'product',
    mp4: null,
    mp4720: null,
    webm: null,
    poster: null,
    captions: 'captions.en.vtt',
    chapterTrack: 'chapters.vtt',
    duration: timeline.duration,
    chapters: timeline.chapters.map((chapter) => ({
      title: chapter.id === '01' ? 'Introduction' : chapter.id === 'outro' ? 'Contact outro' : `${chapter.id} / 08 · ${chapter.headline}`,
      start: chapter.start,
    })),
    transcript: 'transcript.md',
    clips: timeline.chapters.filter((chapter) => chapter.id !== '01' && chapter.id !== 'outro').map((chapter) => ({ title: `${chapter.id} / 08 · ${chapter.headline}`, mp4: null })),
  };
  write(path.join(FILM, 'media.json'), `${JSON.stringify({ status: 'PREPARED_NOT_RENDERED', videos: [product], note: 'Fill stable uploaded paths only after the audit-gated full render passes QA.' }, null, 2)}\n`);
}

function prepareCoverage() {
  const coverage = path.join(FILM, 'coverage.md');
  if (!fs.existsSync(coverage)) {
    write(coverage, '<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->\n# Film coverage\n\nThis matrix is intentionally explicit. Status remains **PENDING AUDIT** until the parent agent completes Sections 15 and 16.\n\n| Feature area | Film location | Evidence required | Status |\n| --- | --- | --- | --- |\n| Ownership verification | 02 / 08 headline, bullets, clip | Live VerifyWizard route | PENDING AUDIT |\n| Read-only scan phases | 03 / 08 headline, bullets, clip | Live scan route | PENDING AUDIT |\n| Request log | 03 / 08 narration and clip | What we sent route | PENDING AUDIT |\n| Secret detection and redaction | 04 / 08 headline, clip | Source-mapped finding | PENDING AUDIT |\n| Supabase access and policy lints | 05 / 08 headline, clip | DB finding route and audit evidence | PENDING AUDIT |\n| Two-account check | 06 / 08 narration and clip | Actual consent/result state | PENDING AUDIT |\n| Builder-specific fixes | 07 / 08 headline, clip | FixTabs route | PENDING AUDIT |\n| Recheck and fixed state | 07 / 08 narration and clip | Actual recheck evidence | PENDING AUDIT |\n| Monitors and alerts | 08 / 08 headline, clip | Monitors route | PENDING AUDIT |\n| Honest status badge | 08 / 08 highlight, clip | Badge state and dated status | PENDING AUDIT |\n| Client read-only sharing | 08 / 08 bullet, clip | Share-link/client evidence | PENDING AUDIT |\n| Credit, watermark, WhatsApp | Every scene and outro | Frame sample/OCR | PENDING AUDIT |\n');
  }
  const text = fs.readFileSync(coverage, 'utf8');
  const required = ['Ownership verification', 'Read-only scan phases', 'Request log', 'Secret detection and redaction', 'Supabase access and policy lints', 'Two-account check', 'Builder-specific fixes', 'Recheck and fixed state', 'Monitors and alerts', 'Honest status badge', 'Client read-only sharing'];
  const missing = required.filter((label) => !text.includes(label));
  if (missing.length) throw new Error(`film/coverage.md missing rows: ${missing.join(', ')}`);
}

async function bundle() {
  const esbuild = await import('esbuild');
  mkdir(DIST);
  const fontRoot = path.join(ROOT, 'node_modules/.pnpm');
  const geist = path.join(fontRoot, '@fontsource-variable+geist@5.3.0/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2');
  const mono = path.join(fontRoot, '@fontsource-variable+geist-mono@5.3.0/node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2');
  mkdir(path.join(FILM, 'fonts'));
  mkdir(path.join(DIST, 'fonts'));
  if (fs.existsSync(geist)) {
    fs.copyFileSync(geist, path.join(FILM, 'fonts/geist-latin-wght-normal.woff2'));
    fs.copyFileSync(geist, path.join(DIST, 'fonts/geist-latin-wght-normal.woff2'));
  }
  if (fs.existsSync(mono)) {
    fs.copyFileSync(mono, path.join(FILM, 'fonts/geist-mono-latin-wght-normal.woff2'));
    fs.copyFileSync(mono, path.join(DIST, 'fonts/geist-mono-latin-wght-normal.woff2'));
  }
  fs.copyFileSync(path.join(FILM, 'captions.en.vtt'), path.join(DIST, 'captions.en.vtt'));
  fs.copyFileSync(path.join(FILM, 'chapters.vtt'), path.join(DIST, 'chapters.vtt'));
  fs.copyFileSync(path.join(FILM, 'timeline.json'), path.join(DIST, 'timeline.json'));
  const result = await esbuild.build({
    entryPoints: [path.join(FILM, 'src/main.tsx')],
    outfile: path.join(DIST, 'film.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    sourcemap: false,
    legalComments: 'eof',
    loader: { '.tsx': 'tsx', '.ts': 'ts', '.woff2': 'file' },
    assetNames: 'fonts/[name]-[hash]',
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  });
  if (!result) throw new Error('Film bundle failed');
  const data = {
    timeline: readJson(path.join(FILM, 'timeline.json')),
    introCallout: loadCallout(),
    clipBase: '/clips/',
    media: { voice: 'audio/voice.wav', mix: 'audio/mix.wav', music: 'audio/pad.wav' },
  };
  const html = `<!--\n * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/\n * mydesignnexus\n -->
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=1920,height=1080,initial-scale=1"><meta name="author" content="mydesignnexus"><title>Kote product film</title><style>html,body{margin:0;background:#101214;overflow:hidden}#root{width:1920px;height:1080px}</style><link rel="stylesheet" href="/film.css"></head><body><div id="root"></div><script>window.__FILM_DATA__=${JSON.stringify(data)};</script><script src="/film.js"></script></body></html>`;
  write(path.join(DIST, 'index.html'), html);
  write(path.join(FILM, 'manifest.json'), `${JSON.stringify({ preparedAt: new Date().toISOString(), timeline: 'timeline.json', captions: 'captions.en.vtt', chapters: 'chapters.vtt', transcript: 'transcript.md', warnings: data.timeline.warnings, render: 'PAUSED_UNTIL_AUDIT_READY' }, null, 2)}\n`);
}

function assertNoFullRender() {
  if (process.env.KOTE_FILM_AUDIT_PASSED !== '1' || !fs.existsSync(path.join(FILM, 'AUDIT_READY'))) {
    throw new Error('Full film render is paused. Parent must create film/AUDIT_READY and set KOTE_FILM_AUDIT_PASSED=1 after Sections 15 and 16 audits.');
  }
}

async function main() {
  const command = process.argv[2] || 'prepare';
  if (command === 'render') {
    assertNoFullRender();
    await import('./render.mjs');
    return;
  }
  if (command === 'capture') {
    await import('./capture.mjs');
    return;
  }
  const timeline = prepareTimeline();
  prepareCoverage();
  await bundle();
  console.log(JSON.stringify({ prepared: true, duration: timeline.duration, warnings: timeline.warnings, render: 'paused' }, null, 2));
}

main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
