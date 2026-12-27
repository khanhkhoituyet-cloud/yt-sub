import { describe, it, expect } from 'vitest';
import { toSrt } from '../src/lib/srt.js';
import { check, parse } from '../.claude/skills/subtitle-review/scripts/check_srt.mjs';

const seg = (start, end, orig, en = '', vi = '') => ({ start, end, orig, en, vi });
// Kiểm đầu ra bằng bộ kiểm có sẵn của skill: không được có lỗi đọc nào.
const problems = (out) => check(parse(out));

describe('toSrt: định dạng', () => {
  it('ghi số thứ tự, mốc thời gian HH:MM:SS,mmm và nội dung', () => {
    const out = toSrt([seg(1, 3.5, 'Xin chào', 'Hello', 'Chào bạn')], 'vi');
    expect(out).toBe('1\n00:00:01,000 --> 00:00:03,500\nChào bạn\n');
  });

  it('mốc từ một giờ trở lên có phần giờ', () => {
    const out = toSrt([seg(3661.25, 3664, 'x', '', 'Một giờ')], 'vi');
    expect(out).toContain('01:01:01,250 --> 01:01:04,000');
  });

  it('chọn đúng ngôn ngữ theo lang', () => {
    const s = [seg(0, 2, 'gốc', 'english', 'tiếng việt')];
    expect(toSrt(s, 'orig')).toContain('gốc');
    expect(toSrt(s, 'en')).toContain('english');
    expect(toSrt(s, 'vi')).toContain('tiếng việt');
  });

  it('thiếu bản dịch thì dùng bản gốc', () => {
    expect(toSrt([seg(0, 2, 'gốc', '', '')], 'vi')).toContain('gốc');
  });

  it('đánh số liên tục từ 1 sau khi bỏ câu hỏng', () => {
    const out = toSrt([seg(0, 2, 'a', '', 'A'), seg(NaN, 3, 'b', '', 'B'), seg(5, 7, 'c', '', 'C')], 'vi');
    expect(out.startsWith('1\n')).toBe(true);
    expect(out).toContain('\n\n2\n00:00:05,000');
    expect(out).not.toContain('3\n');
  });

  it('đầu ra đạt bộ kiểm của skill khi dữ liệu bình thường', () => {
    const out = toSrt(
      [seg(0, 2.5, 'một', '', 'Một câu ngắn.'), seg(3, 6, 'hai', '', 'Câu thứ hai dài vừa phải để đọc.')],
      'vi',
    );
    expect(problems(out)).toEqual([]);
  });
});

describe('toSrt: dữ liệu xấu', () => {
  it('không phải mảng hoặc mảng rỗng thì trả về chuỗi rỗng', () => {
    expect(toSrt(null, 'vi')).toBe('');
    expect(toSrt(undefined, 'vi')).toBe('');
    expect(toSrt('abc', 'vi')).toBe('');
    expect(toSrt([], 'vi')).toBe('');
  });

  it('bỏ phần tử null, không phải object, mốc không phải số', () => {
    const out = toSrt(
      [null, 'x', 42, seg('abc', 2, 'b', '', 'B'), seg(null, 2, 'c', '', 'C'), seg(4, 6, 'd', '', 'D')],
      'vi',
    );
    expect(out).toBe('1\n00:00:04,000 --> 00:00:06,000\nD\n');
  });

  it('bỏ câu không có chữ nào', () => {
    expect(toSrt([seg(0, 2, '', '', ''), seg(3, 5, '   \n  ', '', '')], 'vi')).toBe('');
  });

  it('mốc kết thúc thiếu, sai hoặc trước mốc bắt đầu thì dùng 3 giây', () => {
    const missing = toSrt([{ start: 10, orig: 'a', vi: 'A' }], 'vi');
    expect(missing).toContain('00:00:10,000 --> 00:00:13,000');
    const backwards = toSrt([seg(10, 4, 'a', '', 'A')], 'vi');
    expect(backwards).toContain('00:00:10,000 --> 00:00:13,000');
  });

  it('mốc chuỗi số vẫn đọc được', () => {
    expect(toSrt([{ start: '2', end: '4', vi: 'A' }], 'vi')).toContain('00:00:02,000 --> 00:00:04,000');
  });

  it('câu đến không theo thứ tự thì được sắp lại', () => {
    const out = toSrt([seg(5, 7, 'b', '', 'Sau'), seg(0, 2, 'a', '', 'Trước')], 'vi');
    expect(out.indexOf('Trước')).toBeLessThan(out.indexOf('Sau'));
    expect(problems(out)).toEqual([]);
  });

  it('chữ có "-->" hoặc xuống dòng không làm hỏng khối phụ đề', () => {
    const out = toSrt([seg(0, 3, 'a', '', 'A --> B\n\nC')], 'vi');
    expect(out).not.toMatch(/A --> B/);
    expect(out).toContain('A -> B C');
    expect(out.split('\n\n').length).toBe(1);
    expect(problems(out)).toEqual([]);
  });

  it('câu gần như cùng lúc được gộp, không mất chữ', () => {
    const out = toSrt([seg(4, 5, 'a', '', 'Thứ nhất'), seg(4.1, 6, 'b', '', 'Thứ hai')], 'vi');
    expect(out).toContain('Thứ nhất Thứ hai');
    expect(out).not.toContain('2\n');
    expect(problems(out)).toEqual([]);
  });

  it('câu trùng chữ không bị lặp lại khi gộp', () => {
    const out = toSrt([seg(4, 5, 'a', '', 'Giống'), seg(4.1, 6, 'b', '', 'Giống')], 'vi');
    expect(out.match(/Giống/g)).toHaveLength(1);
  });
});

