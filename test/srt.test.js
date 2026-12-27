import { describe, it, expect } from 'vitest';
import { toSrt, fmtSrtTime, LINE_WIDTH } from '../src/lib/srt.js';

// Phân tích lại chuỗi .srt để kiểm tra cấu trúc: số thứ tự, mốc, không chồng lấn.
function parse(srt) {
  if (!srt) return [];
  return srt
    .trim()
    .split(/\n\n/)
    .map((block) => {
      const [idx, time, ...text] = block.split('\n');
      const m = time.match(/^(\d{2}):(\d{2}):(\d{2}),(\d{3}) --> (\d{2}):(\d{2}):(\d{2}),(\d{3})$/);
      const t = (h, mi, s, ms) => (+h * 3600 + +mi * 60 + +s) + +ms / 1000;
      return {
        idx: +idx,
        start: t(m[1], m[2], m[3], m[4]),
        end: t(m[5], m[6], m[7], m[8]),
        text: text.join('\n'),
      };
    });
}

const seg = (start, end, orig, en = '', vi = '') => ({ start, end, orig, en, vi });

describe('fmtSrtTime', () => {
  it('định dạng HH:MM:SS,mmm', () => {
    expect(fmtSrtTime(0)).toBe('00:00:00,000');
    expect(fmtSrtTime(75.5)).toBe('00:01:15,500');
    expect(fmtSrtTime(3723.007)).toBe('01:02:03,007');
  });
  it('làm tròn đúng khi phần ms gần 1000', () => {
    expect(fmtSrtTime(59.9999)).toBe('00:01:00,000');
  });
  it('âm thì coi như 0', () => {
    expect(fmtSrtTime(-3)).toBe('00:00:00,000');
  });
});

describe('toSrt: trường hợp bình thường', () => {
  it('xuất đúng số thứ tự, mốc và chữ theo ngôn ngữ', () => {
    const segs = [seg(0, 2, 'Hello', 'Hello', 'Xin chào'), seg(2.5, 5, 'World', 'World', 'Thế giới')];
    const srt = toSrt(segs, 'vi');
    expect(srt).toBe(
      '1\n00:00:00,000 --> 00:00:02,000\nXin chào\n\n' +
        '2\n00:00:02,500 --> 00:00:05,000\nThế giới\n',
    );
  });

  it('lang en và orig lấy đúng trường', () => {
    const segs = [seg(0, 2, 'Bonjour', 'Hello', 'Xin chào')];
    expect(toSrt(segs, 'en')).toContain('\nHello\n');
    expect(toSrt(segs, 'orig')).toContain('\nBonjour\n');
  });

  it('lang không rõ thì dùng vi', () => {
    expect(toSrt([seg(0, 2, 'a', 'b', 'c')], 'xx')).toContain('\nc\n');
  });

  it('trả về chuỗi rỗng khi không có câu nào', () => {
    expect(toSrt([], 'vi')).toBe('');
  });

  it('kết quả đọc lại được và không chồng lấn', () => {
    const segs = [seg(0, 3, 'a', 'A', 'A'), seg(1, 4, 'b', 'B', 'B'), seg(4, 6, 'c', 'C', 'C')];
    const cues = parse(toSrt(segs, 'en'));
    expect(cues.map((c) => c.idx)).toEqual([1, 2, 3]);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].end);
  });
});

