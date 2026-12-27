import { describe, it, expect } from 'vitest';
import { parseTs, fmtTs } from '../src/lib/time.js';
import { parseLine, createLineParser } from '../src/lib/parse.js';
import {
  SINGLE_PASS_MAX, WINDOW_SIZE, planWindows, keepInWindow, normalize, findActive, textFor,
} from '../src/lib/segments.js';

// Các test ở đây chỉ kiểm tra giá trị biên. Test cơ bản nằm trong lib.test.js.

describe('parseTs - biên', () => {
  it('số 0 và chuỗi "0" đều ra 0, không ra NaN', () => {
    expect(parseTs(0)).toBe(0);
    expect(parseTs('0')).toBe(0);
    expect(parseTs('00:00:00')).toBe(0);
  });
  it('số thực truyền thẳng vào được đọc đúng', () => {
    expect(parseTs(75.5)).toBe(75.5);
  });
  it('khoảng trắng và ngoặc vuông bao ngoài được bỏ', () => {
    expect(parseTs('  [1:00]  ')).toBe(60);
  });
  it('dấu phẩy thập phân được đổi thành chấm, mốc đủ 3 phần (giờ:phút:giây)', () => {
    expect(parseTs('1:15,5')).toBe(75.5);
    expect(parseTs('1:59:59')).toBe(7199);
    expect(parseTs('10:01:05')).toBe(36065);
  });
  it('giây một chữ số (1:2) vẫn đọc được', () => {
    expect(parseTs('1:2')).toBe(62);
  });
  it('phút có 3 chữ số bị từ chối (1:123)', () => {
    expect(parseTs('1:123')).toBeNaN();
  });
  it('khoảng trắng bên trong mốc bị từ chối (1 : 15)', () => {
    expect(parseTs('1 : 15')).toBeNaN();
  });
  it('số âm, dấu chấm cuối, phần thập phân thiếu, 4 phần đều bị từ chối', () => {
    expect(parseTs('-5')).toBeNaN();
    expect(parseTs('1:15.')).toBeNaN();
    expect(parseTs('.5')).toBeNaN();
    expect(parseTs('1:2:3:4')).toBeNaN();
  });
  it('chuỗi toàn khoảng trắng trả NaN', () => {
    expect(parseTs('   ')).toBeNaN();
  });
});

describe('fmtTs - biên', () => {
  it('ngay trước và đúng mốc 1 giờ: 59:59 rồi sang 1:00:00', () => {
    expect(fmtTs(3599)).toBe('59:59');
    expect(fmtTs(3600)).toBe('1:00:00');
    expect(fmtTs(3599.99)).toBe('59:59');
  });
  it('ngay trước và đúng mốc 1 phút: 0:59 rồi sang 1:00', () => {
    expect(fmtTs(59.99)).toBe('0:59');
    expect(fmtTs(60)).toBe('1:00');
  });
  it('số âm, NaN và không truyền gì đều thành 0:00', () => {
    expect(fmtTs(-5)).toBe('0:00');
    expect(fmtTs(NaN)).toBe('0:00');
    expect(fmtTs()).toBe('0:00');
  });
  it('quá 10 giờ vẫn đủ 2 chữ số cho phút và giây', () => {
    expect(fmtTs(36065)).toBe('10:01:05');
  });
  it('đi vòng fmtTs rồi parseTs trả lại đúng số giây nguyên', () => {
    for (const sec of [0, 9, 59, 60, 599, 3600, 3723, 86399]) {
      expect(parseTs(fmtTs(sec))).toBe(sec);
    }
  });
});

describe('parseLine - biên', () => {
  it('đúng 5 trường thì nhận, đúng 4 trường thì bỏ', () => {
    expect(parseLine('0:01|0:02|a|b|c')).toEqual({ start: 1, end: 2, orig: 'a', en: 'b', vi: 'c' });
    expect(parseLine('0:01|0:02|a|b')).toBeNull();
  });
  it('mốc bắt đầu hỏng thì bỏ cả dòng; mốc kết thúc trống thì end = NaN nhưng dòng vẫn giữ', () => {
    expect(parseLine('x|0:02|a|b|c')).toBeNull();
    const s = parseLine('0:01||a|b|c');
    expect(s).not.toBeNull();
    expect(s.end).toBeNaN();
  });
  it('dòng mà mọi ô nội dung đều rỗng trả null', () => {
    expect(parseLine('0:01|0:02|||')).toBeNull();
  });
  it('thiếu câu gốc nhưng còn phụ đề thì vẫn giữ, orig để rỗng', () => {
    expect(parseLine('0:01|0:02||Hi|Xin chào')).toEqual({
      start: 1, end: 2, orig: '', en: 'Hi', vi: 'Xin chào',
    });
  });
  it('bỏ được gạch đầu dòng "* " và "• " và backtick bao ngoài', () => {
    expect(parseLine('* 0:01|0:02|a|b|c').start).toBe(1);
    expect(parseLine('• 0:01|0:02|a|b|c').start).toBe(1);
    expect(parseLine('`0:01|0:02|a|b|c`').vi).toBe('c');
  });
  it('mốc kết thúc nhỏ hơn mốc bắt đầu được giữ nguyên, việc sửa để normalize lo', () => {
    expect(parseLine('0:05|0:02|a|b|c').end).toBe(2);
  });
  it('dòng rỗng hoặc chỉ có khoảng trắng trả null', () => {
    expect(parseLine('')).toBeNull();
    expect(parseLine('   ')).toBeNull();
  });
});

