/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const roots = ['client/src', 'film/src'];
const violations = [];
const tokenFiles = new Set(['client/src/styles/tokens.css', 'film/src/tokens.css', 'film/tokens.ts']);
const filmExplicitColors = new Set(['#D8ECEA', '#E7E1D5', '#06454C']);
const sharedTokenText = await fs.readFile('client/src/styles/tokens.css', 'utf8');
const sharedColors = new Set(sharedTokenText.match(/#[\da-f]{3,8}\b/gi) || []);

function lineAt(source, index) {
  return source.slice(0, index).split('\n').length;
}

function add(file, source, rule, index, value) {
  violations.push({ file, line: lineAt(source, index), rule, value });
}

function allowedFilmColor(file, value) {
  return file === 'film/src/styles.css' && (sharedColors.has(value) || filmExplicitColors.has(value));
}

async function walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name).replaceAll(path.sep, '/');
    if (entry.isDirectory()) await walk(file);
    else if (/\.(tsx?|css)$/.test(file) && !tokenFiles.has(file)) {
      const source = await fs.readFile(file, 'utf8');
      for (const match of source.matchAll(/#[\da-f]{3,8}\b|rgba?\(\s*\d[^)]*\)/gi)) {
        const value = match[0];
        if (!allowedFilmColor(file, value)) add(file, source, 'colour literal; use an authoritative token', match.index, value);
      }
      for (const match of source.matchAll(/\b(?:w|h|p|m|gap|text|bg|rounded|shadow|max-w|max-h|min-w|min-h)-\[([^\]]+)\]/g)) {
        const value = match[0];
        const body = match[1];
        if (!body.includes('var(--')) add(file, source, 'Tailwind arbitrary scale; use an authoritative token or scale', match.index, value);
      }
      for (const match of source.matchAll(/font-size\s*:\s*\d+(?:\.\d+)?px/gi)) {
        add(file, source, 'pixel font size; use a token', match.index, match[0]);
      }
      if (file === 'film/src/scenes.tsx') {
        for (const match of source.matchAll(/\bduration\s*:\s*\d+(?:\.\d+)?\b/g)) add(file, source, 'GSAP duration literal; use FILM.motion', match.index, match[0]);
        for (const match of source.matchAll(/\b(?:x|y|scale)\s*:\s*-?\d+(?:\.\d+)?\b/g)) {
          if (!/\b(?:x|y|scale)\s*:\s*(?:0|1)\b/.test(match[0])) add(file, source, 'GSAP transform literal; use FILM.motion', match.index, match[0]);
        }
      }
    }
  }
}

for (const root of roots) await walk(root);
await fs.mkdir('audit', { recursive: true });
await fs.writeFile('audit/design-lint.json', JSON.stringify({ violations }, null, 2) + '\n');
console.log(`${violations.length} design violations; details: audit/design-lint.json`);
process.exitCode = violations.length ? 1 : 0;
