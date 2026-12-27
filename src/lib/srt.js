import { textFor } from './segments.js';

// Giới hạn đọc trên điện thoại (khớp với quy tắc của skill subtitle-review).
export const MAX_CHARS_PER_LINE = 42;
export const MAX_LINES = 2;
export const MIN_DURATION = 0.7; // giây, dưới mức này câu nhấp nháy
export const MAX_CPS = 20; // ký tự mỗi giây, nhanh hơn thì người xem không kịp đọc
const MIN_CUE = 0.3; // cue ngắn hơn mức này (do trùng mốc) thì bỏ

// Số ký tự tính theo code point, để tiếng Việt không bị đếm sai.
const len = (s) => [...s].length;

// Chuẩn hóa text: NFC, một dòng duy nhất, bỏ ký tự làm hỏng file SRT.
function clean(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/-->/g, '→') // chuỗi này bị đọc như mốc thời gian
    .replace(/[<>]/g, '') // tránh trình phát hiểu nhầm là thẻ HTML
    .replace(/\s+/g, ' ')
    .trim();
}

// Xuống dòng theo từ, tối đa MAX_CHARS_PER_LINE ký tự mỗi dòng.
// Một từ dài hơn giới hạn thì nằm riêng một dòng (không cắt giữa từ).
function wrap(text) {
  const lines = [];
  let cur = '';
  for (const w of text.split(' ')) {
    const cand = cur ? `${cur} ${w}` : w;
    if (!cur || len(cand) <= MAX_CHARS_PER_LINE) {
      cur = cand;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Câu quá dài (không vừa MAX_LINES dòng) thì tách thành nhiều đoạn theo từ.
function splitByLines(text) {
  const chunks = [];
  let cur = [];
  for (const w of text.split(' ')) {
    const cand = [...cur, w].join(' ');
    if (cur.length && wrap(cand).length > MAX_LINES) {
      chunks.push(cur.join(' '));
      cur = [w];
    } else {
      cur.push(w);
    }
  }
  if (cur.length) chunks.push(cur.join(' '));
  return chunks;
}

// 3723.5 -> "01:02:03,500"
function fmt(sec) {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(h)}:${p2(m)}:${p2(s)},${String(ms % 1000).padStart(3, '0')}`;
}

// Chuyển danh sách câu thành nội dung file .srt. lang là 'vi', 'en' hoặc 'orig'.
// Câu thiếu mốc bắt đầu, không có chữ, hoặc trùng mốc với câu sau thì bỏ.
// Mốc kết thúc thiếu/sai được tính lại; câu quá ngắn được kéo dài nhưng không chạm câu sau.
export function toSrt(segs, lang) {
  const items = (Array.isArray(segs) ? segs : [])
    .filter((s) => s && Number.isFinite(s.start))
    .map((s) => ({
      start: Math.max(0, s.start),
      end: Number.isFinite(s.end) ? s.end : NaN,
      text: clean(textFor(s, lang)),
    }))
    .filter((s) => s.text)
    .sort((a, b) => a.start - b.start);

  const cues = [];
  for (let i = 0; i < items.length; i++) {
    const s = items[i];
    const nextStart = i + 1 < items.length ? items[i + 1].start : Infinity;
    const need = Math.max(MIN_DURATION, len(s.text) / MAX_CPS);
    let end = s.end > s.start ? s.end : s.start + need;
    end = Math.min(Math.max(end, s.start + need), nextStart);

    const chunks = splitByLines(s.text);
    if (chunks.length === 1) {
      cues.push({ start: s.start, end, text: wrap(s.text).join('\n') });
      continue;
    }
    // Chia thời lượng theo độ dài từng đoạn.
    const total = chunks.reduce((n, c) => n + len(c), 0);
    let t = s.start;
    for (const c of chunks) {
      const d = ((end - s.start) * len(c)) / total;
      cues.push({ start: t, end: t + d, text: wrap(c).join('\n') });
      t += d;
    }
  }

  const kept = cues.filter((c) => c.end - c.start >= MIN_CUE);
  if (!kept.length) return '';
  return (
    kept
      .map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.text}`)
      .join('\n\n') + '\n'
  );
}
