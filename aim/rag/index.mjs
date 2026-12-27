// Cắt tài liệu thành đoạn nhỏ, giữ nguồn, rồi tìm bằng BM25. Không cần thư viện hay API.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
// Chỉ lấy tài liệu của dự án. README của chính bài này không vào, để không tự trích mình.
export const SOURCES = {
  app: ['README.md', 'docs/huong-dan.md'],
  all: ['README.md', 'docs/huong-dan.md', '.claude/skills/subtitle-review/SKILL.md', '.claude/skills/subtitle-review/references/reading-rules.md',
    'aim/p01/README.md', 'aim/p02/README.md', 'aim/p03/README.md', 'aim/skill/README.md', 'aim/mcp/README.md', 'aim/agent/README.md', 'aim/multi/README.md', 'aim/orchestrator/README.md'],
};
export const MAX_CHARS = 900;

// Đoạn được cắt theo tiêu đề. Mục quá dài thì cắt tiếp ở ranh giới dòng, bảng được chép lại dòng đầu.
export function chunk(source, text, date) {
  const out = [];
  const path = [];
  let lines = [];
  let from = 1;
  let fence = false;
  const flush = () => {
    const body = lines.join('\n').trim();
    if (body) {
      const title = path.filter(Boolean).join(' > ');
      const head = lines.findIndex((l, i) => /^\|/.test(l) && /^\|[\s:|-]+$/.test(lines[i + 1] ?? ''));
      const header = head >= 0 ? lines.slice(head, head + 2) : [];
      let part = [];
      let size = 0;
      const push = () => { if (part.some((l) => l.trim())) out.push({ id: `${source}#${out.length + 1}`, source, title, date, line: from, text: part.join('\n').trim() }); };
      lines.forEach((l, i) => {
        if (size + l.length > MAX_CHARS && size) {
          push();
          part = /^\|/.test(l) && i > head + 1 ? [...header] : [];
          size = part.join('').length;
        }
        part.push(l);
        size += l.length;
      });
      push();
    }
    lines = [];
  };
  text.split(/\r?\n/).forEach((l, i) => {
    if (/^```/.test(l)) fence = !fence;
    const h = !fence && /^(#{1,4})\s+(.*)/.exec(l);
    if (h) {
      flush();
      path.length = h[1].length - 1;
      path[h[1].length - 1] = h[2];
      from = i + 1;
    } else lines.push(l);
  });
  flush();
  return out;
}

const dateOf = (file) => {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cs', '--', file], { cwd: ROOT, encoding: 'utf8' }).trim() || 'chưa rõ';
  } catch {
    return 'chưa rõ';
  }
};
export const load = (files = SOURCES.all) => files.flatMap((f) => chunk(f, readFileSync(`${ROOT}${f}`, 'utf8'), dateOf(f)));

// Bỏ dấu để người gõ không dấu vẫn tìm được. Ghép thêm cặp hai tiếng vì từ tiếng Việt hay có hai tiếng.
export function tokens(s) {
  const w = s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').match(/[a-z0-9^]+/g) ?? [];
  return [...w, ...w.slice(1).map((x, i) => `${w[i]}_${x}`)];
}

export function buildIndex(chunks) {
  const docs = chunks.map((c) => {
    const tf = new Map();
    // Tên mục đi kèm nội dung, để đoạn cắt ra không mất ngữ cảnh.
    const all = tokens(`${c.title}\n${c.text}`);
    for (const t of all) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { c, tf, n: all.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avg = docs.reduce((s, d) => s + d.n, 0) / docs.length;
  return (query, k = 5) => {
    const q = new Set(tokens(query));
    return docs.map(({ c, tf, n }) => {
      let score = 0;
      for (const t of q) {
        const f = tf.get(t);
        if (f) score += Math.log(1 + (docs.length - df.get(t) + 0.5) / (df.get(t) + 0.5)) * ((f * 2.2) / (f + 1.2 * (0.25 + (0.75 * n) / avg)));
      }
      return { ...c, score: Math.round(score * 100) / 100 };
    }).filter((c) => c.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
  };
}
