import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scripted } from '../../agent/models.mjs';
import { Trace } from '../../agent/trace.mjs';
import { Budget } from '../../orchestrator/ask.mjs';
import { LIMITS, draftProblems, mask, reconcile, reply } from '../flow.mjs';

const chunks = [{ id: 'a#1', source: 'a', title: 'Lỗi', date: '2026-12-01', line: 1, text: 'Kiểm tra mạng, bấm **Tiếp tục**.' }];
const search = () => chunks;
const label = { category: 'gemini_limit', evidence: 'không kết nối', sure: true, wants_person: false };
const draft = { quotes: [{ id: 'a#1', text: 'Kiểm tra mạng, bấm Tiếp tục.' }], found: true, answer: 'Bạn kiểm tra mạng rồi bấm Tiếp tục nha.' };
const fine = { score: 5, problem: '', change: '' };
const go = async (over = {}, text = 'App không kết nối được', opt = {}) => {
  const models = { main: scripted(over.main ?? [label, draft]), facts: over.facts ?? scripted([fine]), fit: over.fit ?? scripted([fine]), tone: over.tone ?? scripted([fine]) };
  const ctx = { budget: new Budget(), trace: new Trace('t'), wait: async () => {} };
  return { r: await reply({ id: 'x', text }, { models, search, ...opt }, ctx), models, ctx };
};

test('W01: đi hết các bước và ra bản nháp', async () => assert.equal((await go()).r.answer, draft.answer));
test('W01: nhãn bịa bằng chứng thì dừng ngay, bước viết nháp không chạy', async () => {
  const { r, models } = await go({ main: [{ ...label, evidence: 'mất phụ đề' }, draft] });
  assert.deepEqual([r.status, r.step, models.main.requests.length, models.facts.requests.length], ['stopped', 'phân loại', 1, 0]);
});
test('W01: không chắc, cần người, hoặc lộ key thì giao cho người', async () => {
  assert.equal((await go({ main: [{ ...label, sure: false }] })).r.status, 'person');
  assert.equal((await go({ main: [{ ...label, wants_person: true }] })).r.status, 'person');
  const { r, models } = await go({}, 'App không kết nối, key AIzaSyFAKE1234567890');
  assert.equal(r.status, 'person');
  assert.doesNotMatch(JSON.stringify(models.main.requests), /AIzaSyFAKE/);
});
test('W01: nháp bịa câu trích hai lần thì dừng, không ai soát', async () => {
  const { r, models } = await go({ main: [label, { ...draft, quotes: [{ id: 'a#1', text: 'câu bịa' }] }] });
  assert.deepEqual([r.status, r.step, models.main.requests.length, models.facts.requests.length], ['stopped', 'viết nháp', 3, 0]);
});
test('W02: một nhánh treo thì quá giờ, hai nhánh kia vẫn dùng được', async () => {
  const alive = setInterval(() => {}, 1000);
  const old = LIMITS.branchMs;
  LIMITS.branchMs = 30;
  const tone = Object.assign(({ signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))), { id: 'treo' });
  const { r } = await go({ tone });
  LIMITS.branchMs = old;
  clearInterval(alive);
  assert.deepEqual([r.status, r.missing], ['draft', ['tone']]);
});
test('W02: ý trái nhau thì phần đúng tài liệu đứng trước, chỉ sửa một lần', async () => {
  const v = reconcile({ tone: { score: 3, change: 'thêm lời hứa' }, fit: { score: 3, change: 'thêm bước 2' }, facts: { score: 1, change: 'bỏ bước 2' } });
  assert.deepEqual(v.changes.map((c) => c.from), ['facts', 'fit', 'tone']);
  const { r, models } = await go({ main: [label, draft, { ...draft, answer: 'Bạn xem lại mạng rồi bấm Tiếp tục nha.' }], fit: scripted([{ score: 2, problem: 'x', change: 'y' }]) });
  assert.deepEqual([r.answer, r.before, models.main.requests.length], ['Bạn xem lại mạng rồi bấm Tiếp tục nha.', draft.answer, 3]);
});
test('W02: mất nhánh kiểm sự thật thì không tự cho qua', () => assert.equal(reconcile({ facts: null, fit: fine, tone: fine }).to, 'person'));
test('W04: công tắc tắt thì không gọi model lần nào', async () => {
  const { r, ctx } = await go({}, 'gì cũng được', { off: true });
  assert.deepEqual([r.status, ctx.budget.used.calls], ['off', 0]);
});
test('Cổng 2 chặn link lạ và câu xin key, che key trong log', () => {
  assert.match(draftProblems({ ...draft, answer: 'Vào evil.com/key nha' }, chunks, '')[0], /link/);
  assert.match(draftProblems({ ...draft, answer: 'Bạn gửi key cho mình nha' }, chunks, '').join(), /API key/);
  assert.equal(mask('key AIzaSyFAKE1234567890'), 'key [đã che key]');
});
