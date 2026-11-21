import { parseTs } from './time.js';

// Một dòng: START|END|GỐC|ENGLISH|VIETNAMESE
export function parseLine(line) {
  const clean = String(line)
    .trim()
    .replace(/^[-*•]\s*/, '')
    .replace(/^`+|`+$/g, '');
  if (!clean || !clean.includes('|')) return null;
  const parts = clean.split('|').map((p) => p.trim());
  if (parts.length < 5) return null;

  const start = parseTs(parts[0]);
  const end = parseTs(parts[1]);
  if (!Number.isFinite(start)) return null;

  // Nếu model lỡ dùng "|" trong câu gốc, gộp phần thừa vào câu gốc.
  const vi = parts[parts.length - 1];
  const en = parts[parts.length - 2];
  const orig = parts.slice(2, parts.length - 2).join(' | ');
  if (!orig && !en && !vi) return null;

  return { start, end: Number.isFinite(end) ? end : NaN, orig, en, vi };
}

// Bộ đọc cho dữ liệu stream: nhận từng mẩu text, trả về các dòng đã hoàn chỉnh.
export function createLineParser() {
  let buffer = '';
  return {
    push(text) {
      buffer += text;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      return lines.map(parseLine).filter(Boolean);
    },
    flush() {
      const rest = buffer;
      buffer = '';
      const seg = parseLine(rest);
      return seg ? [seg] : [];
    },
  };
}
