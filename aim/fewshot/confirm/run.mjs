// Lượt xác nhận. node aim/fewshot/confirm/run.mjs <bước>
//   blind    ghi bản không nhãn cho người gán nhãn thứ hai
//   keep     giữ các mục hai bên gán giống nhau, bỏ mục trùng với bộ cũ, ghi holdout.json
//   prompts  ghi hai prompt
//   (trống)  chấm và áp mức đã đặt
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { EXAMPLES, HOLDOUT } from '../cases.mjs';

const at = (f) => new URL(f, import.meta.url);
const json = (f) => JSON.parse(readFileSync(at(f), 'utf8'));
const norm = (s) => String(s).normalize('NFC').toLowerCase().replace(/[.,!?"“”]/g, '').replace(/\s+/g, ' ').trim();
const any = (want, got) => [want].flat().some((w) => norm(w) === norm(got));
const right = (c, r) => !!r && r.type === c.type && r.level === c.level && any(c.from, r.from) && any(c.to, r.to);
const items = (list) => list.map((c, i) => `<item id="${i + 1}">\nPhụ đề: ${c.line}\nGóp ý: ${c.note}\n</item>`).join('\n');
const ask = (n) => `\nTrả về đúng một object JSON: {"rows":[{"id":1,"type":"...","from":"...","to":"...","level":"..."}]}, đủ ${n} mục.\n\n`;
const base = readFileSync(at('../prompt.md'), 'utf8');
const step = process.argv[2];

if (step === 'blind') {
  const all = json('./written.json');
  writeFileSync(at('./label.prompt.md'), `${base}${readFileSync(at('../rules.md'), 'utf8')}${ask(all.length)}${items(all)}\n`);
} else if (step === 'keep') {
  const second = new Map(json('./second.json').rows.map((r) => [r.id, r]));
  const old = new Set([...EXAMPLES, ...HOLDOUT].map((c) => norm(c[0])));
  const all = json('./written.json');
  const kept = all.filter((c, i) => right(c, second.get(i + 1)) && c.from.every((f) => norm(c.line).includes(norm(f))) && !old.has(norm(c.line)));
  writeFileSync(at('./holdout.json'), `${JSON.stringify(kept, null, 1)}\n`);
  console.log(`giữ ${kept.length}/${all.length}`, Object.groupBy ? Object.fromEntries(Object.entries(Object.groupBy(kept, (c) => c.type)).map(([k, v]) => [k, v.length])) : '');
} else if (step === 'prompts') {
  const list = json('./holdout.json');
  // Phần ví dụ lấy nguyên từ prompt của bài trước.
  const shots = readFileSync(at('../runs/few-shot.prompt.md'), 'utf8').match(/\n<examples>[\s\S]*<\/examples>\n/)[0];
  for (const [arm, extra] of [['zero-shot', ''], ['few-shot', shots]]) writeFileSync(at(`./runs/${arm}.prompt.md`), `${base}${extra}${ask(list.length)}${items(list)}\n`);
} else {
  const list = json('./holdout.json');
  const hits = (arm) => [1, 2, 3].filter((n) => existsSync(at(`./runs/${arm}-${n}.json`))).map((n) => {
    const rows = new Map(json(`./runs/${arm}-${n}.json`).rows.map((r) => [r.id, r]));
    return list.map((c, i) => +right(c, rows.get(i + 1)));
  });
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const [zero, few] = [hits('zero-shot'), hits('few-shot')];
  console.log('không ví dụ', zero.map(sum), '| 5 ví dụ', few.map(sum), `| mỗi lần ${list.length} mục`);
  if (zero.length === 3 && few.length === 3) {
    // Chênh lệch của từng mục, trung bình qua 3 lần. Lấy mẫu lại theo mục, hạt giống cố định.
    const diff = list.map((_, i) => (sum(few.map((r) => r[i])) - sum(zero.map((r) => r[i]))) / 3);
    let seed = 20261229;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    const means = Array.from({ length: 10000 }, () => sum(diff.map(() => diff[Math.floor(rand() * diff.length)])) / diff.length).sort((a, b) => a - b);
    const gain = sum(diff) / diff.length;
    const pct = (x) => `${(x * 100).toFixed(1)}`;
    console.log(`tăng ${pct(gain)} điểm phần trăm, khoảng 95%: ${pct(means[250])} tới ${pct(means[9749])}`);
    console.log(gain >= 0.05 && means[250] > 0 ? 'ĐẠT mức đã đặt' : 'CHƯA ĐẠT mức đã đặt');
  }
}
