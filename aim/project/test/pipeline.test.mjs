import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { check } from '../../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { scripted } from '../../agent/models.mjs';
import { Trace } from '../../agent/trace.mjs';
import { Budget } from '../../orchestrator/ask.mjs';
import { put, review, start } from '../pipeline.mjs';

const dir = mkdtempSync(`${tmpdir()}/soat-`);
const write = (name, s) => { writeFileSync(`${dir}/${name}.srt`, s); return start({ runId: '1', file: `${dir}/${name}.srt` }); };
const LONG = 'Mình cần 300 gram thịt heo và hai chén kim chi thật chua nha mọi người.';
const srt = (t = LONG) => `1\n00:00:01,000 --> 00:00:03,000\n${t}\n\n2\n00:00:03,000 --> 00:00:05,000\nXong rồi đó.\n`;
const short = (text, possible = true) => ({ cues: [{ cue: 1, text, possible }] });
const same = { cues: [{ cue: 1, same: true, lost: '' }] };
const GOOD = '300 gram thịt heo và hai chén kim chi.';
const go = async (state, { main = [short(GOOD)], judge = [same], agent = [], approve = async () => true, budget = {} } = {}) => {
  const models = { main: scripted(main), judge: scripted(judge), agent: scripted(agent) };
  const out = [];
  const ctx = { budget: new Budget(budget), trace: new Trace('t'), wait: async () => {} };
  const p = check(state.work.cues);
  await review(state, { models, readProblems: async () => ({ cues: state.work.cues.length, problem_count: p.length }), approve, publish: (s) => out.push(s) }, ctx);
  return { state, models, out, ctx };
};

test('file đã tốt thì không gọi model lần nào', async () => {
  const r = await go(write('tot', srt('Xin chào.')));
  assert.deepEqual([r.state.status, r.ctx.budget.used.calls], ['clean', 0]);
});
test('chỉ sai giờ thì code sửa, không gọi model rút gọn', async () => {
  const r = await go(write('gio', '1\n00:00:01,000 --> 00:00:04,000\nXin chào.\n\n2\n00:00:03,000 --> 00:00:05,000\nXong rồi đó.\n'));
  assert.deepEqual([r.state.status, r.ctx.budget.used.calls], ['published', 0]);
});
test('câu khó được rút gọn, kiểm nghĩa, người duyệt rồi mới ghi', async () => {
  const r = await go(write('kho', srt()));
  assert.deepEqual([r.state.status, r.out.length, check(r.state.work.cues).length, r.ctx.budget.used.calls], ['published', 1, 0, 2]);
});
test('không ai duyệt thì không ghi gì', async () => {
  const r = await go(write('cho', srt()), { approve: async () => false });
  assert.deepEqual([r.state.status, r.out.length], ['waiting', 0]);
});
test('đổi số thì bị từ chối, bản đang sửa giữ nguyên', () => {
  const s = write('so', srt());
  assert.match(put(s.work, 1, '30 gram thịt heo và hai chén kim chi.'), /numbers must stay 300/);
  assert.equal(s.work.cues[0].lines[0], LONG);
});
test('mất ý quan trọng thì rút gọn lại một lần, vẫn mất thì báo cho người', async () => {
  const lost = { cues: [{ cue: 1, same: false, lost: 'thật chua' }] };
  const r = await go(write('nghia', srt()), { main: [short(GOOD), short('300 gram thịt heo, hai chén kim chi.')], judge: [lost, lost] });
  assert.deepEqual([r.models.main.requests.length, r.models.judge.requests.length, r.state.meaning], [2, 2, [{ cue: 1, lost: 'thật chua' }]]);
});
test('không đủ chỗ thì giao cho người, không gọi agent', async () => {
  const r = await go(write('chat', srt()), { main: [short('', false)] });
  assert.deepEqual([Object.keys(r.state.cannot), r.models.agent.requests.length], [['1'], 0]);
});
test('dừng giữa chừng rồi chạy tiếp thì không làm lại bước đã xong', async () => {
  const s = write('tiep', srt());
  const a = await go(s, { judge: [Object.assign(new Error('HTTP 401'), { status: 401 })] });
  assert.deepEqual([a.state.status, a.state.done], ['stopped', ['kiểm', 'sửa bằng code', 'rút gọn', 'agent']]);
  const b = await go(JSON.parse(JSON.stringify(a.state)));
  assert.deepEqual([b.state.status, b.models.main.requests.length], ['published', 0]);
});
test('hết ngân sách thì dừng và giữ bản đang có', async () => {
  const r = await go(write('het', srt()), { budget: { calls: 1 } });
  assert.deepEqual([r.state.status, r.out.length], ['stopped', 0]);
});
