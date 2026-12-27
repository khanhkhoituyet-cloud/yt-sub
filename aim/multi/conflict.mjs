// Chạy hai bản toSrt trên đúng những chỗ chúng quyết định khác nhau.
// node aim/multi/conflict.mjs <srt.js của A1> <srt.js của A2>
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, parse } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';

const seg = (start, end, vi) => ({ start, end, vi, orig: vi, en: vi });
const words = (s) => (s ? parse(s).flatMap((c) => c.lines.join(' ').split(' ')) : []);
const CASES = [
  ['hai câu cách nhau 0,2 giây: đủ chữ, không câu nào hiện dưới 0,7 giây', [seg(10, 12, 'Ngon quá!'), seg(10.2, 13, 'Ăn thử đi.')], (s) => words(s).length === 5 && !check(parse(s)).length],
  ['mốc bắt đầu âm: không mất câu', [seg(-0.2, 2, 'Chào mọi người.'), seg(3, 5, 'Hôm nay đi ăn phở.')], (s) => words(s).length === 8],
  ['câu ngắn nằm trong câu trước, cùng lúc: không mất chữ', [seg(1, 3, 'Không ăn cay'), seg(1.1, 3, 'Không')], (s) => words(s).length === 4],
  ['thiếu giờ kết thúc, câu dài: đủ thời gian đọc', [seg(1, NaN, 'Hôm nay mình dẫn mọi người đi ăn thử một quán phở rất ngon ở quận Ba nha mọi người.')], (s) => !check(parse(s)).length],
];
const versions = await Promise.all(process.argv.slice(2).map(async (p) => (await import(pathToFileURL(resolve(p)))).toSrt));
console.log(`| Chỗ khác nhau | ${versions.map((_, i) => `Bản ${i + 1}`).join(' | ')} |\n| --- |${versions.map(() => ' --- |').join('')}`);
for (const [name, segs, ok] of CASES) console.log(`| ${name} | ${versions.map((f) => (ok(f(segs, 'vi')) ? 'đạt' : 'không đạt')).join(' | ')} |`);
