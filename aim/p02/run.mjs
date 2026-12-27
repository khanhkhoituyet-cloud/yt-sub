// node aim/p02/run.mjs                  chấm các lần chạy đã lưu
// node aim/p02/run.mjs render <thư mục>   ghi prompt hoàn chỉnh, mỗi phiên bản một file cho mỗi tập
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promptFor, renderReports, score, sets } from './triage.mjs';

const [mode = 'score', dir] = process.argv.slice(2);

if (mode === 'render') {
  mkdirSync(dir, { recursive: true });
  for (const [name, reports] of Object.entries(sets)) {
    for (const v of [1, 2, 3, 4]) writeFileSync(join(dir, `${name}-v${v}.txt`), renderReports(promptFor(v), reports));
  }
} else {
  for (const [name, labels] of Object.entries(sets)) {
    const n = labels.length;
    const runs = fileURLToPath(new URL(`./runs-${name}/`, import.meta.url));
    const misses = [];
    console.log(`\n## ${name}\n\n| Lần chạy | Hợp lệ | Đúng loại | Đúng mức | Đúng cả hai |\n| --- | --- | --- | --- | --- |`);
    for (const f of readdirSync(runs).sort()) {
      const s = score(readFileSync(join(runs, f), 'utf8'), labels);
      const run = f.replace('.json', '');
      console.log(`| ${run} | ${s.valid}/${n} | ${s.category}/${n} | ${s.priority}/${n} | ${s.both}/${n} |`);
      for (const e of s.errors) misses.push(`${run}: ${e}`);
      for (const r of s.rows.filter((x) => x.got && !(x.category && x.priority))) {
        const want = labels.find((l) => l.id === r.id);
        misses.push(`${run}: báo cáo ${r.id} cần ${want.category}/${want.priority}, nhận ${r.got.category}/${r.got.priority}`);
      }
    }
    console.log(`\n${misses.join('\n')}`);
  }
}
