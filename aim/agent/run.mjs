// node aim/agent/run.mjs <file.srt> [--plan] [--resume <run id>] [--fresh] [--user <tên>] [--ask "yêu cầu"]
// Chạy agent trên một file phụ đề, dùng Claude Code đang đăng nhập trên máy.
import { existsSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { format } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { newState, runAgent } from './loop.mjs';
import { claudeCli } from './models.mjs';
import { Memory, Store } from './store.mjs';
import { termFinder } from './terms.mjs';
import { Trace, failures } from './trace.mjs';

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { plan: { type: 'boolean' }, resume: { type: 'string' }, fresh: { type: 'boolean' }, user: { type: 'string', default: 'me' }, ask: { type: 'string', default: 'Repair this subtitle file so it is easy to read on a phone.' }, out: { type: 'string', default: '.agent-runs' } } });
if (!file && !o.resume) throw new Error('Give the path of an .srt file, or --resume <run id>');

const runId = o.resume ?? new Date().toISOString().replace(/\D/g, '').slice(0, 14);
if (!/^\w+$/.test(runId)) throw new Error('Bad run id');
const store = new Store(`${o.out}/${runId}.json`);
const state = o.resume ? store.load() : newState({ runId, task: `${o.ask}\nFile: ${basename(file)}`, file, mode: o.plan ? 'plan' : 'execute' });
if (!state) throw new Error(`No saved run ${runId} in ${o.out}`);
if (o.resume && !o.plan) state.mode = 'execute';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const approve = async ({ name, input }) => /^(y|yes|c|có)$/i.test((await rl.question(`Cho phép ${name} ${JSON.stringify(input)}? (c/k) `)).trim());
const trace = new Trace(runId, `${o.out}/${runId}.jsonl`);
const model = claudeCli();
await runAgent({ state, model, store, trace, approve, memory: new Memory(`${o.out}/memory`, o.user), findTerms: termFinder(model, trace), freshContext: Boolean(o.fresh) });
rl.close();

if (state.mode === 'execute' && !state.published) {
  const target = `${state.work.path.replace(/\.srt$/, '')}.${state.status === 'done' ? 'agent' : 'partial'}-${runId}.srt`;
  if (!existsSync(target)) writeFileSync(target, format(state.work.cues), { flag: 'wx' });
  console.log(`Bản sao: ${target}`);
}
console.log(`${state.status}: ${state.reason}\n${state.answer ?? ''}\nLượt: ${state.turn}, token: ${state.tokens}`);
console.log(`Chạy tiếp: node aim/agent/run.mjs --resume ${runId}`);
console.log('Lỗi đã gặp:', JSON.stringify(failures(trace.events)));
