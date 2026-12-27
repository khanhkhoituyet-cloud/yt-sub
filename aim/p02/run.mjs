// node aim/p02/run.mjs                  chấm các lần chạy đã lưu trong runs/
// node aim/p02/run.mjs render <thư mục>   ghi prompt hoàn chỉnh của từng phiên bản
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdout, promptFor, renderReports, score } from './triage.mjs';

const [mode = 'score', dir] = process.argv.slice(2);
const runs = fileURLToPath(new URL('./runs/', import.meta.url));

if (mode === 'render') {
  mkdirSync(dir, { recursive: true });
  for (const v of [1, 2]) writeFileSync(join(dir, `v${v}.txt`), renderReports(promptFor(v), holdout));
} else {
  const n = holdout.length;
  console.log('| Lần chạy | Hợp lệ | Đúng loại | Đúng mức | Đúng cả hai |\n| --- | --- | --- | --- | --- |');
  const misses = [];
  for (const f of readdirSync(runs).sort()) {
    const s = score(readFileSync(join(runs, f), 'utf8'), holdout);
    console.log(`| ${f.replace('.json', '')} | ${s.valid}/${n} | ${s.category}/${n} | ${s.priority}/${n} | ${s.both}/${n} |`);
    for (const e of s.errors) misses.push(`${f}: ${e}`);
    for (const r of s.rows.filter((x) => x.got && !(x.category && x.priority))) {
      const want = holdout.find((h) => h.id === r.id);
      misses.push(`${f}: báo cáo ${r.id} cần ${want.category}/${want.priority}, nhận ${r.got.category}/${r.got.priority}`);
    }
  }
  console.log(`\n${misses.join('\n')}`);
}
