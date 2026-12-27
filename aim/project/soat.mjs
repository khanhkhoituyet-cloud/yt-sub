#!/usr/bin/env node
// node aim/project/soat.mjs phude.srt            soát một file, hỏi trước khi ghi bản mới
// node aim/project/soat.mjs --tiep <mã>          chạy tiếp lần đang dở
// node aim/project/soat.mjs --hoi "câu hỏi"      hỏi tài liệu của YT Sub, trả lời kèm nguồn
import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { format } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { claudeCli } from '../agent/models.mjs';
import { Store } from '../agent/store.mjs';
import { Trace } from '../agent/trace.mjs';
import { Budget } from '../orchestrator/ask.mjs';
import { answer } from '../rag/answer.mjs';
import { buildIndex, load } from '../rag/index.mjs';
import { review, start } from './pipeline.mjs';

const OUT = '.soat';
const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { tiep: { type: 'string' }, hoi: { type: 'string' } } });
const fail = (m) => { console.error(m); process.exit(2); };
const runId = o.tiep ?? new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const trace = new Trace(runId, `${OUT}/${runId}.jsonl`);

if (o.hoi) {
  const r = await answer(o.hoi, { model: claudeCli(), search: buildIndex(load()) }, { budget: new Budget({ calls: 8 }), trace });
  console.log(`\n${r.answer}`);
  for (const s of r.sources) console.log(`  "${s.quote}" (${s.source}:${s.line})`);
  process.exit(r.status === 'failed' ? 1 : 0);
}
if (!/^\d+$/.test(runId)) fail('Mã chạy tiếp chỉ gồm chữ số.');
if (!o.tiep && (!file?.endsWith('.srt') || !existsSync(file))) fail('Cách dùng: node aim/project/soat.mjs <file.srt> | --tiep <mã> | --hoi "câu hỏi"');

const store = new Store(`${OUT}/${runId}.json`);
let state;
try {
  state = o.tiep ? store.load() : start({ runId, file: realpathSync(file) });
} catch (e) {
  fail(`Không đọc được file phụ đề: ${e.message}`);
}
if (!state) fail(`Không có lần chạy ${runId} trong ${OUT}`);

// Bước kiểm đi qua MCP server thư viện phụ đề, chỉ có quyền đọc.
let host;
const readProblems = async () => {
  let Host;
  try {
    ({ Host } = await import('../mcp/host.mjs'));
  } catch {
    throw new Error('Chưa cài MCP. Chạy: npm install --prefix aim/mcp');
  }
  host = await new Host({ policy: { allow: ['check_subtitle'], ask: [], deny: ['shift_subtitle', 'delete_subtitle'] } }).connect({ SUBTITLES_DIR: dirname(state.file) });
  const r = await host.run('check_subtitle', { file: basename(state.file) });
  if (r.isError) throw new Error(r.text);
  return JSON.parse(r.text);
};
const target = state.file.replace(/\.srt$/, `.da-soat-${runId}.srt`);
const show = (s) => {
  console.log(`\nTìm thấy ${s.found.problem_count} lỗi trong ${s.found.cues} câu. Những câu đã đổi chữ:\n`);
  s.work.cues.forEach((c, i) => {
    const before = s.work.original.find((x) => x.id === c.id).lines.join(' ');
    const after = c.lines.join(' ');
    if (before !== after) console.log(`  câu ${i + 1}\n    trước: ${before}\n    sau:   ${after}`);
  });
  for (const [n, why] of Object.entries(s.cannot)) console.log(`\n  CẦN BẠN SỬA TAY câu ${n}: ${why}`);
  for (const m of s.meaning) console.log(`\n  XEM LẠI NGHĨA câu ${m.cue}: ${m.lost}`);
  console.log(`\nGiữ lại ${s.kept}% số từ. Token: ${s.used?.tokens ?? 0}.`);
};
const approve = async (s) => {
  show(s);
  if (!process.stdin.isTTY) return false; // không có người ngồi trước máy thì không ghi
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(`\nGhi bản mới ra ${basename(target)}? File gốc giữ nguyên. (c/k) `);
  rl.close();
  return /^(c|có|y)$/i.test(a.trim());
};
const publish = (s) => { if (!existsSync(target)) writeFileSync(target, format(s.work.cues), { flag: 'wx' }); };

const cli = claudeCli();
const quick = claudeCli({ effort: 'low' }); // đã đo ở aim/effort: mức cao hơn không tốt hơn cho việc rút gọn
console.log(`Mã lần chạy: ${runId}`);
await review(state, { models: { main: quick, agent: cli, judge: cli }, readProblems, approve, publish, store }, { budget: new Budget({ calls: 12, tokens: 90000 }), trace });
await host?.close();

const SAY = { clean: 'Phụ đề đã tốt, không cần sửa.', published: `Đã ghi ${target}`, waiting: `Chưa ghi gì. Duyệt sau bằng: node aim/project/soat.mjs --tiep ${runId}`, stopped: `Dừng: ${state.why}\nChạy tiếp: node aim/project/soat.mjs --tiep ${runId}` };
console.log(`\n${SAY[state.status]}\nLog: ${OUT}/${runId}.jsonl`);
process.exitCode = state.status === 'stopped' ? 1 : 0;
