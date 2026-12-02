import { describe, it, expect } from 'vitest';
import { parseVideoId } from '../src/lib/youtube.js';
import { parseTs, fmtTs } from '../src/lib/time.js';
import { parseLine, createLineParser } from '../src/lib/parse.js';
import { planWindows, keepInWindow, normalize, findActive, textFor } from '../src/lib/segments.js';

describe('parseVideoId', () => {
  const id = 'dQw4w9WgXcQ';
  it.each([
    [`https://www.youtube.com/watch?v=${id}`],
    [`https://m.youtube.com/watch?v=${id}&t=30s`],
    [`https://youtu.be/${id}?si=abc`],
    [`https://www.youtube.com/shorts/${id}`],
    [`https://www.youtube.com/live/${id}?feature=share`],
    [`https://www.youtube.com/embed/${id}`],
    [`youtube.com/watch?v=${id}`],
    [`  ${id}  `],
  ])('đọc được %s', (url) => expect(parseVideoId(url)).toBe(id));

  it.each([[''], ['hello'], ['https://vimeo.com/123'], ['https://youtube.com/watch?v=short']])(
    'trả null với %s',
    (url) => expect(parseVideoId(url)).toBeNull(),
  );
});

describe('parseTs / fmtTs', () => {
  it('đọc nhiều dạng mốc', () => {
    expect(parseTs('75')).toBe(75);
    expect(parseTs('1:15')).toBe(75);
    expect(parseTs('01:15')).toBe(75);
    expect(parseTs('1:15.5')).toBe(75.5);
    expect(parseTs('1:02:03')).toBe(3723);
    expect(parseTs('[00:05]')).toBe(5);
    expect(parseTs('00:05,5')).toBe(5.5);
  });
  it('báo NaN khi sai', () => {
    expect(parseTs('abc')).toBeNaN();
    expect(parseTs('')).toBeNaN();
    expect(parseTs(null)).toBeNaN();
  });
  it('định dạng lại', () => {
    expect(fmtTs(5)).toBe('0:05');
    expect(fmtTs(75.9)).toBe('1:15');
    expect(fmtTs(3723)).toBe('1:02:03');
  });
});

describe('parseLine', () => {
  it('đọc dòng chuẩn', () => {
    expect(parseLine('0:05|0:08|안녕하세요|Hello|Xin chào')).toEqual({
      start: 5, end: 8, orig: '안녕하세요', en: 'Hello', vi: 'Xin chào',
    });
  });
  it('chịu được gạch đầu dòng, khoảng trắng, mốc kết thúc hỏng', () => {
    const s = parseLine('- 1:00 | ?? | 네 | Yes | Vâng ');
    expect(s.start).toBe(60);
    expect(s.end).toBeNaN();
    expect(s.vi).toBe('Vâng');
  });
  it('gộp dấu | thừa vào câu gốc', () => {
    expect(parseLine('0:01|0:02|a|b|Eng|Viet').orig).toBe('a | b');
  });
  it('bỏ dòng không phải phụ đề', () => {
    expect(parseLine('```')).toBeNull();
    expect(parseLine('Here are the subtitles:')).toBeNull();
    expect(parseLine('START|END|ORIGINAL|ENGLISH|VIETNAMESE')).toBeNull();
    expect(parseLine('0:01|0:02|x')).toBeNull();
  });
});

describe('createLineParser (stream)', () => {
  it('ghép dòng bị cắt giữa các mẩu stream', () => {
    const p = createLineParser();
    expect(p.push('0:01|0:03|안|Hi|Ch')).toEqual([]);
    const a = p.push('ào\n0:04|0:06|네|Yes|Vâng\n0:07|0:0');
    expect(a.map((s) => s.vi)).toEqual(['Chào', 'Vâng']);
    expect(p.push('9|좋아|Good|Tốt')).toEqual([]);
    expect(p.flush().map((s) => s.end)).toEqual([9]);
    expect(p.flush()).toEqual([]);
  });
});

describe('planWindows', () => {
  it('video ngắn hoặc chưa biết độ dài: 1 lần', () => {
    expect(planWindows(600)).toEqual([{ start: 0, end: 600 }]);
    expect(planWindows(NaN)).toEqual([{ start: 0, end: null }]);
    expect(planWindows(0)).toEqual([{ start: 0, end: null }]);
  });
  it('video dài: chia 10 phút, đoạn cuối quá ngắn thì gộp', () => {
    expect(planWindows(720)).toEqual([{ start: 0, end: 720 }]);
    expect(planWindows(1800)).toEqual([
      { start: 0, end: 600 }, { start: 600, end: 1200 }, { start: 1200, end: 1800 },
    ]);
    expect(planWindows(1260)).toEqual([{ start: 0, end: 600 }, { start: 600, end: 1260 }]);
    expect(planWindows(1945)).toHaveLength(4); // đoạn cuối 2:25 đủ dài nên giữ riêng
  });
});

describe('keepInWindow / normalize', () => {
  it('lọc câu ngoài khoảng', () => {
    const segs = [{ start: 10 }, { start: 1199.5 }, { start: 1250 }, { start: 2500 }];
    expect(keepInWindow(segs, { start: 1200, end: 2400 }).map((s) => s.start)).toEqual([1199.5, 1250]);
    expect(keepInWindow(segs, { start: 0, end: null })).toHaveLength(4);
  });
  it('sắp xếp, bỏ trùng, sửa mốc kết thúc', () => {
    const out = normalize([
      { start: 10, end: 20, orig: 'b' },
      { start: 0, end: NaN, orig: 'a' },
      { start: 10.2, end: 12, orig: 'b' },
      { start: 15, end: 14, orig: 'c' },
    ]);
    expect(out.map((s) => [s.start, s.end, s.orig])).toEqual([
      [0, 3, 'a'],
      [10, 15, 'b'],
      [15, 18, 'c'],
    ]);
  });
});

describe('findActive', () => {
  const segs = normalize([
    { start: 1, end: 3, orig: 'a' },
    { start: 5, end: 8, orig: 'b' },
    { start: 8.2, end: 10, orig: 'c' },
  ]);
  it.each([
    [0, -1], [1, 0], [2.9, 0], [3.5, 0], [4, -1], [5, 1], [8.1, 1], [8.2, 2], [10.5, 2], [11, -1],
  ])('t=%s -> %s', (t, idx) => expect(findActive(segs, t)).toBe(idx));
  it('mảng rỗng', () => expect(findActive([], 5)).toBe(-1));
});

describe('textFor', () => {
  const seg = { orig: '네', en: 'Yes', vi: '' };
  it('chọn đúng ngôn ngữ, thiếu thì dùng lời gốc', () => {
    expect(textFor(seg, 'en')).toBe('Yes');
    expect(textFor(seg, 'orig')).toBe('네');
    expect(textFor(seg, 'vi')).toBe('네');
    expect(textFor(null, 'vi')).toBe('');
  });
});

import { nextPacificMidnight } from '../src/lib/storage.js';
describe('nextPacificMidnight', () => {
  it('tính đúng lúc reset lượt (nửa đêm giờ Mỹ = 15h giờ VN mùa đông)', () => {
    // 22:56 giờ VN ngày 2/12 = 07:56 sáng 2/12 giờ Mỹ (PST) -> reset 00:00 3/12 PST = 15:00 3/12 giờ VN
    const now = new Date('2026-12-02T15:56:00Z');
    expect(new Date(nextPacificMidnight(now)).toISOString()).toBe('2026-12-03T08:00:00.000Z');
  });
});
