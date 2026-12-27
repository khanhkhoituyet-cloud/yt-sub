// Một lần chạy có dừng giữa chừng, dùng để lấy log cho A01, A02, A05 và A07.
// node aim/agent/demo.mjs <cầu nối 1> <cầu nối của agent con> <cầu nối 2>
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { LIMITS, newState, runAgent } from './loop.mjs';
import { bridge } from './models.mjs';
import { Store } from './store.mjs';
import { termFinder } from './terms.mjs';
import { Trace } from './trace.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const [first, helper, second] = process.argv.slice(2).map((d) => bridge(d));
const file = `${mkdtempSync(`${tmpdir()}/agent-demo-`)}/long.srt`;
copyFileSync(here('./eval/files/long.srt'), file);
rmSync(here('./logs/demo.jsonl'), { force: true });
const store = new Store(here('./logs/demo-state.json'));
const trace = new Trace('demo', here('./logs/demo.jsonl'));
const more = { store, trace, findTerms: termFinder(helper, trace) };

const task = 'Repair this subtitle file so it is easy to read on a phone. First use find_terms to learn which names must stay the same. Read all cues once before you edit, so the wording fits the rest.\nFile: long.srt';
// Giới hạn thấp để thấy nó dừng: 6 lượt, ngữ cảnh 4000 token, giữ 2 kết quả tool gần nhất.
const small = { ...LIMITS, contextTokens: 4000, keepToolResults: 2 };
await runAgent({ state: newState({ runId: 'demo', task, file }), model: first, limits: { ...small, maxTurns: 6 }, ...more });
first.end();
helper.end();
const saved = store.load();
console.log(saved.status, saved.reason);
// Phiên thứ hai chỉ có file state, không có hội thoại cũ. Người chơi vai model cũng là một phiên khác.
await runAgent({ state: saved, model: second, limits: small, freshContext: true, ...more });
second.end();
console.log(saved.status, saved.reason);
