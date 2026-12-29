// node aim/fewshot/run.mjs prompts   ghi ba prompt ra runs/<cách>.prompt.md
// node aim/fewshot/run.mjs           chấm mọi runs/<cách>-<lần>.json
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { EXAMPLES, HOLDOUT } from './cases.mjs';

const at = (f) => new URL(f, import.meta.url);
const read = (f) => readFileSync(at(f), 'utf8');
const ARMS = { 'zero-shot': 'không ví dụ', 'few-shot': '5 ví dụ', rules: 'viết quy ước thành luật, không ví dụ' };
const TYPES = ['so', 'nghia', 'thieu', 'ten', 'giong'];
const show = ([line, note], i) => `<item id="${i + 1}">\nPhụ đề: ${line}\nGóp ý: ${note}\n</item>`;

if (process.argv[2] === 'prompts') {
  const shots = `\n<examples>\n${EXAMPLES.map((e) => `Phụ đề: ${e[0]}\nGóp ý: ${e[1]}\n→ ${JSON.stringify({ type: e[2], from: e[3], to: e[4], level: e[5] })}`).join('\n\n')}\n</examples>\n`;
  for (const [arm, extra] of [['zero-shot', ''], ['few-shot', shots], ['rules', read('./rules.md')]]) {
    writeFileSync(at(`./runs/${arm}.prompt.md`), `${read('./prompt.md')}${extra}\nTrả về đúng một object JSON: {"rows":[{"id":1,"type":"...","from":"...","to":"...","level":"..."}]}, đủ ${HOLDOUT.length} mục.\n\n${HOLDOUT.map(show).join('\n')}\n`);
  }
} else {
  const norm = (s) => String(s).normalize('NFC').toLowerCase().replace(/[.,!?"“”]/g, '').replace(/\s+/g, ' ').trim();
  const any = (want, got) => [want].flat().some((w) => norm(w) === norm(got));
  const out = [];
  for (const arm of Object.keys(ARMS)) {
    for (let n = 1; existsSync(at(`./runs/${arm}-${n}.json`)); n++) {
      const rows = new Map(JSON.parse(read(`./runs/${arm}-${n}.json`)).rows.map((r) => [r.id, r]));
      const hit = { arm, run: n, all: 0, type: 0, span: 0, level: 0, schema: 0, wrong: [] };
      HOLDOUT.forEach(([, , type, from, to, level], i) => {
        const r = rows.get(i + 1) ?? {};
        const ok = { type: r.type === type, span: any(from, r.from) && any(to, r.to), level: r.level === level };
        hit.schema += TYPES.includes(r.type) && ['chan', 'nen'].includes(r.level) && !!r.from && !!r.to;
        for (const k in ok) hit[k] += ok[k];
        if (ok.type && ok.span && ok.level) hit.all++; else hit.wrong.push(i + 1);
      });
      out.push({ ...hit, wrong: hit.wrong.join(' ') });
    }
  }
  console.table(out);
  const all = (arm) => out.filter((o) => o.arm === arm).map((o) => o.all);
  const [a, b] = [all('zero-shot'), all('few-shot')];
  if (a.length === 3 && b.length === 3) console.log(Math.min(...b) > Math.max(...a) ? 'Đạt mức đã đặt: lần kém nhất có ví dụ vẫn hơn lần tốt nhất không ví dụ.' : 'Chưa đạt mức đã đặt.');
}
