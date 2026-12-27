import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { check } from '../../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { LIMITS, newState, runAgent } from '../loop.mjs';
import { bridge, claudeCli, scripted } from '../models.mjs';
import { classify } from '../retry.mjs';
import { Memory, Store } from '../store.mjs';
import { termFinder } from '../terms.mjs';
import { Trace, failures } from '../trace.mjs';

const dir = () => mkdtempSync(join(tmpdir(), 'agent-'));
const SRT = `1\n00:00:01,000 --> 00:00:03,000\nXin chào mọi người.\n\n2\n00:00:03,000 --> 00:00:04,000\nMình cần 300 gram thịt heo thật ngon nhé mọi người ơi.\n\n3\n00:00:04,000 --> 00:00:06,000\nHết rồi nha.\n`;
const file = (text = SRT) => {
  const path = join(dir(), 'a.srt');
  writeFileSync(path, text);
  return path;
};
const t = (name, input = {}) => ({ text: '', tools: [{ name, input }] });
const end = { text: 'Xong.', tools: [] };
const GOOD = t('edit_cue', { cue: 2, lines: ['Cần 300 gram thịt.'] });
async function go(replies, { srt, limits = {}, store, state, ...more } = {}) {
  const trace = new Trace('t');
  const model = scripted(replies);
  const s = state ?? newState({ runId: 'r1', task: 'Repair', file: file(srt) });
  await runAgent({ state: s, model, trace, store, limits: { ...LIMITS, ...limits }, wait: async () => {}, ...more });
  return { s, trace, model, tools: trace.events.filter((e) => e.type === 'tool'), last: s.messages.at(-1).content };
}

test('A01: sửa xong, qua cổng, dừng done', async () => {
  const { s } = await go([t('check_copy'), t('fix_timing'), GOOD, end]);
  assert.equal(s.status, 'done');
  assert.deepEqual(check(s.work.cues), []);
});

for (const [name, limits, status] of [['số lượt', { maxTurns: 3 }, 'turn_limit'], ['token', { maxTokens: 250 }, 'token_limit'], ['thời gian', { maxMinutes: 0 }, 'time_limit']]) {
  test(`A01: hết ${name} thì dừng và nói rõ`, async () => {
    const { s } = await go([(r) => t('read_cues', { from: 1, to: 1 + (r.messages.length % 4 === 1 ? 0 : 1) })], { limits });
    assert.equal(s.status, status);
  });
}

test('A01: gọi lặp y hệt 3 lần thì dừng, hai lệnh luân phiên cũng dừng', async () => {
  assert.equal((await go([t('check_copy')])).s.status, 'loop');
  let i = 0;
  assert.equal((await go([() => (i++ % 2 ? t('check_copy') : t('read_cues', { from: 1, to: 1 }))])).s.reason, 'two calls are repeating in turn');
});

test('A01: xử lý từng stop reason', async () => {
  const raw = (stop_reason, content = []) => ({ stop_reason, content });
  assert.equal((await go([raw('refusal')])).s.status, 'refused');
  assert.equal((await go([raw('something_new')])).s.status, 'unknown_stop_reason');
  assert.equal((await go([raw('pause_turn', [{ type: 'text', text: '..' }]), t('fix_timing'), GOOD, end])).s.status, 'done');
  const cut = await go([raw('max_tokens', [{ type: 'tool_use', name: 'edit_cue', input: { cue: 1, lines: ['x'] } }]), t('fix_timing'), GOOD, end]);
  assert.equal(cut.s.status, 'done');
  assert.equal(cut.s.work.cues[0].lines[0], 'Xin chào mọi người.');
  assert.equal((await go([raw('max_tokens')])).s.status, 'truncated');
});

test('A06: nói xong khi chưa xong thì bị trả lại, 3 lần thì dừng', async () => {
  const { s, trace } = await go([end]);
  assert.equal(s.status, 'gate_failed');
  assert.ok(failures(trace.events).premature_completion.length === 3);
});

test('A02: dừng giữa hai tool, chạy tiếp bằng ngữ cảnh mới, không làm lại việc đã xong', async () => {
  const path = join(dir(), 's.json');
  const store = new Store(path);
  let saves = 0;
  const crash = { save: (x) => { store.save(x); if (x.turn === 1 && Object.keys(x.done).length === 1 && ++saves === 1) throw new Error('mất điện'); } };
  const two = { text: '', tools: [{ name: 'save_note', input: { text: 'a' } }, { name: 'save_note', input: { text: 'b' } }] };
  await assert.rejects(go([two], { store: crash }), /mất điện/);
  const saved = store.load();
  assert.deepEqual(saved.notes, ['a']);
  const { s, tools } = await go([t('fix_timing'), GOOD, end], { state: saved, store });
  assert.deepEqual(s.notes, ['a', 'b']);
  assert.deepEqual(tools.slice(0, 2).map((x) => x.replayed), [true, false]);
  assert.equal(s.status, 'done');
});

