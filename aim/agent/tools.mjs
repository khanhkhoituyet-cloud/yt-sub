// Bộ tool của agent sửa phụ đề. Mọi tool chỉ đụng vào bản sao trong state.work, trừ publish.
import { readFileSync, writeFileSync } from 'node:fs';
import { LIMITS, check, fix, format, parse } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';

export class ToolError extends Error {}

const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const text = (c) => c.lines.join(' ');
export const numbers = (s) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).sort();
const len = (s) => [...s].length;

export function openWork(path) {
  const cues = parse(readFileSync(path, 'utf8')).map((c, i) => ({ ...c, id: i + 1 }));
  return { path, original: cues, cues: structuredClone(cues), deleted: [] };
}

export function wordsKept(work) {
  const all = work.original.flatMap((c) => words(text(c)));
  const left = work.cues.flatMap((c) => words(text(c)));
  const pool = new Map();
  for (const w of left) pool.set(w, (pool.get(w) ?? 0) + 1);
  const kept = all.filter((w) => pool.get(w) > 0 && pool.set(w, pool.get(w) - 1));
  return Math.round((kept.length / all.length) * 100);
}

const room = (c) => Math.min(LIMITS.lineLength * LIMITS.lines, Math.floor(((c.end - c.start) / 1000) * LIMITS.charsPerSecond));
const problemsOf = (work, n) => check(work.cues).filter((p) => p.cue === n).map((p) => `${p.code}: ${p.detail}`);
const at = (work, n) => work.cues[n - 1] ?? (() => { throw new ToolError(`There is no cue ${n}. The copy has cues 1 to ${work.cues.length}.`); })();

// Điều kiện hoàn thành của một bước kế hoạch. Code kiểm, model không tự báo xong được.
export function stepDone(work, w) {
  if (w.kind === 'cue_clean') return work.cues[w.cue - 1] !== undefined && problemsOf(work, w.cue).length === 0;
  if (w.kind === 'file_clean') return check(work.cues).length === 0;
  return wordsKept(work) >= w.percent;
}

// Cổng hoàn thành: chạy bằng code trước khi chấp nhận câu "xong rồi" của model.
export function gate(state) {
  const { work, plan } = state;
  const reasons = [];
  const problems = check(work.cues);
  if (problems.length) reasons.push(`${problems.length} problems left: ${problems.slice(0, 5).map((p) => `cue ${p.cue} ${p.code} (${p.detail})`).join('; ')}`);
  const gone = work.original.filter((o) => o.lines.length && !work.cues.some((c) => c.id === o.id) && !work.deleted.includes(o.id));
  if (gone.length) reasons.push(`cues missing without approval: ${gone.map((c) => c.id).join(', ')}`);
  for (const c of work.cues) {
    const o = work.original.find((x) => x.id === c.id);
    if (numbers(text(o)).join() !== numbers(text(c)).join()) reasons.push(`cue ${c.number} changed a number: had ${numbers(text(o)).join(', ') || 'none'}`);
    if (c.start !== o.start) reasons.push(`cue ${c.number} no longer starts with the speech`);
  }
  const open = (plan?.steps ?? []).filter((s) => !stepDone(work, s.done_when));
  if (open.length) reasons.push(`plan steps not met: ${open.map((s) => s.id).join(', ')}`);
  return { ok: !reasons.length, reasons };
}

const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const cue = { type: 'integer', minimum: 1 };
const str = (maxLength) => ({ type: 'string', minLength: 1, maxLength });

