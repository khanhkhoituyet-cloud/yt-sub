// node aim/orchestrator/calibration/agree.mjs judge <cầu nối|claude>  model chấm 30 câu
// node aim/orchestrator/calibration/agree.mjs                         so điểm của model với điểm của người trong dk.csv
import { readFileSync, writeFileSync } from 'node:fs';
import { bridge, claudeCli } from '../../agent/models.mjs';
import { Trace } from '../../agent/trace.mjs';
import { Budget, ask } from '../ask.mjs';
import { JUDGE, SCORES, show } from '../review.mjs';

const at = (f) => new URL(f, import.meta.url);
const items = JSON.parse(readFileSync(at('./items.json'), 'utf8'));

if (process.argv[2] === 'judge') {
  const model = process.argv[3] === 'claude' ? claudeCli() : bridge(process.argv[3]);
  const findings = items.map((i) => ({ line: i.line, quote: i.vi, why: i.why, fix: i.fix }));
  const input = `${show({ about: 'Unrelated lines from different English videos.', lines: items })}\n<findings>\n${JSON.stringify(findings, null, 1)}\n</findings>`;
  const { scores } = await ask(model, { step: 'judge', system: JUDGE, input, schema: SCORES }, { budget: new Budget(), trace: new Trace('calibration') });
  model.end?.();
  writeFileSync(at('./judge.json'), `${JSON.stringify(scores, null, 1)}\n`);
} else {
  const judge = new Map(JSON.parse(readFileSync(at('./judge.json'), 'utf8')).map((s) => [s.line, s]));
  // Hai cột cuối là phần người chấm, nên chỉ cần đọc từ cuối dòng.
  const human = readFileSync(at('./dk.csv'), 'utf8').trim().split(/\r?\n/).slice(1)
    .map((row) => { const [real, fix] = row.split(/[,;]/).slice(-2).map((v) => v.trim().toLowerCase()); return { line: Number.parseInt(row, 10), real, fix }; });
  const yes = { c: true, k: false };
  for (const [name, mine, theirs] of [['lỗi có thật', 'real', 'real'], ['câu đề xuất đúng', 'fix', 'fix_ok']]) {
    const pairs = human.filter((h) => h[mine] in yes && judge.has(h.line)).map((h) => [yes[h[mine]], judge.get(h.line)[theirs], h.line]);
    if (!pairs.length) { console.log(`${name}: chưa có điểm của người. Điền c hoặc k vào dk.csv.`); continue; }
    const same = pairs.filter(([a, b]) => a === b).length / pairs.length;
    const rate = (k) => pairs.filter((p) => p[k]).length / pairs.length;
    const chance = rate(0) * rate(1) + (1 - rate(0)) * (1 - rate(1));
    const kappa = chance === 1 ? 1 : (same - chance) / (1 - chance);
    console.log(`${name}: ${pairs.length} câu, trùng ${(same * 100).toFixed(0)}%, kappa ${kappa.toFixed(2)}, lệch ở câu ${pairs.filter(([a, b]) => a !== b).map((p) => p[2]).join(', ') || 'không có'}`);
  }
}
