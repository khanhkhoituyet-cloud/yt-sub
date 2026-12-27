// node aim/orchestrator/run.mjs play <lần> <thư mục cầu nối>   mỗi vai một cầu nối con
// node aim/orchestrator/run.mjs play <lần> claude              dùng Claude Code trên máy
// node aim/orchestrator/run.mjs                                chấm các lần chạy đã lưu
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridge, claudeCli } from '../agent/models.mjs';
import { Trace } from '../agent/trace.mjs';
import { Budget } from './ask.mjs';
import { orchestrated, routed, single } from './review.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const cases = readdirSync(here('./cases')).sort().map((f) => JSON.parse(readFileSync(here(`./cases/${f}`), 'utf8')));
const WAYS = { single, routed, orchestrated };

if (process.argv[2] === 'play') {
  const [, , , trial, target] = process.argv;
  const make = (role) => (target === 'claude' ? claudeCli() : bridge(`${target}/${role}`));
  const models = { single: make('single'), lead: make('lead'), judge: make('judge'), workers: [make('w1'), make('w2'), make('w3')] };
  const out = here(`./runs/${trial}`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const { labels, ...c } of cases) {
    for (const [name, way] of Object.entries(WAYS)) {
      const trace = new Trace(`${c.id}-${name}-${trial}`, `${out}/${c.id}-${name}.jsonl`);
      const budget = new Budget();
      const t0 = Date.now();
      let result;
      try {
        result = await way(c, { models }, { budget, trace });
      } catch (e) {
        result = { status: 'failed', findings: [], failed: [{ from: name, why: e.message }] };
      }
      trace.add('stop', { status: result.status, ...budget.used });
      writeFileSync(`${out}/${c.id}-${name}.json`, `${JSON.stringify({ case: c.id, way: name, ms: Date.now() - t0, used: budget.used, ...result }, null, 1)}\n`);
      console.log(c.id, name, result.status, result.findings.map((f) => f.line).join(','));
    }
  }
  for (const m of [models.single, models.lead, models.judge, ...models.workers]) m.end?.();
} else {
  console.log('| Cách làm | Bắt đúng lỗi cài sẵn | Báo nhầm | Lần gọi model | Token (ước lượng) | Thời gian mỗi file |\n| --- | --- | --- | --- | --- | --- |');
  const total = cases.reduce((s, c) => s + c.labels.length, 0);
  const trials = readdirSync(here('./runs')).sort();
  const notes = [];
  for (const way of Object.keys(WAYS)) {
    const sum = { hit: 0, wrong: 0, calls: 0, tokens: 0, ms: 0, n: 0 };
    for (const t of trials) for (const c of cases) {
      const r = JSON.parse(readFileSync(here(`./runs/${t}/${c.id}-${way}.json`), 'utf8'));
      const want = new Set(c.labels.map((l) => l.line));
      const got = new Set(r.findings.map((f) => f.line));
      sum.hit += [...want].filter((l) => got.has(l)).length;
      const extra = [...got].filter((l) => !want.has(l));
      sum.wrong += extra.length;
      const missed = [...want].filter((l) => !got.has(l));
      if (extra.length || missed.length) notes.push(`${way}, lần ${t}, ${c.id}: sót ${missed.join(', ') || 'không'}; báo nhầm ${extra.map((l) => `${l} (${r.findings.find((f) => f.line === l).why})`).join(' | ') || 'không'}`);
      sum.calls += r.used.calls; sum.tokens += r.used.tokens; sum.ms += r.ms; sum.n += 1;
    }
    console.log(`| ${way} | ${sum.hit}/${total * trials.length} | ${sum.wrong} | ${(sum.calls / sum.n).toFixed(1)} | ${Math.round(sum.tokens / sum.n)} | ${(sum.ms / sum.n / 1000).toFixed(0)} giây |`);
  }
  console.log(`\n${notes.map((n) => `- ${n}`).join('\n')}`);
}
