import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scripted } from '../../agent/models.mjs';
import { Trace } from '../../agent/trace.mjs';
import { Budget, ask, pool } from '../ask.mjs';
import { LIMITS, evaluate, merge, orchestrated, routed } from '../review.mjs';

const c = { id: 't', about: 'x', lines: [{ line: 1, source: 'Two eggs.', vi: 'Ba quả trứng.' }, { line: 2, source: 'Do not stir.', vi: 'Khuấy đều.' }] };
const f = (line, more = {}) => ({ line, kind: 'meaning', quote: c.lines[line - 1].vi, why: 'sai', fix: 'Câu đã sửa.', ...more });
const none = { findings: [] };
const plan = (n) => ({ why: 'x', tasks: [['number'], ['meaning', 'missing'], ['term', 'tone']].slice(0, n).map((kinds) => ({ kinds, brief: 'b' })) });
const ok = (...lines) => ({ scores: lines.map((line) => ({ line, real: true, fix_ok: true, feedback: '' })) });
const status = (s) => Object.assign(new Error(`HTTP ${s}`), { status: s });
const setup = ({ lead = [plan(3)], workers = [[none], [none], [none]], judge = [ok(1, 2)], single = [none] } = {}, budget = {}) => {
  const models = { lead: scripted(lead), judge: scripted(judge), single: scripted(single), workers: workers.map((w) => scripted(w)) };
  return { models, ctx: { budget: new Budget(budget), trace: new Trace('t'), wait: async () => {} } };
};

test('O01: chia việc, gộp kết quả, chấm, trả về', async () => {
  const { models, ctx } = setup({ workers: [[{ findings: [f(1)] }], [{ findings: [f(2)] }], [none]] });
  const r = await orchestrated(c, { models }, ctx);
  assert.deepEqual([r.status, r.findings.map((x) => x.line), r.findings[0].from], ['complete', [1, 2], ['worker-1']]);
});

test('O01: không bao giờ chạy quá 3 worker cùng lúc', async () => {
  let now = 0;
  let max = 0;
  await pool(LIMITS.workers, Array.from({ length: 9 }, () => async () => { max = Math.max(max, ++now); await new Promise((r) => setTimeout(r, 5)); now -= 1; }));
  assert.equal(max, 3);
});

test('O02: lỗi tạm thời được thử lại, lỗi vĩnh viễn thì không', async () => {
  const a = setup({ workers: [[status(529), { findings: [f(1)] }], [none], [none]] });
  assert.equal((await orchestrated(c, { models: a.models }, a.ctx)).status, 'complete');
  assert.equal(a.models.workers[0].requests.length, 2);
  const b = setup({ workers: [[status(401)], [{ findings: [f(1)] }], [none]] });
  const r = await orchestrated(c, { models: b.models }, b.ctx);
  assert.equal(b.models.workers[0].requests.length, 1);
  assert.deepEqual([r.status, r.failed[0].from, r.failed[0].kinds, r.findings.length], ['partial', 'worker-1', ['number'], 1]);
});

test('O02: worker treo thì quá giờ, phần còn lại vẫn trả', async () => {
  const { models, ctx } = setup({ workers: [[none], [{ findings: [f(2)] }], [none]] });
  models.workers[0] = Object.assign(({ signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))), { id: 'treo' });
  const alive = setInterval(() => {}, 1000);
  const old = LIMITS.workerTimeoutMs;
  LIMITS.workerTimeoutMs = 30;
  const r = await orchestrated(c, { models }, ctx);
  LIMITS.workerTimeoutMs = old;
  clearInterval(alive);
  assert.deepEqual([r.status, r.failed[0].why, r.findings.map((x) => x.line)], ['partial', 'quá thời gian', [2]]);
});

test('O02: mọi worker hỏng thì lùi về một lần gọi, hỏng nốt thì báo failed', async () => {
  const dead = [[status(401)], [status(401)], [status(401)]];
  const a = setup({ workers: dead, single: [{ findings: [f(1)] }] });
  const r = await orchestrated(c, { models: a.models }, a.ctx);
  assert.deepEqual([r.status, r.findings.length, r.failed.length], ['partial', 1, 3]);
  const b = setup({ workers: dead, single: [status(401)] });
  assert.equal((await orchestrated(c, { models: b.models }, b.ctx)).status, 'failed');
});