describe('toSrt: dữ liệu xấu', () => {
  it('bỏ qua null, chuỗi, mốc bắt đầu NaN và câu không có chữ', () => {
    const segs = [
      null,
      'rac',
      { start: NaN, end: 2, vi: 'x' },
      { start: 1, end: 2, orig: '', en: '', vi: '' },
      { start: 3, end: 5, orig: 'ok', en: 'ok', vi: 'ok' },
    ];
    const cues = parse(toSrt(segs, 'vi'));
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('ok');
  });

  it('thiếu bản dịch thì dùng bản gốc', () => {
    expect(toSrt([seg(0, 2, 'gốc', '', '')], 'vi')).toContain('\ngốc\n');
  });

  it('mốc kết thúc thiếu, NaN hoặc không sau mốc bắt đầu thì tự đoán', () => {
    const cues = parse(toSrt([seg(5, undefined, 'x', 'x', 'x'), seg(10, 9, 'y', 'y', 'y')], 'en'));
    expect(cues[0].end).toBeGreaterThan(cues[0].start);
    expect(cues[1].end).toBeGreaterThan(cues[1].start);
  });

  it('không cho cue chồng lên cue sau', () => {
    const cues = parse(toSrt([seg(0, 10, 'a', 'a', 'a'), seg(4, 6, 'b', 'b', 'b')], 'en'));
    expect(cues[0].end).toBeLessThanOrEqual(cues[1].start);
  });

  it('gộp các câu cùng mốc bắt đầu, không mất chữ', () => {
    const cues = parse(toSrt([seg(2, 4, 'a', 'first', 'first'), seg(2, 5, 'b', 'second', 'second')], 'en'));
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('first second');
    expect(cues[0].end).toBe(5);
  });

  it('mốc âm được đưa về 0, không ra thời gian âm', () => {
    const cues = parse(toSrt([seg(-2, 1, 'a', 'a', 'a')], 'en'));
    expect(cues[0].start).toBe(0);
  });

  it('mốc bắt đầu là chuỗi số vẫn đọc được', () => {
    const cues = parse(toSrt([{ start: '1.5', end: '3', vi: 'chuỗi số' }], 'vi'));
    expect(cues[0].start).toBe(1.5);
    expect(cues[0].text).toBe('chuỗi số');
  });

  it('bỏ ký tự điều khiển, dòng trống và "-->" trong chữ', () => {
    const srt = toSrt([seg(0, 3, 'a', 'x\u0007y\n\nz --> w', 'x')], 'en');
    expect(srt).not.toMatch(/\n\n\n/);
    expect(srt).toContain('xy z -> w');
    expect(srt).not.toContain('\u0007');
  });

  it('câu quá ngắn để đọc được thì kéo dài, nhưng không đè câu sau', () => {
    const cues = parse(toSrt([seg(0, 0.1, 'a', 'hi', 'hi'), seg(0.6, 5, 'b', 'b', 'b')], 'en'));
    expect(cues[0].end).toBe(0.6);
    expect(cues[1].end).toBe(5);
    const solo = parse(toSrt([seg(0, 0.1, 'a', 'hi', 'hi')], 'en'));
    expect(solo[0].end).toBeGreaterThanOrEqual(1);
  });

  it('không lỗi khi segs không phải mảng', () => {
    expect(toSrt(undefined, 'vi')).toBe('');
    expect(toSrt({}, 'vi')).toBe('');
  });
});

describe('toSrt: câu dài', () => {
  it('ngắt dòng không quá LINE_WIDTH và không cắt giữa từ', () => {
    const long = 'từ '.repeat(20).trim();
    const cues = parse(toSrt([seg(0, 8, 'x', long, long)], 'vi'));
    for (const c of cues) for (const line of c.text.split('\n')) expect(line.length).toBeLessThanOrEqual(LINE_WIDTH);
    expect(cues.map((c) => c.text).join(' ').split(/\s+/).length).toBe(20);
  });

  it('câu hơn 2 dòng thì tách thành nhiều cue, thời gian liền nhau và không mất chữ', () => {
    const words = Array.from({ length: 60 }, (_, i) => `w${i}`).join(' ');
    const cues = parse(toSrt([seg(10, 30, 'x', words, words)], 'en'));
    expect(cues.length).toBeGreaterThan(1);
    for (const c of cues) expect(c.text.split('\n').length).toBeLessThanOrEqual(2);
    expect(cues[0].start).toBe(10);
    expect(cues[cues.length - 1].end).toBe(30);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeCloseTo(cues[i - 1].end, 3);
    const joined = cues.map((c) => c.text.replace(/\n/g, ' ')).join(' ');
    expect(joined).toBe(words);
  });

  it('từ dài hơn một dòng vẫn giữ nguyên', () => {
    const big = 'a'.repeat(60);
    const cues = parse(toSrt([seg(0, 4, 'x', big, big)], 'vi'));
    expect(cues[0].text).toBe(big);
  });
});
