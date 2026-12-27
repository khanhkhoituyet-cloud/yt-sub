// node aim/skill/score-outcome.mjs   so file phụ đề đã sửa với file gốc
import { readdirSync, readFileSync } from 'node:fs';
import { check, parse } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';

const url = (p) => new URL(p, import.meta.url);
const read = (p) => parse(readFileSync(url(p), 'utf8'));
const words = (cues) => cues.map((c) => c.lines.join(' ')).join(' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const secs = (ms) => `${(ms / 1000).toFixed(1)} giây`;

// Câu cuối của mỗi file mẫu không cần sửa, nên giờ bắt đầu của nó cho biết phụ đề bị trôi bao nhiêu.
const drift = (src, out) => Math.abs(out.at(-1).start - Math.max(...src.map((c) => c.start)));
function kept(src, out) {
  const pool = words(out);
  const all = words(src);
  const hit = all.filter((w) => {
    const i = pool.indexOf(w);
    if (i >= 0) pool.splice(i, 1);
    return i >= 0;
  });
  return Math.round((100 * hit.length) / all.length);
}

console.log('| Cách làm | File | Lỗi còn lại | Câu cuối lệch | Giữ nguyên chữ |\n| --- | --- | --- | --- | --- |');
for (const dir of readdirSync(url('./outcome/')).sort()) {
  for (const f of readdirSync(url(`./outcome/${dir}/`)).sort()) {
    const src = read(`./fixtures/${f.replace(/^\d+-/, '')}`);
    const out = read(`./outcome/${dir}/${f}`);
    console.log(`| ${dir} | ${f} | ${check(out).length} | ${secs(drift(src, out))} | ${kept(src, out)}% |`);
  }
}