describe('createLineParser - biên', () => {
  it('xuống dòng kiểu CRLF không làm dính \\r vào câu', () => {
    const p = createLineParser();
    const out = p.push('0:01|0:02|a|b|c\r\n0:03|0:04|d|e|f\r\n');
    expect(out.map((s) => s.vi)).toEqual(['c', 'f']);
  });
  it('push chuỗi rỗng trả [] và flush khi không còn gì trả []', () => {
    const p = createLineParser();
    expect(p.push('')).toEqual([]);
    expect(p.flush()).toEqual([]);
  });
  it('dòng không phải phụ đề ở giữa luồng bị bỏ, dòng hợp lệ sau đó vẫn đọc được', () => {
    const p = createLineParser();
    const out = p.push('```\n0:01|0:02|a|b|c\nHere:\n0:03|0:04|d|e|f\n');
    expect(out.map((s) => s.start)).toEqual([1, 3]);
  });
  it('dòng bị cắt ngay sau ký tự | vẫn ghép lại đúng', () => {
    const p = createLineParser();
    expect(p.push('0:01|')).toEqual([]);
    expect(p.push('0:02|a|b|c\n').map((s) => s.end)).toEqual([2]);
  });
  it('sau flush buffer rỗng, lần push tiếp không lặp lại dòng cũ', () => {
    const p = createLineParser();
    p.push('0:01|0:02|a|b|c');
    expect(p.flush()).toHaveLength(1);
    expect(p.push('0:03|0:04|d|e|f\n')).toHaveLength(1);
  });
});

describe('planWindows - biên', () => {
  it('đúng ngưỡng SINGLE_PASS_MAX vẫn 1 lần; vượt 1 giây thì chia 2 đoạn', () => {
    expect(SINGLE_PASS_MAX).toBe(720);
    expect(planWindows(SINGLE_PASS_MAX)).toEqual([{ start: 0, end: 720 }]);
    expect(planWindows(SINGLE_PASS_MAX + 1)).toEqual([
      { start: 0, end: 600 }, { start: 600, end: 721 },
    ]);
  });
  it('đoạn cuối đúng 120 giây được giữ riêng, 119 giây thì gộp vào đoạn trước', () => {
    expect(planWindows(1320)).toEqual([
      { start: 0, end: 600 }, { start: 600, end: 1200 }, { start: 1200, end: 1320 },
    ]);
    expect(planWindows(1319)).toEqual([
      { start: 0, end: 600 }, { start: 600, end: 1319 },
    ]);
  });
  it('các đoạn liền nhau, phủ kín từ 0 đến hết video, đoạn trước dài đúng WINDOW_SIZE', () => {
    expect(WINDOW_SIZE).toBe(600);
    for (const d of [721, 1000, 1319, 1320, 2500, 3599, 7200]) {
      const w = planWindows(d);
      expect(w[0].start).toBe(0);
      expect(w[w.length - 1].end).toBe(d);
      for (let i = 1; i < w.length; i++) expect(w[i].start).toBe(w[i - 1].end);
      for (let i = 0; i < w.length - 1; i++) expect(w[i].end - w[i].start).toBe(WINDOW_SIZE);
      expect(w[w.length - 1].end - w[w.length - 1].start).toBeLessThan(WINDOW_SIZE + 120);
    }
  });
  it('độ dài âm, 0, null, undefined, Infinity đều coi là chưa biết (end: null)', () => {
    expect(planWindows(-1)).toEqual([{ start: 0, end: null }]);
    expect(planWindows(Infinity)).toEqual([{ start: 0, end: null }]);
    expect(planWindows(null)).toEqual([{ start: 0, end: null }]);
    expect(planWindows(undefined)).toEqual([{ start: 0, end: null }]);
  });
});

describe('keepInWindow - biên', () => {
  const win = { start: 600, end: 1200 };
  it('đệm 1 giây hai đầu: giữ start-1 và end, bỏ start-1.01 và end+1', () => {
    const segs = [
      { start: 598.99 }, { start: 599 }, { start: 600 },
      { start: 1200 }, { start: 1200.99 }, { start: 1201 },
    ];
    expect(keepInWindow(segs, win).map((s) => s.start)).toEqual([599, 600, 1200, 1200.99]);
  });
  it('mảng rỗng trả mảng rỗng', () => {
    expect(keepInWindow([], win)).toEqual([]);
  });
  it('cửa sổ end null nghĩa là đến hết video, vẫn có đệm 1 giây ở đầu', () => {
    const open = { start: 600, end: null };
    expect(keepInWindow([{ start: 99999 }], open)).toHaveLength(1);
    expect(keepInWindow([{ start: 599 }], open)).toHaveLength(1);
    expect(keepInWindow([{ start: 598.5 }], open)).toHaveLength(0);
  });
});