test('O02: điều phối viên hỏng thì dùng cách chia cố định', async () => {
  const { models, ctx } = setup({ lead: [status(400)], workers: [[{ findings: [f(1)] }], [none], [none]], judge: [ok(1)] });
  assert.equal((await orchestrated(c, { models }, ctx)).findings.length, 1);
  assert.ok(ctx.trace.events.some((e) => e.type === 'fallback' && e.to === 'fixed_split'));
});

test('O02: hết ngân sách thì trả bản tốt nhất đang có kèm trạng thái', async () => {
  const { models, ctx } = setup({ workers: [[{ findings: [f(1)] }], [none], [none]] }, { calls: 4 });
  const r = await orchestrated(c, { models }, ctx);
  assert.deepEqual([r.status, r.findings.length], ['partial', 1]);
  assert.equal(ctx.budget.used.calls, 4);
});

test('O02: số lần gọi lại bị giới hạn cho cả lượt', async () => {
  const { models, ctx } = setup({ workers: [[status(503)], [status(503)], [status(503)]], single: [status(503)] }, { extraCalls: 2 });
  await orchestrated(c, { models }, ctx);
  assert.equal(ctx.budget.used.extraCalls, 2);
  assert.ok(ctx.budget.used.calls <= 7);
});

test('O03: ý không có câu trích thật bị loại, ý trùng được gộp', () => {
  const m = merge(c, [{ from: 'a', findings: [f(1), f(2, { quote: 'không có' })] }, { from: 'b', findings: [f(1), f(9 - 7, { fix: c.lines[1].vi })] }]);
  assert.deepEqual(m.findings.map((x) => [x.line, x.from]), [[1, ['a', 'b']]]);
  assert.equal(m.dropped.length, 2);
});

test('O03: vòng chấm tối đa 3, giữ bản tốt nhất chứ không phải bản cuối', async () => {
  const s = (real1, fix1, real2, fix2) => ({ scores: [{ line: 1, real: real1, fix_ok: fix1, feedback: 'a' }, { line: 2, real: real2, fix_ok: fix2, feedback: 'b' }] });
  const both = { findings: [f(1), f(2)] };
  const up = setup({ lead: [both], judge: [s(true, false, false, false), s(true, true, false, false), s(true, true, true, false)] });
  assert.equal((await evaluate(c, both.findings, { models: up.models }, up.ctx)).rounds.length, 3);
  const down = setup({ lead: [both], judge: [s(true, true, true, false), s(false, false, false, false)] });
  const r = await evaluate(c, both.findings, { models: down.models }, down.ctx);
  assert.deepEqual([r.rounds.length, r.findings.length], [2, 2]);
});

test('O03: ý bị người chấm gạt đi được đưa cho người xem', async () => {
  const judge = [{ scores: [{ line: 1, real: true, fix_ok: true, feedback: '' }, { line: 2, real: false, fix_ok: true, feedback: 'văn phong' }] }, ok(1)];
  const { models, ctx } = setup({ lead: [plan(2), { findings: [f(1)] }], workers: [[{ findings: [f(1)] }], [{ findings: [f(2)] }], [none]], judge });
  const r = await orchestrated(c, { models }, ctx);
  assert.deepEqual([r.findings.map((x) => x.line), r.for_human.map((x) => x.line)], [[1], [2]]);
});

test('O03: người sửa không được thêm ý mới', async () => {
  const { models, ctx } = setup({ lead: [{ findings: [f(1), f(2)] }], judge: [{ scores: [{ line: 1, real: true, fix_ok: false, feedback: 'x' }] }, ok(1)] });
  const r = await evaluate(c, [f(1)], { models }, ctx);
  assert.deepEqual(r.findings.map((x) => x.line), [1]);
});

test('Đường cố định: file ngắn không có số thì chỉ gọi một lần', async () => {
  const { models, ctx } = setup();
  await routed(c, { models }, ctx);
  assert.equal(ctx.budget.used.calls, 1);
});

test('ask: output sai schema thì hỏi lại kèm lỗi, tối đa 2 lần', async () => {
  const { ctx } = setup();
  const m = scripted([{ findings: [{ line: 'một' }] }]);
  await assert.rejects(ask(m, { step: 's', system: 's', input: 'i', schema: { type: 'object', additionalProperties: false, required: ['findings'], properties: { findings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['line'], properties: { line: { type: 'integer' } } } } } } }, ctx), /whole number/);
  assert.equal(m.requests.length, 3);
});
