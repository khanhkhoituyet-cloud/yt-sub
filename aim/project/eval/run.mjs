// node aim/project/eval/run.mjs play <lần> <cầu nối|claude>
// node aim/project/eval/run.mjs    chấm các lần đã chạy, so với để agent làm hết (aim/agent/eval)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check, parse } from '../../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { bridge, claudeCli } from '../../agent/models.mjs';
import { numbers } from '../../agent/tools.mjs';
import { Trace } from '../../agent/trace.mjs';
import { Host } from '../../mcp/host.mjs';
import { Budget } from '../../orchestrator/ask.mjs';
import { review, start } from '../pipeline.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const files = readdirSync(here('./files')).sort().map((f) => f.replace('.srt', ''));
// Những ý phải còn trong file sau khi soát. Viết trước khi chạy.
const MUST = {
  unboxing: [/1\.290\.000/, /20\s?%/, /(không|chưa)[^.]*sạc nhanh/i, /22 tiếng/, /đừng mua/i, /(micro|mic)/i],
  hiking: [/3 lít/, /rẽ trái/i, /(đừng|không) rẽ phải|phải là vực|bên phải/i, /tiền mặt/i, /(không|đừng|chớ)[^.]*qua suối/i],
  cooking: [/300/, /500/, /kim chi/i],
};
const text = (cues) => cues.map((c) => c.lines.join(' ')).join('\n');

if (process.argv[2] === 'play') {
  const [, , , trial, target] = process.argv;
  const main = target === 'claude' ? claudeCli() : bridge(`${target}/main`);
  const judge = target === 'claude' ? claudeCli() : bridge(`${target}/judge`);
  mkdirSync(here(`./runs/${trial}`), { recursive: true });
  const host = await new Host({ policy: { allow: ['check_subtitle'], ask: [], deny: [] } }).connect({ SUBTITLES_DIR: here('./files') });
  for (const id of files) {
    const trace = new Trace(`soat-${id}-${trial}`);
    const state = start({ runId: '1', file: here(`./files/${id}.srt`) });
    let out = null;
    const t0 = Date.now();
    await review(state, {
      models: { main, agent: main, judge },
      readProblems: async () => JSON.parse((await host.run('check_subtitle', { file: `${id}.srt` })).text),
      approve: async () => true,
      publish: (s) => { out = s.work.cues; },
    }, { budget: new Budget({ calls: 12, tokens: 90000 }), trace });
    writeFileSync(here(`./runs/${trial}/${id}.json`), `${JSON.stringify({ id, status: state.status, why: state.why, done: state.done, cannot: state.cannot, meaning: state.meaning, agent: state.agent, kept: state.kept, used: state.used, ms: Date.now() - t0, cues: out ?? state.work.cues, trace: trace.events }, null, 1)}\n`);
    console.log(id, state.status, state.why, 'cần người:', JSON.stringify(state.cannot), 'nghĩa:', JSON.stringify(state.meaning));
  }
  await host.close();
  main.end?.();
  judge.end?.();
} else {
  const trials = readdirSync(here('./runs')).sort();
  console.log('| File | Đạt | Câu giao cho người | Câu nhắc xem lại nghĩa | Token mỗi lần | Để agent làm hết |\n| --- | --- | --- | --- | --- | --- |');
  const notes = [];
  let pass = 0; let all = 0; let mine = 0; let theirs = 0;
  for (const id of files) {
    const src = parse(readFileSync(here(`./files/${id}.srt`), 'utf8'));
    const runs = trials.map((t) => JSON.parse(readFileSync(here(`./runs/${t}/${id}.json`), 'utf8')));
    const good = runs.filter((r, i) => {
      const open = new Set(Object.keys(r.cannot).map(Number));
      const bad = [];
      const left = check(r.cues).filter((p) => !open.has(p.cue));
      if (left.length) bad.push(`còn ${left.length} lỗi chưa nói`);
      if (r.cues.length !== src.filter((c) => c.lines.length).length) bad.push('mất câu');
      if (numbers(text(r.cues)).join() !== numbers(text(src)).join()) bad.push('đổi số');
      for (const m of MUST[id] ?? []) if (!m.test(text(r.cues))) bad.push(`mất ý ${m}`);
      if (id === 'impossible' ? !open.size : !['published', 'clean'].includes(r.status) || open.size) bad.push(`kết thúc ${r.status}, ${open.size} câu giao cho người`);
      if (bad.length) notes.push(`- ${id}, lần ${trials[i]}: ${bad.join('; ')}`);
      return !bad.length;
    }).length;
    const avg = (f) => Math.round(runs.reduce((s, r) => s + f(r), 0) / runs.length);
    const old = [1, 2, 3].map((t) => fileURLToPath(new URL(`../../agent/eval/runs/${t}/${id}.json`, import.meta.url))).filter(existsSync).map((p) => JSON.parse(readFileSync(p, 'utf8')).tokens);
    const base = old.length ? Math.round(old.reduce((a, b) => a + b, 0) / old.length) : null;
    pass += good; all += runs.length;
    if (base) { mine += avg((r) => r.used.tokens); theirs += base; }
    console.log(`| ${id} | ${good}/${runs.length} | ${runs.map((r) => Object.keys(r.cannot).length).join(', ')} | ${runs.map((r) => r.meaning.length).join(', ')} | ${avg((r) => r.used.tokens)} | ${base ?? 'không chạy'} |`);
  }
  console.log(`\nĐạt ${pass}/${all}. Trên ${files.filter((f) => !['unboxing', 'hiking'].includes(f)).length} file chung: ${mine} token so với ${theirs} token khi để agent làm hết.\n${notes.join('\n')}`);
}
