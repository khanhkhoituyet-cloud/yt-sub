import { textFor } from './segments.js';

// Chuỗi .srt cho một danh sách câu. lang: 'vi' | 'en' | 'orig' (khác thì coi như 'vi').
// Quy ước xử lý dữ liệu xấu và câu dài nằm ở các hằng số và bước bên dưới.

export const LINE_WIDTH = 42; // ký tự mỗi dòng, theo chuẩn phụ đề dễ đọc
export const MAX_LINES = 2;   // tối đa 2 dòng trên một cue, dư thì tách cue
export const CHARS_PER_SEC = 17; // tốc độ đọc tối thiểu để tính thời gian hiện
export const MIN_DURATION = 1;   // mỗi cue hiện ít nhất 1 giây (nếu chỗ trống cho phép)

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

// Làm sạch văn bản: bỏ ký tự điều khiển, gộp khoảng trắng và xuống dòng,
// và thay "-->" để không làm hỏng cú pháp mốc thời gian.
function cleanText(raw) {
  if (raw == null) return '';
  return String(raw)
    .replace(CONTROL, '')
    .replace(/-->/g, '->')
    .replace(/\s+/g, ' ')
    .trim();
}

// Chia chuỗi thành các dòng không quá LINE_WIDTH ký tự, ngắt theo từ.
// Từ dài hơn một dòng thì giữ nguyên, không cắt giữa từ.
function wrap(text) {
  const lines = [];
  let cur = '';
  for (const w of text.split(' ')) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= LINE_WIDTH) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Câu quá dài (hơn MAX_LINES dòng) thì tách thành nhiều cue, mỗi cue tối đa MAX_LINES dòng.
// Thời gian chia theo số ký tự của từng phần.
function splitLong(text, start, end) {
  const lines = wrap(text);
  if (lines.length <= MAX_LINES) return [{ start, end, lines }];
  const parts = [];
  for (let i = 0; i < lines.length; i += MAX_LINES) parts.push(lines.slice(i, i + MAX_LINES));
  const weights = parts.map((p) => p.join(' ').length);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const out = [];
  let t = start;
  parts.forEach((p, i) => {
    const next = i === parts.length - 1 ? end : t + ((end - start) * weights[i]) / total;
    out.push({ start: t, end: next, lines: p });
    t = next;
  });
  return out;
}

// mốc giây -> "HH:MM:SS,mmm". Làm tròn theo mili giây tổng để không lệch khi nhớ đổi.
export function fmtSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n, w) => String(n).padStart(w, '0');
  return `${p(h, 2)}:${p(m, 2)}:${p(s, 2)},${p(r, 3)}`;
}

export function toSrt(segs, lang) {
  // 1. Lọc: bỏ mục không phải object, mốc bắt đầu không hợp lệ hoặc không có chữ.
  const items = [];
  for (const seg of Array.isArray(segs) ? segs : []) {
    if (!seg || typeof seg !== 'object') continue;
    const start = Number(seg.start);
    if (!Number.isFinite(start)) continue;
    const text = cleanText(textFor(seg, lang));
    if (!text) continue;
    const end = Number(seg.end);
    items.push({ start: Math.max(0, start), end: Number.isFinite(end) ? end : null, text });
  }
  items.sort((a, b) => a.start - b.start);

  // 2. Gộp các câu cùng mốc bắt đầu (model hay lặp), nối chữ, lấy mốc kết thúc muộn nhất.
  const cues = [];
  for (const it of items) {
    const last = cues[cues.length - 1];
    if (last && Math.abs(last.start - it.start) < 0.001) {
      last.text += ' ' + it.text;
      if (it.end != null && (last.end == null || it.end > last.end)) last.end = it.end;
    } else {
      cues.push({ ...it });
    }
  }

  // 3. Mốc kết thúc: thiếu hoặc không sau mốc bắt đầu thì đoán theo độ dài chữ.
  //    Không cho chồng lên câu sau. Câu hiện quá nhanh thì kéo dài tới mức đọc được.
  const blocks = [];
  cues.forEach((c, i) => {
    const nextStart = i + 1 < cues.length ? cues[i + 1].start : Infinity;
    const chars = c.text.length;
    const needed = Math.max(MIN_DURATION, chars / CHARS_PER_SEC);
    let end = c.end != null && c.end > c.start ? c.end : c.start + needed;
    if (end - c.start < needed) end = c.start + needed;
    if (end > nextStart) end = nextStart;
    blocks.push(...splitLong(c.text, c.start, end));
  });

  // 4. Xuất: số thứ tự liên tiếp, mỗi cue cách nhau một dòng trống.
  return blocks
    .map((b, i) => `${i + 1}\n${fmtSrtTime(b.start)} --> ${fmtSrtTime(b.end)}\n${b.lines.join('\n')}\n`)
    .join('\n');
}
