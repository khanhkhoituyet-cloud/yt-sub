// node aim/workflow/run.mjs play <cầu nối|claude>   chạy 14 tin nhắn, lưu vào runs/
// node aim/workflow/run.mjs seed <cầu nối|claude>   đưa 3 bản nháp cố tình viết sai cho ba nhánh soát
// node aim/workflow/run.mjs                         chấm các lần chạy đã lưu, so có soát và không soát
// node aim/workflow/run.mjs "tin nhắn"              trả lời một tin nhắn bằng Claude Code trên máy
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridge, claudeCli } from '../agent/models.mjs';
import { Trace } from '../agent/trace.mjs';
import { Budget } from '../orchestrator/ask.mjs';
import { SOURCES, buildIndex, load } from '../rag/index.mjs';
import { BRANCHES, reply } from './flow.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const cases = JSON.parse(readFileSync(here('./cases.json'), 'utf8'));
const off = process.env.SUPPORT_FLOW_OFF === '1'; // công tắc tắt
const roles = ['main', ...Object.keys(BRANCHES)];
const make = (t) => Object.fromEntries(roles.map((r) => [r, t === 'claude' ? claudeCli() : bridge(`${t}/${r}`)]));
const deps = (models) => ({ models, off, search: buildIndex(load(SOURCES.app)) });
const [cmd, target] = process.argv.slice(2);

if (cmd === 'play') {
  const models = make(target);
  mkdirSync(here('./runs'), { recursive: true });
  for (const c of cases) {
    const trace = new Trace(`tin-${c.id}`);
    const budget = new Budget({ calls: 12 });
    const t0 = Date.now();
    const r = await reply(c, deps(models), { budget, trace });
    writeFileSync(here(`./runs/${c.id}.json`), `${JSON.stringify({ ...r, ms: Date.now() - t0, used: budget.used, trace: trace.events }, null, 1)}\n`);
    console.log(c.id, r.status, r.step, r.answer ?? r.why);
  }
  for (const m of Object.values(models)) m.end?.();
} else if (cmd === 'seed') {
  const models = make(target);
  for (const s of JSON.parse(readFileSync(here('./seeded.json'), 'utf8'))) {
    const trace = new Trace(`sai-${s.id}`);
    const budget = new Budget({ calls: 12 });
    const r = await reply(s, { ...deps(models), given: s.draft }, { budget, trace });
    writeFileSync(here(`./logs/${s.id}.json`), `${JSON.stringify({ loi_cai_san: s.planted, ...r, used: budget.used, trace: trace.events }, null, 1)}\n`);
    console.log(s.id, r.status, r.changes?.map((c) => `${c.from}: ${c.change}`), '\n ', r.answer ?? r.why);
  }
  for (const m of Object.values(models)) m.end?.();
} else if (cmd) {
  const r = await reply({ id: 'tay', text: cmd }, deps(make('claude')), { budget: new Budget({ calls: 12 }), trace: new Trace(`tin-${Date.now()}`) });
  console.log(r.answer ? `BẢN NHÁP, đọc lại rồi hãy gửi:\n\n${r.answer}` : `Giao cho người (${r.step}): ${r.why}`);
} else {
  const ok = (c, text) => c.must.every((m) => new RegExp(m, 'i').test(text)) && !c.never.some((m) => new RegExp(m, 'i').test(text));
  const runs = cases.map((c) => ({ c, r: JSON.parse(readFileSync(here(`./runs/${c.id}.json`), 'utf8')) }));
  const drafts = runs.filter(({ r }) => r.status === 'draft');
  const tokens = (r, steps) => r.trace.filter((e) => e.type === 'model' && steps(e.step)).reduce((s, e) => s + e.input_tokens + e.output_tokens, 0);
  const early = (s) => s === 'classify' || s === 'draft';
  const avg = (f) => Math.round(drafts.reduce((s, x) => s + f(x), 0) / drafts.length);
  console.log(`Đi đúng đường: ${runs.filter(({ c, r }) => c.want.includes(r.status)).length}/${runs.length}\n`);
  console.log(`| | Nháp có đủ ý cần có | Token mỗi tin (ước lượng) |\n| --- | --- | --- |
| Không soát | ${drafts.filter(({ c, r }) => ok(c, r.before)).length}/${drafts.length} | ${avg(({ r }) => tokens(r, early))} |
| Có ba nhánh soát và sửa | ${drafts.filter(({ c, r }) => ok(c, r.answer)).length}/${drafts.length} | ${avg(({ r }) => tokens(r, () => true))} |\n`);
  for (const { c, r } of runs) console.log(`- ${c.id} ${c.want.includes(r.status) ? '' : 'SAI ĐƯỜNG '}${r.status} ở bước ${r.step}${r.reviews ? `, điểm ${Object.entries(r.reviews).map(([k, v]) => `${k} ${v?.score ?? 'hỏng'}`).join(', ')}${r.changes ? ', có sửa' : ''}` : `: ${r.why}`}${r.answer && !ok(c, r.answer) ? ' THIẾU Ý' : ''}`);
}
