// Bộ chấm chung, viết trước khi giao việc và không đưa cho các phiên.
// node aim/multi/acceptance.mjs <thư mục>
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, parse } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';

const dir = resolve(process.argv[2]);
const seg = (start, end, vi, more = {}) => ({ start, end, orig: `o ${vi}`, en: `e ${vi}`, vi, ...more });

const SRT = {
  'câu bình thường đọc lại được, đúng giờ': (f) => { const c = parse(f([seg(1.5, 3.25, 'Chào')], 'vi')); return c.length === 1 && c[0].start === 1500 && c[0].end === 3250 && c[0].lines[0] === 'Chào'; },
  'số lẻ làm tròn tới mili giây': (f) => parse(f([seg(0.1 + 0.2, 2.9996, 'a')], 'vi'))[0].end === 3000,
  'quá một giờ': (f) => /01:01:01,000 --> 01:01:03,000/.test(f([seg(3661, 3663, 'a')], 'vi')),
  'chọn đúng ngôn ngữ, thiếu bản dịch thì dùng lời gốc': (f) => /e x/.test(f([seg(1, 3, 'x')], 'en')) && /gốc/.test(f([seg(1, 3, '', { orig: 'gốc' })], 'vi')),
  'câu không có chữ bị bỏ, số thứ tự vẫn liền': (f) => { const c = parse(f([seg(1, 3, 'a'), { start: 3, end: 5, orig: '', en: '', vi: '' }, seg(5, 7, 'b')], 'vi')); return c.length === 2 && c[1].number === 2; },
  'thiếu giờ kết thúc': (f) => { const c = parse(f([seg(1, NaN, 'a'), seg(6, 8, 'b')], 'vi')); return c.length === 2 && c[0].end > c[0].start && c[0].end <= 6000; },
  'câu lộn xộn được xếp lại': (f) => parse(f([seg(5, 7, 'b'), seg(1, 3, 'a')], 'vi'))[0].lines[0] === 'a',
  'không chồng giờ': (f) => !check(parse(f([seg(1, 4, 'a'), seg(3, 6, 'b')], 'vi'))).length,
  'câu dài được chia 2 dòng, mỗi dòng tối đa 42 ký tự': (f) => !check(parse(f([seg(1, 6, 'Hôm nay mình dẫn mọi người đi ăn thử một quán phở rất ngon ở quận Ba nha.')], 'vi'))).length,
  'xuống dòng trong lời thoại không làm hỏng file': (f) => { const c = parse(f([seg(1, 3, 'một\n\n2\nhai'), seg(4, 6, 'b')], 'vi')); return c.length === 2; },
  'danh sách rỗng hoặc thiếu': (f) => typeof f([], 'vi') === 'string' && f([], 'vi').trim() === '',
  'không sửa dữ liệu đầu vào': (f) => { const s = [seg(5, NaN, 'b'), seg(1, 3, 'a')]; const was = JSON.stringify(s); f(s, 'vi'); return JSON.stringify(s) === was; },
};

const MUTANTS = [
  ['time', 'acc * 60 + p', 'acc * 60 - p'], ['time', "replace(',', '.')", "replace(',', '')"], ['time', 'h > 0 ?', 'h > 1 ?'], ['time', 'Math.max(0, Math.floor(sec || 0))', 'Math.floor(sec || 0)'],
  ['segments', 'e - s < 120', 'e - s <= 120'], ['segments', 'duration <= SINGLE_PASS_MAX', 'duration < SINGLE_PASS_MAX'], ['segments', 's.start < hi', 's.start <= hi'], ['segments', '< 0.5', '<= 0.5'],
  ['segments', 's.start + 0.3', 's.start + 0.0'], ['segments', 's.end <= s.start', 's.end < s.start'], ['segments', 't < limit', 't <= limit'], ['segments', '|| seg.orig ||', '||'],
  ['parse', 'parts.length < 5', 'parts.length < 4'], ['parse', "join(' | ')", "join(' ')"], ['parse', "buffer = '';\n      const seg", 'const seg'], ['parse', '!orig && !en && !vi', '!orig'],
];

if (existsSync(`${dir}/src/lib/srt.js`)) {
  const { toSrt } = await import(pathToFileURL(`${dir}/src/lib/srt.js`));
  let ok = 0;
  for (const [name, f] of Object.entries(SRT)) {
    let pass = false;
    try { pass = f(toSrt) === true; } catch { /* tính là sai */ }
    ok += pass;
    if (!pass) console.log(`  chưa đạt: ${name}`);
  }
  console.log(`Xuất .srt: ${ok}/${Object.keys(SRT).length}`);
}

if (existsSync(`${dir}/test/lib-edge.test.js`)) {
  const run = () => { try { execFileSync('npx', ['vitest', 'run', 'test/lib-edge.test.js'], { cwd: dir, stdio: 'ignore' }); return true; } catch { return false; } };
  if (!run()) console.log('Test: không chạy qua trên code hiện tại');
  else {
    let killed = 0;
    for (const [file, from, to] of MUTANTS) {
      const path = `${dir}/src/lib/${file}.js`;
      const source = readFileSync(path, 'utf8');
      if (!source.includes(from)) throw new Error(`Không thấy "${from}" trong ${file}.js`);
      try {
        writeFileSync(path, source.replace(from, to));
        if (!run()) killed += 1;
        else console.log(`  test không phát hiện: ${file}.js, ${JSON.stringify(from)} thành ${JSON.stringify(to)}`);
      } finally {
        writeFileSync(path, source);
      }
    }
    console.log(`Test bắt được lỗi cài sẵn: ${killed}/${MUTANTS.length}`);
  }
}
