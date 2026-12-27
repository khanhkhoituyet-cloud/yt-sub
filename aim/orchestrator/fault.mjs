// node aim/orchestrator/fault.mjs   phát lại một lượt chạy thật rồi cố tình làm hỏng worker, ghi log vào logs/
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scripted } from '../agent/models.mjs';
import { Trace } from '../agent/trace.mjs';
import { Budget } from './ask.mjs';
import { LIMITS, orchestrated } from './review.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const { labels, ...c } = JSON.parse(readFileSync(here('./cases/laptop.json'), 'utf8'));
const past = readFileSync(here('./runs/1/laptop-orchestrated.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const workers = past.filter((e) => e.type === 'worker').sort((a, b) => a.from.localeCompare(b.from));
const http = (status) => Object.assign(new Error(`HTTP ${status}`), { status });
const hang = () => Object.assign(({ signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))), { id: 'treo' });
const real = (i) => ({ findings: workers[i].findings });

const CASES = {
  'loi-tam-thoi': () => [scripted([http(529), real(0)]), scripted([real(1)]), scripted([real(2)])],
  'mot-worker-treo': () => [scripted([real(0)]), hang(), scripted([real(2)])],
  'hong-het': () => [0, 1, 2].map(() => scripted([http(401)])),
};
LIMITS.workerTimeoutMs = 1500;
const alive = setInterval(() => {}, 1000);
mkdirSync(here('./logs'), { recursive: true });
for (const [name, make] of Object.entries(CASES)) {
  const file = here(`./logs/${name}.jsonl`);
  rmSync(file, { force: true });
  const trace = new Trace(`hong-${name}`, file);
  const budget = new Budget();
  const models = {
    lead: scripted([{ why: 'phát lại', tasks: workers.map((w) => ({ kinds: w.kinds, brief: w.brief })) }]),
    workers: make(),
    judge: scripted([{ scores: c.lines.map((l) => ({ line: l.line, real: true, fix_ok: true, feedback: '' })) }]),
    single: scripted([{ findings: workers.flatMap((w) => w.findings) }]),
  };
  const r = await orchestrated(c, { models }, { budget, trace });
  trace.add('stop', { status: r.status, findings: r.findings.map((f) => f.line), failed: r.failed, ...budget.used });
  console.log(name, '->', r.status, '| dòng báo:', r.findings.map((f) => f.line).join(','), '| hỏng:', r.failed.map((f) => `${f.from} (${f.kinds?.join('+')}): ${f.why}`).join('; ') || 'không');
}
clearInterval(alive);