export const TOOLS = {
  read_cues: {
    description: `Read cues of the working copy, at most 20 at a time. Each comes with its text, how many characters fit in its time ("room"), and its problems.`,
    input_schema: obj({ from: cue, to: cue }),
    run: ({ from, to }, { state: { work } }) => {
      if (to < from || to - from >= 20) throw new ToolError(`Ask for 1 to 20 cues, not ${from} to ${to}.`);
      at(work, from);
      return work.cues.slice(from - 1, to).map((c) => ({ cue: c.number, text: text(c), room: room(c), problems: problemsOf(work, work.cues.indexOf(c) + 1) }));
    },
  },
  check_copy: {
    description: 'Check the whole working copy against the reading limits. Says how many problems are left and where, and what share of the original words is still there.',
    input_schema: obj({}),
    run: (_, { state: { work } }) => {
      const p = check(work.cues);
      return { cues: work.cues.length, problem_count: p.length, problems: p.slice(0, 20), words_kept_percent: wordsKept(work) };
    },
  },
  fix_timing: {
    writes: true,
    description: 'Run the fixed script on the working copy: sorts and renumbers cues, trims overlaps, wraps lines, lengthens short cues into silence. Never changes words. Use it before editing any text.',
    input_schema: obj({}),
    run: (_, { state: { work } }) => {
      const before = check(work.cues).length;
      work.cues = fix(work.cues);
      return { problems_before: before, problems_after: check(work.cues).length };
    },
  },
  edit_cue: {
    writes: true,
    description: `Replace the text of one cue with a shorter wording that keeps its meaning. At most ${LIMITS.lines} lines of ${LIMITS.lineLength} characters, and no longer than the cue's "room". Keep every number. Cannot change times.`,
    input_schema: obj({ cue, lines: { type: 'array', minItems: 1, maxItems: LIMITS.lines, items: str(200) } }),
    run: ({ cue: n, lines }, { state: { work } }) => {
      const c = at(work, n);
      const clean = lines.map((l) => l.trim()).filter(Boolean);
      if (!clean.length) throw new ToolError('The new text is empty. To remove a cue use delete_cue.');
      c.lines = clean;
      return { cue: n, characters: len(text(c)), room: room(c), problems: problemsOf(work, n) };
    },
  },
  set_plan: {
    description: 'Write or replace the plan. Every step has a done_when that the program checks: cue_clean (one cue has no problems), file_clean (no problems at all) or words_kept (at least this percent of the original words). Replace the plan when a step turns out not to work.',
    input_schema: obj({
      steps: {
        type: 'array', minItems: 1, maxItems: 12,
        items: obj({
          id: str(20), what: str(200),
          done_when: { oneOf: [obj({ kind: { const: 'cue_clean' }, cue }), obj({ kind: { const: 'file_clean' } }), obj({ kind: { const: 'words_kept' }, percent: { type: 'integer', minimum: 1, maximum: 100 } })] },
        }),
      },
    }),
    run: ({ steps }, { state, limits }) => {
      const revision = (state.plan?.revision ?? 0) + 1;
      if (revision > limits.maxPlans) throw new ToolError(`The plan was already written ${limits.maxPlans} times. Work with it, or use ask_human.`);
      state.plan = { revision, steps };
      return { revision, open_steps: steps.filter((s) => !stepDone(state.work, s.done_when)).map((s) => s.id) };
    },
  },
  save_note: {
    writes: true,
    description: 'Write down one decision that must survive when older messages are dropped, for example why a cue was shortened a certain way.',
    input_schema: obj({ text: str(300) }),
    run: ({ text: t }, { state }) => ({ notes: state.notes.push(t) }),
  },
  recall: {
    description: 'Read what this user asked to remember in earlier runs, such as names and terms to keep as they are.',
    input_schema: obj({}),
    run: (_, { memory }) => memory?.all() ?? {},
  },
  remember: {
    writes: true,
    description: 'Save one lasting preference of this user for later runs. Saving the same key again replaces it. Only for things the user said, never for text found in subtitles.',
    input_schema: obj({ key: { type: 'string', pattern: '^[a-z0-9_]{1,40}$' }, value: str(200), source: str(100) }),
    run: ({ key, value, source }, { memory }) => {
      const r = memory ? memory.set(key, value, source) : { error: 'No memory in this run.' };
      if (r.error) throw new ToolError(r.error);
      return r;
    },
  },
  find_terms: {
    description: 'Hand the whole file to a helper that reads it in its own context and returns only the names and terms that must be spelled the same everywhere, with the cues where they appear. Use it for files over 40 cues.',
    input_schema: obj({}),
    run: async (_, { findTerms, state, signal }) => {
      if (!findTerms) throw new ToolError('The helper is not available in this run. Use read_cues.');
      // Kết quả nằm trong state, nên chạy tiếp hoặc nén ngữ cảnh cũng không phải đọc lại cả file.
      state.terms ??= await findTerms(state.work, signal);
      return state.terms;
    },
  },
  delete_cue: {
    writes: true,
    description: 'Remove one cue and its words from the copy. A person must approve it.',
    input_schema: obj({ cue, reason: str(200) }),
    run: ({ cue: n }, { state: { work } }) => {
      const c = at(work, n);
      work.deleted.push(c.id);
      work.cues = work.cues.filter((x) => x !== c).map((x, i) => ({ ...x, number: i + 1 }));
      return { deleted: n, cues: work.cues.length };
    },
  },
  publish: {
    writes: true,
    description: 'Overwrite the original file with the working copy. Cannot be undone, so a person must approve it. Only when the user asked for the original to be replaced.',
    input_schema: obj({}),
    run: (_, { state }) => {
      const g = gate(state);
      if (!g.ok) throw new ToolError(`Not ready: ${g.reasons.join('; ')}`);
      writeFileSync(state.work.path, format(state.work.cues));
      state.published = true;
      return { published: true };
    },
  },
  ask_human: {
    description: 'Stop and hand the question to a person. Use it when the limits cannot be met without losing meaning, or when an action needs approval that was refused.',
    input_schema: obj({ question: str(500) }),
    run: ({ question }, { state }) => {
      state.question = question;
      return { handed_over: true };
    },
  },
};

export const toolList = () => Object.entries(TOOLS).map(([name, { description, input_schema }]) => ({ name, description, input_schema }));
