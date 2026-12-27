#!/usr/bin/env node
// Usage: node check_srt.mjs <file.srt> [--fix]
// Exit codes: 0 no problems, 1 problems found, 2 file cannot be read or parsed.
// --fix writes <file>.fixed.srt and never touches the input file.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LIMITS = { lineLength: 42, lines: 2, minMs: 700, charsPerSecond: 20 };

const TIME = /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/;
const len = (s) => [...s].length;
const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = (ms) =>
  `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;

export function parse(source) {
  const blocks = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}(?=\d+\n)/);
  const cues = blocks.map((b) => b.trim()).filter(Boolean).map((block, n) => {
    const lines = block.split('\n');
    const number = /^\d+$/.test(lines[0].trim()) ? Number(lines.shift()) : null;
    const t = TIME.exec(lines.shift() ?? '');
    if (!t) throw new Error(`Block ${n + 1} has no valid time line: "${block.split('\n').slice(0, 2).join(' / ')}"`);
    const ms = (i) => ((Number(t[i]) * 60 + Number(t[i + 1])) * 60 + Number(t[i + 2])) * 1000 + Number(t[i + 3]);
    return { number, start: ms(1), end: ms(5), lines: lines.map((l) => l.trim()).filter(Boolean) };
  });
  if (!cues.length) throw new Error('The file has no cues');
  return cues;
}

export function check(cues) {
  const problems = [];
  cues.forEach((c, i) => {
    const add = (code, detail) => problems.push({ cue: i + 1, code, detail });
    const next = cues[i + 1];
    const chars = len(c.lines.join(' '));
    const ms = c.end - c.start;
    if (c.number !== i + 1) add('order', `numbered ${c.number ?? 'nothing'}, expected ${i + 1}`);
    if (next && next.start < c.start) add('order', 'starts after the next cue');
    if (ms <= 0) add('bad_time', 'ends before it starts');
    else {
      if (ms < LIMITS.minMs) add('too_short', `${ms} ms, needs ${LIMITS.minMs}`);
      const max = Math.floor((ms / 1000) * LIMITS.charsPerSecond);
      if (chars > max) add('too_fast', `${chars} characters in ${ms} ms, room for ${max}`);
    }
    if (next && next.start >= c.start && c.end > next.start) add('overlap', `${c.end - next.start} ms into the next cue`);
    if (!c.lines.length) add('empty', 'no text');
    if (c.lines.length > LIMITS.lines) add('too_long', `${c.lines.length} lines, at most ${LIMITS.lines}`);
    const longest = Math.max(0, ...c.lines.map(len));
    if (longest > LIMITS.lineLength) add('too_long', `line of ${longest} characters, at most ${LIMITS.lineLength}`);
  });
  return problems;
}

// Two lines, split at the space nearest the middle. null when the text cannot fit.
function wrap(text) {
  if (len(text) <= LIMITS.lineLength) return [text];
  const chars = [...text];
  const fits = chars
    .map((ch, i) => (ch === ' ' ? i : -1))
    .filter((i) => i > 0 && i <= LIMITS.lineLength && chars.length - i - 1 <= LIMITS.lineLength)
    .sort((a, b) => Math.abs(a - chars.length / 2) - Math.abs(b - chars.length / 2));
  return fits.length ? [chars.slice(0, fits[0]).join(''), chars.slice(fits[0] + 1).join('')] : null;
}

export function fix(cues) {
  const out = cues.filter((c) => c.lines.length).map((c) => ({ ...c })).sort((a, b) => a.start - b.start);
  out.forEach((c, i) => {
    const next = out[i + 1];
    c.number = i + 1;
    c.lines = wrap(c.lines.join(' ')) ?? c.lines;
    // Trim an overlap only when the start times differ, so no cue loses all its time.
    if (next && c.end > next.start && next.start > c.start) c.end = next.start;
    // Extend a cue into the silence after it, never past the next cue.
    const need = Math.max(LIMITS.minMs, Math.ceil((len(c.lines.join(' ')) / LIMITS.charsPerSecond) * 1000));
    if (c.end > c.start && c.end - c.start < need) c.end = Math.max(c.end, Math.min(c.start + need, next?.start ?? Infinity));
  });
  return out;
}

export const format = (cues) => cues.map((c) => `${c.number}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.lines.join('\n')}\n`).join('\n');

function print(name, cues, problems) {
  console.log(`${name}: ${cues.length} cues, ${problems.length} problems`);
  for (const p of problems) console.log(`  cue ${p.cue} ${p.code}: ${p.detail}`);
}

function main(args) {
  const file = args.find((a) => !a.startsWith('--'));
  const unknown = args.find((a) => a.startsWith('--') && a !== '--fix');
  if (!file || unknown) throw new Error(unknown ? `Unknown option ${unknown}` : 'Give the path of one .srt file');
  if (!file.endsWith('.srt')) throw new Error(`Not an .srt file: ${file}`);
  if (!existsSync(file)) throw new Error(`File not found: ${file}`);
  const cues = parse(readFileSync(file, 'utf8'));
  const problems = check(cues);
  print(file, cues, problems);
  if (!args.includes('--fix') || !problems.length) return problems.length ? 1 : 0;
  const target = file.replace(/(\.fixed)?\.srt$/, '.fixed.srt');
  if (target === file) throw new Error('This is already a .fixed.srt copy. Fix what is left by hand');
  if (existsSync(target)) throw new Error(`${target} already exists. Ask the user before replacing it`);
  const fixed = fix(cues);
  if (!fixed.length) throw new Error('No cue has any text, nothing to save');
  writeFileSync(target, format(fixed), { flag: 'wx' });
  const left = check(parse(readFileSync(target, 'utf8')));
  print(target, fixed, left);
  return left.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`ERROR ${e.message}`);
    process.exitCode = 2;
  }
}
