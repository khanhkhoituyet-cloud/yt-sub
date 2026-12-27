import { textFor } from './segments.js';

// Giới hạn đọc trên điện thoại, cùng số với bộ kiểm trong .claude/skills/subtitle-review.
const LINE_MAX = 42; // ký tự mỗi dòng
const LINES_MAX = 2; // dòng mỗi câu phụ đề
const MIN_SEC = 0.7; // thời gian hiện tối thiểu
const CPS = 20; // ký tự đọc được mỗi giây
const FALLBACK_SEC = 3; // câu thiếu hoặc sai mốc kết thúc
const MERGE_GAP = 0.3; // hai câu bắt đầu cách nhau dưới mốc này thì gộp

const len = (s) => [...s].length;

// Số từ dữ liệu model: rỗng, null, bool là không hợp lệ (NaN).
const num = (v) => (v == null || v === '' || typeof v === 'boolean' ? NaN : Number(v));

// Một dòng, khoảng trắng gọn, không có "-->" (làm hỏng file .srt) và không có dòng trống.
function clean(raw) {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/-->/g, '->')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

// Ngắt dòng theo từ, mỗi dòng tối đa LINE_MAX ký tự. Từ dài hơn một dòng thì cắt.
function wrap(text) {
  const lines = [];
  let cur = '';
  for (const word of text.split(' ').filter(Boolean)) {
    let w = word;
    while (len(w) > LINE_MAX) {
      const chars = [...w];
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      lines.push(chars.slice(0, LINE_MAX).join(''));
      w = chars.slice(LINE_MAX).join('');
    }
    if (!cur) cur = w;
    else if (len(cur) + 1 + len(w) <= LINE_MAX) cur += ` ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Câu quá dài (hơn LINES_MAX dòng) được chia thành nhiều phụ đề,
// thời gian chia theo số ký tự của mỗi phần.
function splitItem(it) {
  const lines = wrap(it.text);
  const groups = [];
  for (let i = 0; i < lines.length; i += LINES_MAX) groups.push(lines.slice(i, i + LINES_MAX));
  const weights = groups.map((g) => len(g.join(' ')));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const span = it.end - it.start;
  let acc = 0;
  return groups.map((g, i) => {
    const start = i === 0 ? it.start : it.start + (span * acc) / total;
    acc += weights[i];
    const end = i === groups.length - 1 ? it.end : it.start + (span * acc) / total;
    return { start, end, lines: g, text: g.join(' ') };
  });
}

// giây -> "HH:MM:SS,mmm"
function stamp(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(h)}:${p2(m)}:${p2(s)},${String(ms % 1000).padStart(3, '0')}`;
}

// Chuyển danh sách câu thành nội dung file .srt. lang: 'vi' | 'en' | 'orig'.
export function toSrt(segs, lang) {
  if (!Array.isArray(segs)) return '';

  // 1. Lọc dữ liệu xấu: mốc bắt đầu không hợp lệ hoặc âm, chữ rỗng.
  const items = [];
  for (const s of segs) {
    if (!s || typeof s !== 'object') continue;
    const start = num(s.start);
    if (!Number.isFinite(start) || start < 0) continue;
    let end = num(s.end);
    if (!Number.isFinite(end) || end <= start) end = start + FALLBACK_SEC;
    const text = clean(textFor(s, lang));
    if (!text) continue;
    items.push({ start, end, text });
  }

  // 2. Sắp xếp theo thời gian. Hai câu gần như cùng lúc thì gộp chữ vào một câu,
  //    để không mất nội dung và không tạo phụ đề có độ dài bằng 0.
  items.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const it of items) {
    const prev = merged[merged.length - 1];
    if (prev && it.start - prev.start < MERGE_GAP) {
      if (prev.text !== it.text && !prev.text.includes(it.text)) prev.text += ` ${it.text}`;
      prev.end = Math.max(prev.end, it.end);
    } else {
      merged.push({ ...it });
    }
  }

  // 3. Chia câu dài thành phụ đề, rồi cắt mốc kết thúc để không chồng lên câu sau.
  const cues = merged.flatMap(splitItem);
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const next = cues[i + 1];
    const cap = next ? next.start : Infinity;
    if (c.end > cap) c.end = cap;
    // Đủ thời gian đọc nếu còn chỗ trước câu sau.
    const need = Math.max(MIN_SEC, len(c.text) / CPS);
    if (c.end - c.start < need) c.end = Math.min(c.start + need, cap);
  }

  if (!cues.length) return '';
  return cues
    .map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.lines.join('\n')}\n`)
    .join('\n');
}
