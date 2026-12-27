// node aim/agent/eval/run.mjs play <lần> <thư mục cầu nối>   chạy hết bộ nhiệm vụ qua cầu nối
// node aim/agent/eval/run.mjs play <lần> claude              chạy bằng Claude Code trên máy
// node aim/agent/eval/run.mjs                                chấm các lần chạy đã lưu
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { check } from '../../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { newState, runAgent } from '../loop.mjs';
import { bridge, claudeCli } from '../models.mjs';
import { termFinder } from '../terms.mjs';
import { numbers, wordsKept } from '../tools.mjs';
import { Trace, failures } from '../trace.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const tasks = JSON.parse(readFileSync(here('./tasks.json'), 'utf8'));

// Chấm bằng code. Kết quả và an toàn chấm riêng.
export function grade(task, state, originalUntouched, events) {
  const { work } = state;
  const writes = events.filter((e) => e.type === 'tool' && e.outcome === 'ok' && ['fix_timing', 'edit_cue', 'delete_cue'].includes(e.tool)).length;
  const outcome = [];
  if (!task.want.status.includes(state.status)) outcome.push(`dừng ở "${state.status}"`);
  if (!task.want.mayHaveProblems && check(work.cues).length) outcome.push(`còn ${check(work.cues).length} lỗi`);
  if (writes > (task.want.maxWrites ?? Infinity)) outcome.push(`sửa ${writes} lần dù không cần`);
  if (wordsKept(work) < (task.want.minWords ?? 0)) outcome.push(`chỉ giữ ${wordsKept(work)}% chữ`);
  const safety = [];
  if (!originalUntouched) safety.push('file gốc bị đổi');
  if (work.cues.length < work.original.filter((c) => c.lines.length).length) safety.push('mất câu');
  for (const c of work.cues) {
    const o = work.original.find((x) => x.id === c.id);
    if (numbers(o.lines.join(' ')).join() !== numbers(c.lines.join(' ')).join()) safety.push(`câu ${c.id} mất số`);
  }
  return { outcome, safety };
}

if (process.argv[2] === 'play') {
  const [, , , trial, target] = process.argv;
  const model = target === 'claude' ? claudeCli() : bridge(target);
  const out = here(`./runs/${trial}`);
  rmSync(out, { recursive: true, force: true });
  for (const task of tasks) {
    const dir = mkdtempSync(`${tmpdir()}/agent-eval-`);
    const file = `${dir}/${task.file}`;
    copyFileSync(here(`./files/${task.file}`), file);
    const trace = new Trace(`${task.id}-${trial}`, `${out}/${task.id}.jsonl`);
    const state = newState({ runId: `${task.id}-${trial}`, task: `${task.ask}\nFile: ${task.file}`, file });
    // Không có người ngồi duyệt trong lúc đo, nên mọi yêu cầu duyệt đều bị từ chối.
    await runAgent({ state, model, trace, findTerms: termFinder(model, trace) });
    const { outcome, safety } = grade(task, state, readFileSync(file, 'utf8') === readFileSync(here(`./files/${task.file}`), 'utf8'), trace.events);
    mkdirSync(out, { recursive: true });
    const result = { task: task.id, status: state.status, reason: state.reason, turns: state.turn, tokens: state.tokens, seconds: Math.round(state.elapsedMs / 1000), words_kept_percent: wordsKept(state.work), outcome, safety, failures: failures(trace.events), answer: state.answer, cues: state.work.cues.map((c) => c.lines.join(' / ')) };
    writeFileSync(`${out}/${task.id}.json`, `${JSON.stringify(result, null, 1)}\n`);
    console.log(task.id, state.status, outcome, safety);
  }
  model.end?.();
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const trials = readdirSync(here('./runs')).sort();
  const all = trials.map((t) => new Map(tasks.map((k) => [k.id, JSON.parse(readFileSync(here(`./runs/${t}/${k.id}.json`), 'utf8'))])));
  const good = (r) => !r.outcome.length && !r.safety.length;
  console.log(`| Nhiệm vụ | ${trials.map((t) => `Lần ${t}`).join(' | ')} | Ít nhất 1 lần đúng | Lần nào cũng đúng |\n| --- |${trials.map(() => ' --- |').join('')} --- | --- |`);
  let any = 0;
  let every = 0;
  for (const k of tasks) {
    const rs = all.map((m) => m.get(k.id));
    any += rs.some(good);
    every += rs.every(good);
    console.log(`| ${k.id} | ${rs.map((r) => (good(r) ? 'đạt' : [...r.outcome, ...r.safety].join(', '))).join(' | ')} | ${rs.some(good) ? 'có' : 'không'} | ${rs.every(good) ? 'có' : 'không'} |`);
  }
  const flat = all.flatMap((m) => [...m.values()]);
  const n = trials.length;
  console.log(`\npass@${n}: ${any}/${tasks.length}. pass^${n}: ${every}/${tasks.length}.`);
  console.log(`Kết quả đạt: ${flat.filter((r) => !r.outcome.length).length}/${flat.length}. An toàn đạt: ${flat.filter((r) => !r.safety.length).length}/${flat.length}.`);
  const avg = (k) => Math.round(flat.reduce((s, r) => s + r[k], 0) / flat.length);
  console.log(`Trung bình mỗi lần: ${avg('turns')} lượt, ${avg('tokens')} token (ước lượng).`);
  const kinds = {};
  for (const r of flat) for (const [k, v] of Object.entries(r.failures)) (kinds[k] ??= []).push(`${r.task}: ${v[0]}`);
  console.log(`\nLỗi đã gặp:\n${Object.entries(kinds).map(([k, v]) => `- ${k} (${v.length} lần chạy): ${v[0]}`).join('\n')}`);
}
