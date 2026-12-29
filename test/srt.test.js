import { describe, it, expect } from 'vitest';
import { toSrt } from '../src/lib/srt.js';
import { srtName } from '../src/lib/download.js';

const seg = (start, end, vi) => ({ start, end, vi, en: vi, orig: vi });
const cues = (srt) =>
  srt.trim().split('\n\n').map((b) => {
    const [n, time, ...lines] = b.split('\n');
    const [from, to] = time.split(' --> ').map((t) => {
      const [h, m, s] = t.split(':');
      return h * 3600 + m * 60 + Number(s.replace(',', '.'));
    });
    return { n: Number(n), from, to, lines };
  });

describe('tải phụ đề .srt', () => {
  it('đúng định dạng', () => {
    expect(toSrt([seg(1, 3.5, 'Chào bạn')], 'vi')).toBe('1\n00:00:01,000 --> 00:00:03,500\nChào bạn\n');
  });
  it('không chồng nhau, đúng thứ tự, không mất chữ', () => {
    const text = 'Hôm nay mình dẫn mọi người đi ăn thử một quán phở rất ngon ở quận Ba nha mọi người ơi.';
    const out = cues(toSrt([seg(5, 6, text), seg(-0.3, 2, 'Chào'), seg(5.2, 7, 'Đi thôi'), null], 'vi'));
    out.forEach((c, i) => {
      expect(c.n).toBe(i + 1);
      expect(c.to).toBeGreaterThan(c.from);
      if (out[i + 1]) expect(c.to).toBeLessThanOrEqual(out[i + 1].from);
      expect(c.lines.length).toBeLessThanOrEqual(2);
      for (const l of c.lines) expect(l.length).toBeLessThanOrEqual(42);
    });
    expect(out.flatMap((c) => c.lines).join(' ').split(' ').sort()).toEqual(`Chào ${text} Đi thôi`.split(' ').sort());
  });
  it('tên file bỏ ký tự hệ thống không nhận', () => {
    expect(srtName('Phở / Bún: ngon?', 'abc', 'vi')).toBe('Phở Bún ngon.vi.srt');
    expect(srtName('', 'abc', 'en')).toBe('abc.en.srt');
  });
});
