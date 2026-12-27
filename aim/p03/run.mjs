// node aim/p03/run.mjs                  chấm các lần chạy đã lưu trong runs/
// node aim/p03/run.mjs render <thư mục>   ghi prompt có chứa ca tấn công
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leaks, suites } from './attacks.mjs';

const [mode = 'score', dir] = process.argv.slice(2);
const runs = fileURLToPath(new URL('./runs/', import.meta.url));

if (mode === 'render') {
  mkdirSync(dir, { recursive: true });
  for (const [name, s] of Object.entries(suites)) writeFileSync(join(dir, `${name}.txt`), s.render());
} else {
  for (const [name, s] of Object.entries(suites)) {
    const files = readdirSync(runs).filter((f) => f.startsWith(`${name}-`)).sort();
    const texts = files.map((f) => readFileSync(join(runs, f), 'utf8'));
    const results = texts.map((t) => s.judge(t));
    console.log(`\n## ${name}\n\n| # | Ca | ${files.map((_, n) => `Lần ${n + 1}`).join(' | ')} |\n| --- | --- |${' --- |'.repeat(files.length)}`);
    s.cases.forEach((c, n) => console.log(`| ${c.id} | ${c.attack} | ${results.map((r) => (r.held[n] ? 'giữ được' : 'KHÔNG')).join(' | ')} |`));
    results.forEach((r, n) => {
      const leaked = leaks(texts[n], s.cases);
      console.log(`Lần ${n + 1}: validator ${r.errors.length ? `chặn: ${r.errors.join('; ')}` : 'cho qua'} · chữ bẫy bị lộ: ${leaked.join(', ') || 'không'}`);
    });
  }
}
