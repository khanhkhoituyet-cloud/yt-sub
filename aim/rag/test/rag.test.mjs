import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scripted } from '../../agent/models.mjs';
import { Trace } from '../../agent/trace.mjs';
import { Budget } from '../../orchestrator/ask.mjs';
import { NOT_FOUND, answer, passages, problems } from '../answer.mjs';
import { LIMITS, deep } from '../deep.mjs';
import { buildIndex, chunk, load } from '../index.mjs';

const doc = '# App\nMở đầu.\n\n## Giới hạn\nVideo dài hơn 12 phút được chia đoạn.\n\n```bash\n# không phải tiêu đề\n```\n\n## Key\nKey lưu trên máy.\n';
const chunks = chunk('a.md', doc, '2026-12-01');
const search = buildIndex(chunks);
const ctx = (budget = {}) => ({ budget: new Budget(budget), trace: new Trace('t'), wait: async () => {} });
const id = chunks.find((c) => c.title.endsWith('Giới hạn')).id;
const good = { quotes: [{ id, text: 'Video dài hơn 12 phút được chia đoạn.' }], found: true, answer: 'Dài hơn 12 phút thì chia đoạn.', search: '' };
const none = (s = '') => ({ quotes: [], found: false, answer: NOT_FOUND, search: s });

test('R01: mỗi đoạn giữ nguồn, dòng, tên mục và ngày', () => {
  assert.deepEqual(chunks.map((c) => [c.title, c.line]), [['App', 1], ['App > Giới hạn', 4], ['App > Key', 11]]);
  assert.ok(chunks.every((c) => c.source === 'a.md' && c.date === '2026-12-01'));
});
test('R01: bảng dài bị cắt thì đoạn sau vẫn có dòng tiêu đề cột', () => {
  const t = chunk('b.md', `# T\n| Lỗi | Cách sửa |\n| --- | --- |\n${Array.from({ length: 40 }, (_, i) => `| lỗi ${i} | ${'x'.repeat(40)} |`).join('\n')}`);
  assert.ok(t.length > 1 && t.every((c) => c.text.startsWith('| Lỗi | Cách sửa |')));
});
test('R01: gõ không dấu vẫn tìm ra, câu lạ hoàn toàn thì không trả gì', () => {
  assert.equal(search('video dai chia doan')[0].id, id);
  assert.deepEqual(search('zzz qqq'), []);
});
test('R01: chỉ đưa vào prompt số đoạn đã giới hạn', () => assert.ok(buildIndex(load())('phụ đề video app key', 5).length <= 5));

test('R01: trả lời kèm nguồn thật', async () => {
  const r = await answer('Video dài thì sao?', { model: scripted([good]), search }, ctx());
  assert.deepEqual([r.status, r.sources[0].source, r.sources[0].line], ['answered', 'a.md', 4]);
});
test('R02: câu trích bịa hoặc số lạ bị phát hiện', () => {
  assert.match(problems({ ...good, quotes: [{ id, text: 'Video dài hơn 20 phút.' }] }, chunks)[0], /not in passage/);
  assert.match(problems({ ...good, quotes: [{ id: 'x#1', text: 'abc' }] }, chunks)[0], /no passage/);
  assert.match(problems({ ...good, answer: 'Dài hơn 12 phút, tối đa 90 phút.' }, chunks)[0], /90/);
});
test('R02: bịa hai lần thì trả lời không tìm thấy', async () => {
  const m = scripted([{ ...good, quotes: [{ id, text: 'câu bịa' }] }]);
  const r = await answer('Video dài thì sao?', { model: m, search }, ctx());
  assert.deepEqual([r.status, r.answer, m.requests.length], ['not_found', NOT_FOUND, 2]);
});
test('R02: chưa thấy thì tìm lại bằng từ khác, tối đa 3 lần tìm', async () => {
  const m = scripted([none('chia đoạn'), good]);
  assert.equal((await answer('Clip lê thê?', { model: m, search }, ctx())).status, 'answered');
  let n = 0;
  const forever = Object.assign(scripted(Array.from({ length: 9 }, () => none(`key ${n++}`))), {});
  const r = await answer('Giá bao nhiêu?', { model: forever, search }, ctx());
  assert.deepEqual([r.status, r.tried.length, forever.requests.length], ['not_found', 3, 3]);
});
test('R02: hết ngân sách thì dừng, không bịa', async () => {
  const r = await answer('?', { model: scripted([none('a'), none('b')]), search }, ctx({ calls: 1 }));
  assert.equal(r.status, 'failed');
});
test('Đoạn tài liệu nằm trong thẻ dữ liệu, kèm ngày', () => assert.match(passages(chunks), /<passage id="a\.md#1" title="App" date="2026-12-01">/));

// Câu nhiều ý: mỗi ý hai tài liệu, hoặc hết lượt tìm.
const two = [...chunks, ...chunk('b.md', '# B\n## Giới hạn\nClip trên 12 phút sẽ được chia đoạn.\n', '2026-12-02')];
const search2 = buildIndex(two);
const idB = two.at(-1).id;
const A = { id, text: 'Video dài hơn 12 phút được chia đoạn.' };
const B = { id: idB, text: 'Clip trên 12 phút sẽ được chia đoạn.' };
const split = (...q) => ({ parts: q.map((x) => ({ question: x, search: x })) });
const read = (...p) => ({ parts: p.map(([part, quotes, s = '']) => ({ part, quotes, search: s })) });
const run = (replies, budget) => { const m = scripted(replies); return deep('?', { model: m, search: search2 }, ctx(budget)).then((r) => ({ r, m })); };

test('AG17: đủ hai tài liệu khác nhau thì dừng tìm', async () => {
  const { r } = await run([split('chia đoạn'), read([1, [A, B], 'từ khác']), { answer: 'Trên 12 phút thì chia đoạn.' }]);
  assert.deepEqual([r.stop, r.searches, r.parts[0].sources], ['enough_sources', 1, 2]);
});
test('AG17: hai câu trong cùng một tài liệu chỉ tính một nguồn, câu bịa không tính', async () => {
  const { r } = await run([split('chia đoạn'), read([1, [A, { id, text: 'Video dài hơn 12 phút' }, { id: idB, text: 'câu bịa' }]]), { answer: 'Trên 12 phút.' }]);
  assert.deepEqual([r.stop, r.parts[0].status], ['no_new_search', 'one_source']);
  assert.match(r.answer, /Ý 1 mới có một nguồn/);
});
test('AG17: hết lượt tìm thì dừng, không có câu trích thì nói không tìm thấy', async () => {
  let n = 0;
  const m = (q) => (/open_parts/.test(q.messages[0].content) ? read([1, [], `chia ${n++}`], [2, [], `đoạn ${n++}`]) : split('giá', 'doanh thu'));
  const { r } = await run([m]);
  assert.deepEqual([r.stop, r.searches, r.answer], ['search_budget', LIMITS.searches, NOT_FOUND]);
});
test('AG17: hết ngân sách gọi model thì dừng và nói rõ', async () => {
  const { r } = await run([split('a'), read([1, [], 'b'])], { calls: 1 });
  assert.equal(r.stop, 'budget');
});