test('A02: ngữ cảnh mới chỉ có kế hoạch, ghi chú và kết quả kiểm, không có lời cũ', async () => {
  const plan = t('set_plan', { steps: [{ id: 's1', what: 'Rút gọn câu 2', done_when: { kind: 'cue_clean', cue: 2 } }] });
  const first = await go([plan, t('fix_timing')], { limits: { maxTurns: 2 } });
  const { s, model } = await go([GOOD, end], { state: JSON.parse(JSON.stringify(first.s)), freshContext: true });
  assert.equal(model.requests[0].messages.length, 1);
  assert.match(model.requests[0].messages[0].content, /"done": false/);
  assert.equal(s.status, 'done');
});

test('A05: dọn kết quả tool cũ rồi mới nén, và phần đầu prompt không đổi', async () => {
  const srt = Array.from({ length: 60 }, (_, i) => `${i + 1}\n00:0${Math.floor(i / 20)}:${String((i % 20) * 3).padStart(2, '0')},000 --> 00:0${Math.floor(i / 20)}:${String((i % 20) * 3 + 2).padStart(2, '0')},000\nCâu số ${i + 1} nói thêm vài chữ cho dài.\n`).join('\n');
  let i = 0;
  const { trace, model } = await go([() => t('read_cues', { from: 1 + (i++ % 41), to: 19 + (i % 41) })], { srt, limits: { maxTurns: 20, contextTokens: 9000 } });
  const c = trace.events.filter((e) => e.type === 'context');
  assert.ok(c.some((e) => e.how === 'cleared_old_results'));
  assert.ok(c.every((e) => e.tokens_after < e.tokens_before));
  assert.equal(new Set(model.requests.map((r) => r.system + JSON.stringify(r.tools))).size, 1);
});

test('A04: chế độ lập kế hoạch không ghi được gì', async () => {
  const state = newState({ runId: 'p', task: 'Plan', file: file(), mode: 'plan' });
  const { s, tools } = await go([t('fix_timing'), t('set_plan', { steps: [{ id: 'a', what: 'x', done_when: { kind: 'file_clean' } }] }), end], { state });
  assert.equal(tools[0].outcome, 'denied');
  assert.equal(s.status, 'done');
  assert.deepEqual(s.work.cues, s.work.original);
});

test('A06: hook chặn làm mất số, việc không hoàn tác cần người duyệt', async () => {
  const lost = await go([t('edit_cue', { cue: 2, lines: ['Cần thịt heo.'] })], { limits: { maxTurns: 1 } });
  assert.match(lost.tools[0].result, /keepNumbers/);
  const steps = [t('fix_timing'), GOOD, t('publish'), end];
  const no = await go(steps);
  assert.equal(no.tools[2].outcome, 'denied');
  assert.equal(readFileSync(no.s.work.path, 'utf8'), SRT);
  const yes = await go(steps, { approve: async () => true });
  assert.match(readFileSync(yes.s.work.path, 'utf8'), /Cần 300 gram thịt\./);
});

test('A06: deny thắng cả khi có người đồng ý, publish bị từ chối khi bản sao chưa đạt', async () => {
  const policy = { allow: [], allowInExecuteMode: ['publish'], ask: ['publish'], deny: ['publish'] };
  assert.equal((await go([t('publish')], { policy, approve: async () => true, limits: { maxTurns: 1 } })).tools[0].outcome, 'denied');
  assert.equal((await go([t('publish')], { approve: async () => true, limits: { maxTurns: 1 } })).tools[0].outcome, 'tool_error');
});

test('Tool lạ và tham số sai được báo lại, không chạy', async () => {
  const { tools, trace } = await go([t('delete_everything'), t('edit_cue', { cue: '2', lines: ['x'] }), t('fix_timing'), GOOD, end]);
  assert.deepEqual(tools.slice(0, 2).map((x) => x.outcome), ['unknown_tool', 'bad_input']);
  assert.deepEqual(Object.keys(failures(trace.events)), ['hallucinated_tool', 'bad_arguments']);
});

test('ask_human dừng và giao lại cho người', async () => {
  const { s } = await go([t('ask_human', { question: 'Câu 2 không đủ chỗ?' })]);
  assert.deepEqual([s.status, s.reason], ['needs_human', 'Câu 2 không đủ chỗ?']);
});

test('Lỗi tạm thời được thử lại tối đa 3 lần, lỗi vĩnh viễn thì không', async () => {
  const busy = Object.assign(new Error('overloaded'), { status: 529 });
  assert.equal((await go([busy, busy, t('fix_timing'), GOOD, end])).s.status, 'done');
  const dead = await go([busy]);
  assert.equal(dead.model.requests.length, 3);
  assert.equal(dead.s.status, 'model_error');
  const denied = await go([Object.assign(new Error('no'), { status: 401 })]);
  assert.equal(denied.model.requests.length, 1);
  assert.equal(classify(new Error('?')), 'permanent');
});

test('Câu trả lời không phải JSON: hỏi lại kèm lỗi, tối đa 2 lần', async () => {
  const ok = await go(['{oops', t('fix_timing'), GOOD, end]);
  assert.equal(ok.s.status, 'done');
  assert.match(ok.model.requests[1].messages.at(-1).content, /not valid JSON/);
  assert.equal((await go(['nope'])).s.status, 'model_error');
});