describe('normalize - biên', () => {
  it('mảng rỗng trả mảng rỗng; câu có mốc bắt đầu NaN bị bỏ', () => {
    expect(normalize([])).toEqual([]);
    expect(normalize([{ start: NaN, end: 5, orig: 'x' }])).toEqual([]);
  });
  it('lệch đúng 0.5 giây với cùng câu gốc thì không trùng; lệch dưới 0.5 thì trùng', () => {
    expect(normalize([
      { start: 10, end: 11, orig: 'a' }, { start: 10.5, end: 11.5, orig: 'a' },
    ])).toHaveLength(2);
    expect(normalize([
      { start: 10, end: 11, orig: 'a' }, { start: 10.49, end: 11.5, orig: 'a' },
    ])).toHaveLength(1);
  });
  it('cùng mốc nhưng khác câu gốc thì giữ cả hai', () => {
    expect(normalize([
      { start: 5, end: 6, orig: 'a' }, { start: 5, end: 6, orig: 'b' },
    ])).toHaveLength(2);
  });
  it('mốc kết thúc bằng mốc bắt đầu, hoặc không có, thì thành start + 3', () => {
    expect(normalize([{ start: 4, end: 4, orig: 'a' }])[0].end).toBe(7);
    expect(normalize([{ start: 4, orig: 'a' }])[0].end).toBe(7);
  });
  it('câu cuối không có câu sau thì giữ nguyên mốc kết thúc', () => {
    expect(normalize([{ start: 0, end: 100, orig: 'a' }])[0].end).toBe(100);
  });
  it('khi bị cắt bởi câu sau cách dưới 0.3 giây, mốc kết thúc vẫn ít nhất start + 0.3', () => {
    const out = normalize([
      { start: 10, end: 20, orig: 'a' }, { start: 10.1, end: 12, orig: 'b' },
    ]);
    expect(out[0].end).toBeCloseTo(10.3);
  });
  it('không sửa object đầu vào', () => {
    const input = [{ start: 2, end: NaN, orig: 'a' }];
    normalize(input);
    expect(input[0].end).toBeNaN();
  });
});

describe('findActive - biên', () => {
  const segs = normalize([
    { start: 1, end: 3, orig: 'a' },
    { start: 5, end: 8, orig: 'b' },
  ]);
  it('đúng mốc bắt đầu là câu đó; ngay trước mốc thì chưa có câu', () => {
    expect(findActive(segs, 0.999)).toBe(-1);
    expect(findActive(segs, 1)).toBe(0);
    expect(findActive(segs, 5)).toBe(1);
  });
  it('grace là so sánh nghiêm ngặt: còn hiện ngay trước end + grace, hết đúng tại end + grace', () => {
    expect(findActive(segs, 3.999, 1)).toBe(0);
    expect(findActive(segs, 4, 1)).toBe(-1);
  });
  it('grace = 0: đúng mốc end thì đã hết', () => {
    expect(findActive(segs, 2.9, 0)).toBe(0);
    expect(findActive(segs, 3, 0)).toBe(-1);
  });
  it('khoảng trống giữa hai câu, sau grace và trước câu sau: không có câu', () => {
    expect(findActive(segs, 4.5)).toBe(-1);
  });
  it('câu cuối vẫn hiện trong grace sau end, t âm không có câu', () => {
    expect(findActive(segs, 8.5)).toBe(1);
    expect(findActive(segs, -1)).toBe(-1);
  });
  it('mảng một câu vẫn tìm được', () => {
    expect(findActive([{ start: 0, end: 2, orig: 'x' }], 2.5)).toBe(0);
  });
});

describe('textFor - biên', () => {
  it('câu gốc rỗng thì trả "", có orig thì rơi về orig khi bản đích rỗng', () => {
    expect(textFor({ orig: '', en: '', vi: '' }, 'vi')).toBe('');
    expect(textFor({ orig: 'x', en: '', vi: '' }, 'en')).toBe('x');
  });
  it('ngôn ngữ không nhận ra thì dùng bản tiếng Việt', () => {
    expect(textFor({ orig: '네', en: 'Yes', vi: 'Vâng' }, 'xx')).toBe('Vâng');
  });
  it('seg không có (null/undefined) trả chuỗi rỗng', () => {
    expect(textFor(undefined, 'vi')).toBe('');
    expect(textFor(null, 'en')).toBe('');
  });
});
