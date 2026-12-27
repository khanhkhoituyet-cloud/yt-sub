// node aim/effort/run.mjs render <thư mục>   ghi prompt cho từng loại việc
// node aim/effort/run.mjs                    chấm các lần chạy đã lưu trong runs/<việc>/<mức>-<lần>.json
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, fix, parse } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { schemaError } from '../agent/guard.mjs';
import { openWork } from '../agent/tools.mjs';
import { promptFor, renderReports, schema as TRIAGE, score, sets } from '../p02/triage.mjs';
import { SHORT, SHORTEN, put } from '../project/pipeline.mjs';

export const LEVELS = ['low', 'medium', 'high'];
const at = (p) => new URL(p, import.meta.url).pathname;
const text = (c) => c.lines.join(' ');

// Ý phải còn trong câu ngắn. Viết trước khi chạy.
const CUES = [
  ['cooking', 2, [/300/, /kim chi/i, /chua/i]],
  ['interview', 2, [/2019/, /seven|7/i]],
  ['interview', 3, [/two tables/i, /one|coffee/i, /friends/i]],
  ['hiking', 4, [/(rẽ )?trái/i, /(đừng|không)( rẽ)? phải|phải là vực/i]],
  ['hiking', 6, [/tiền mặt/i]],
  ['hiking', 8, [/mưa/i, /(không|đừng|chớ)[^.]*suối/i]],
  ['unboxing', 2, [/1\.290\.000/, /20\s?%/, /giảm/i]],
  ['unboxing', 4, [/(không|chưa|chẳng)[^.]*sạc nhanh/i]],
  ['unboxing', 6, [/22 tiếng|22h/i]],
  ['unboxing', 9, [/mic/i, /nhỏ|không rõ/i]],
  ['long', 18, [/(không|chưa)[^.]*đường/i, /nửa ngày/i]],
  ['long', 24, [/350/, /bốn|4 người/i]],
  ['long', 36, [/30/, /chè/i]],
];
const works = Object.fromEntries([...new Set(CUES.map(([f]) => f))].map((f) => {
  const w = openWork(at(`../project/eval/files/${f}.srt`));
  w.cues = fix(w.cues);
  return [f, w];
}));
const room = (c) => Math.min(84, Math.floor(((c.end - c.start) / 1000) * 20));
const input = CUES.map(([f, n], i) => {
  const { cues } = works[f];
  return { cue: i + 1, text: text(cues[n - 1]), room: room(cues[n - 1]), before: cues[n - 2] ? text(cues[n - 2]) : '', after: cues[n] ? text(cues[n]) : '' };
});

const ROUTES = {
  'phan-loai': {
    name: 'Phân loại báo lỗi', total: sets['holdout-2'].length,
    prompt: `${renderReports(promptFor(1), sets['holdout-2'])}\nReply with one JSON object that follows this schema:\n${JSON.stringify(TRIAGE)}\n`,
    grade: (raw) => {
      const s = score(raw, sets['holdout-2']);
      return { pass: s.both, misses: s.rows.filter((r) => !(r.valid && r.category && r.priority)).map((r) => r.id) };
    },
  },
  'rut-gon': {
    name: 'Rút gọn phụ đề', total: CUES.length,
    prompt: `${SHORTEN}\n\n<cues>\n${JSON.stringify(input, null, 1)}\n</cues>\n\nReply with one JSON object that follows this schema:\n${JSON.stringify(SHORT)}\n`,
    // Đạt khi vừa chỗ, giữ số và giữ đủ ý ngay lần đầu, không tính lượt sửa lại.
    grade: (raw) => {
      let out;
      try { out = JSON.parse(raw); } catch { return { pass: 0, misses: ['không phải JSON'] }; }
      if (schemaError(SHORT, out, 'reply')) return { pass: 0, misses: ['sai schema'] };
      const misses = [];
      CUES.forEach(([f, n, must], i) => {
        const got = out.cues.find((c) => c.cue === i + 1);
        const why = !got ? 'thiếu' : !got.possible ? 'báo không rút được' : put(structuredClone(works[f]), n, got.text) ?? (must.every((m) => m.test(got.text)) ? null : `mất ý: ${got.text}`);
        if (why) misses.push(`${f} ${n}: ${why}`);
      });
      return { pass: CUES.length - misses.length, misses };
    },
  },
};

const [mode, dir] = process.argv.slice(2);
if (mode === 'render') {
  mkdirSync(dir, { recursive: true });
  for (const [id, r] of Object.entries(ROUTES)) writeFileSync(join(dir, `${id}.txt`), r.prompt);
} else {
  const cost = JSON.parse(readFileSync(at('./cost.json'), 'utf8'));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const [id, r] of Object.entries(ROUTES)) {
    console.log(`\n## ${r.name}\n\n| Effort | Từng lần (trên ${r.total}) | Trung bình | Token trung bình | Giây trung bình |\n| --- | --- | --- | --- | --- |`);
    const notes = [];
    const rows = LEVELS.map((level) => {
      const files = readdirSync(at(`./runs/${id}/`)).filter((f) => f.startsWith(`${level}-`)).sort();
      const g = files.map((f) => r.grade(readFileSync(at(`./runs/${id}/${f}`), 'utf8')));
      files.forEach((f, i) => notes.push(`- ${f}: ${g[i].misses.join('; ') || 'đúng hết'}`));
      const passes = g.map((x) => x.pass);
      const c = files.map((f) => cost[id][f.replace('.json', '')]);
      console.log(`| ${level} | ${passes.join(', ')} | ${mean(passes).toFixed(1)} | ${Math.round(mean(c.map((x) => x.tokens)))} | ${mean(c.map((x) => x.ms / 1000)).toFixed(1)} |`);
      return { level, avg: mean(passes), spread: Math.max(...passes) - Math.min(...passes) };
    });
    // Luật chọn, viết trước khi chạy: mức thấp nhất có trung bình không thua mức tốt nhất quá độ dao động giữa các lần chạy.
    const best = Math.max(...rows.map((x) => x.avg));
    const noise = Math.max(...rows.map((x) => x.spread));
    console.log(`\nChọn: ${rows.find((x) => best - x.avg <= noise).level} (dao động giữa các lần chạy: ${noise})\n\n${notes.join('\n')}`);
  }
}