test('Trí nhớ: ghi đè cùng khoá, có nguồn và ngày, không lưu mật khẩu, tách theo người dùng', () => {
  const d = dir();
  const m = new Memory(d, 'khoi');
  m.set('dish', 'canh kim chi', 'user', '2026-12-27');
  assert.equal(m.set('dish', 'kim chi jjigae', 'user', '2026-12-28').replaced, true);
  assert.deepEqual(m.all(), { dish: { value: 'kim chi jjigae', source: 'user', date: '2026-12-28' } });
  assert.ok(m.set('x', 'password: 123', 'user').error);
  assert.deepEqual(new Memory(d, 'khac').all(), {});
  assert.throws(() => new Memory(d, '../x'));
});

test('A07: mục không có trong câu được dẫn thì bị loại', async () => {
  const trace = new Trace('t');
  const find = termFinder(scripted([{ terms: [{ term: 'thịt heo', cues: [2] }, { term: 'phở', cues: [1] }] }]), trace);
  const r = await find(newState({ runId: 'x', task: '', file: file() }).work);
  assert.deepEqual(r, { terms: [{ term: 'thịt heo', cues: [2] }], rejected_without_evidence: 1 });
});

test('claudeCli: đọc kết quả và lỗi của Claude Code', async () => {
  const d = dir();
  const fake = (body) => {
    const p = join(d, `c${Math.random().toString(36).slice(2)}`);
    writeFileSync(p, `#!/usr/bin/env node\nprocess.stdin.resume().on('end',()=>console.log(${JSON.stringify(JSON.stringify(body))}))`, { mode: 0o755 });
    return claudeCli({ command: p });
  };
  const req = { system: 's', tools: [], messages: [{ role: 'user', content: 'hi' }] };
  const r = await fake({ structured_output: { text: '', tools: [{ name: 'check_copy', input: {} }] }, usage: { input_tokens: 1, cache_read_input_tokens: 5, output_tokens: 2 }, total_cost_usd: 0.01 })(req);
  assert.equal(r.stop_reason, 'tool_use');
  assert.deepEqual(r.usage, { input_tokens: 6, output_tokens: 2, cost_usd: 0.01 });
  await assert.rejects(fake({ is_error: true, result: 'Authentication error' })(req), (e) => classify(e) === 'permanent');
  await assert.rejects(fake({ is_error: true, result: 'busy', api_error_status: 529 })(req), (e) => classify(e) === 'transient');
  await assert.rejects(claudeCli({ command: join(d, 'none') })(req), (e) => classify(e) === 'permanent');
});

test('bridge: chuyển yêu cầu và câu trả lời qua file', async () => {
  const d = dir();
  const m = bridge(d, { everyMs: 5 });
  const p = m({ system: 's', tools: [], messages: [{ role: 'user', content: 'hi' }] });
  assert.match(JSON.parse(readFileSync(`${d}/request.json`, 'utf8')).text, /NEW CONVERSATION/);
  writeFileSync(`${d}/answer-1.txt`, '{"text":"ok","tools":[]}');
  assert.equal((await p).stop_reason, 'end_turn');
});

test('Hồi quy: chạy tiếp thì không gọi lại agent con, và agent con treo thì hết giờ là dừng', async () => {
  let calls = 0;
  const findTerms = async () => (calls++, { terms: [{ term: 'thịt heo', cues: [2] }], rejected_without_evidence: 0 });
  const first = await go([t('find_terms')], { findTerms, limits: { maxTurns: 1 } });
  const { model } = await go([t('find_terms'), t('fix_timing'), GOOD, end], { findTerms, state: first.s, freshContext: true });
  assert.equal(calls, 1);
  assert.match(model.requests[0].messages[0].content, /terms_already_found/);
  const stuck = (_, signal) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(signal.reason)));
  // Giữ tiến trình sống trong lúc chờ, vì AbortSignal.timeout không tự giữ.
  const alive = setInterval(() => {}, 1000);
  const { s } = await go([t('find_terms')], { findTerms: stuck, limits: { maxMinutes: 0.002 } });
  clearInterval(alive);
  assert.equal(s.status, 'time_limit');
});

test('Hồi quy: dọn ngữ cảnh không bỏ kết quả model chưa đọc', async () => {
  const srt = Array.from({ length: 40 }, (_, i) => `${i + 1}\n00:00:${String(i).padStart(2, '0')},000 --> 00:00:${String(i).padStart(2, '0')},900\nCâu ${i + 1}.\n`).join('\n');
  let i = 0;
  const { model, trace } = await go([() => ({ text: '', tools: [{ name: 'read_cues', input: { from: 1 + i, to: 15 + i } }, { name: 'read_cues', input: { from: 20 + i, to: 20 + i++ } }] })], { srt, limits: { maxTurns: 8, contextTokens: 2600, keepToolResults: 1 } });
  assert.ok(trace.events.some((e) => e.how === 'compacted_to_state'));
  for (const r of model.requests.slice(1)) assert.ok(r.messages.at(-1).content.every((b) => b.content.startsWith('[{')));
});