describe('toSrt: câu dài và câu ngắn', () => {
  it('câu dài được chia thành nhiều phụ đề, mỗi phụ đề tối đa 2 dòng 42 ký tự', () => {
    const text = Array.from({ length: 30 }, (_, i) => `từ${i}`).join(' ');
    const out = toSrt([seg(0, 30, 'x', '', text)], 'vi');
    const cues = parse(out);
    expect(cues.length).toBeGreaterThan(1);
    for (const c of cues) {
      expect(c.lines.length).toBeLessThanOrEqual(2);
      for (const l of c.lines) expect([...l].length).toBeLessThanOrEqual(42);
    }
    expect(cues.map((c) => c.lines.join(' ')).join(' ')).toBe(text);
    expect(problems(out)).toEqual([]);
  });

  it('các phụ đề chia của một câu liền nhau, không chồng nhau', () => {
    const text = 'a '.repeat(80).trim();
    const cues = parse(toSrt([seg(0, 40, 'x', '', text)], 'vi'));
    expect(cues[0].start).toBe(0);
    expect(cues[cues.length - 1].end).toBeLessThanOrEqual(40000);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].end);
  });

  it('từ dài hơn một dòng được cắt, không tràn dòng', () => {
    const out = toSrt([seg(0, 5, 'x', '', 'a'.repeat(100))], 'vi');
    for (const c of parse(out)) for (const l of c.lines) expect([...l].length).toBeLessThanOrEqual(42);
    expect(problems(out).filter((p) => p.code === 'too_long')).toEqual([]);
  });

  it('câu ngắn được kéo dài tới 0,7 giây nếu còn chỗ, không đè lên câu sau', () => {
    const out = toSrt([seg(0, 0.2, 'a', '', 'Hi'), seg(5, 6, 'b', '', 'Next')], 'vi');
    expect(out).toContain('00:00:00,000 --> 00:00:00,700');
    expect(problems(out)).toEqual([]);
  });

  it('câu dài so với thời gian được kéo dài để đọc kịp, nhưng không đè lên câu sau', () => {
    const text = 'b'.repeat(40);
    const out = toSrt([seg(0, 0.5, 'x', '', text), seg(1, 3, 'y', '', 'Sau')], 'vi');
    const cues = parse(out);
    expect(cues[0].end).toBeLessThanOrEqual(cues[1].start);
  });

  it('câu cuối quá ngắn so với chữ thì được kéo dài đủ đọc', () => {
    const text = 'c'.repeat(40);
    const out = toSrt([seg(0, 0.5, 'x', '', text)], 'vi');
    expect(out).toContain('00:00:00,000 --> 00:00:02,000');
    expect(problems(out)).toEqual([]);
  });
});

describe('toSrt: quyết định khi gộp hai bản (M03)', () => {
  const s = (start, end, vi) => ({ start, end, vi, orig: vi, en: vi });
  it('mốc bắt đầu âm thì đưa về 0, không bỏ câu', () => {
    expect(toSrt([s(-0.2, 2, 'Chào.')], 'vi')).toContain('00:00:00,000 --> 00:00:02,000\nChào.');
  });
  it('câu ngắn nằm trong câu trước vẫn được giữ', () => {
    expect(toSrt([s(1, 3, 'Không ăn cay'), s(1.1, 3, 'Không')], 'vi')).toContain('Không ăn cay Không');
  });
});
