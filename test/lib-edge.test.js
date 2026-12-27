import { describe, it, expect } from 'vitest';
import { parseTs, fmtTs } from '../src/lib/time.js';
import { parseLine, createLineParser } from '../src/lib/parse.js';
import {
  planWindows,
  keepInWindow,
  normalize,
  findActive,
  textFor,
  SINGLE_PASS_MAX,
  WINDOW_SIZE,
} from '../src/lib/segments.js';

describe('parseTs: biên của định dạng mốc', () => {
  it('nhận số không và số giây một chữ số', () => {
    expect(parseTs('0')).toBe(0);
    expect(parseTs('00:00')).toBe(0);
    expect(parseTs('1:2')).toBe(62);
    expect(parseTs('0:0:5')).toBe(5);
  });

  it('bỏ khoảng trắng đầu cuối và đọc dấu phẩy làm dấu thập phân', () => {
    expect(parseTs(' 75 ')).toBe(75);
    expect(parseTs('1,5')).toBe(1.5);
    expect(parseTs('[1:05]')).toBe(65);
  });

  it('từ chối số âm, thiếu số đầu, thiếu số sau dấu chấm, và phần quá dài', () => {
    expect(parseTs('-5')).toBeNaN();
    expect(parseTs('.5')).toBeNaN();
    expect(parseTs('75.')).toBeNaN();
    expect(parseTs('1:234')).toBeNaN();
    expect(parseTs('1:2:3:4')).toBeNaN();
    expect(parseTs(':05')).toBeNaN();
  });
});

describe('fmtTs: biên của định dạng hiển thị', () => {
  it('giá trị âm, NaN hoặc undefined đều hiện 0:00', () => {
    expect(fmtTs(-3)).toBe('0:00');
    expect(fmtTs(NaN)).toBe('0:00');
    expect(fmtTs(undefined)).toBe('0:00');
  });

  it('cắt phần lẻ giây, không làm tròn lên', () => {
    expect(fmtTs(59.999)).toBe('0:59');
    expect(fmtTs(3599.9)).toBe('59:59');
  });

  it('chuyển sang dạng có giờ đúng tại mốc 1 giờ và 10 giờ', () => {
    expect(fmtTs(3600)).toBe('1:00:00');
    expect(fmtTs(36000)).toBe('10:00:00');
  });
});

describe('parseLine và createLineParser: dòng biên', () => {
  it('cho phép câu gốc rỗng nếu có lời dịch', () => {
    const s = parseLine('0:01|0:02||Hi|Chào');
    expect(s).toEqual({ start: 1, end: 2, orig: '', en: 'Hi', vi: 'Chào' });
  });

  it('bỏ dòng mà cả ba cột chữ đều rỗng', () => {
    expect(parseLine('0:01|0:02|||')).toBeNull();
  });

  it('bỏ dòng thiếu mốc bắt đầu', () => {
    expect(parseLine('x|0:02|a|b|c')).toBeNull();
    expect(parseLine('|0:02|a|b|c')).toBeNull();
  });

  it('bỏ dấu gạch đầu dòng và dấu backtick bao quanh', () => {
    expect(parseLine('* 0:01|0:02|a|b|c').vi).toBe('c');
    expect(parseLine('`0:01|0:02|a|b|c`').start).toBe(1);
  });

  it('dòng có "|" thừa ở cuối làm lệch cột tiếng Việt thành rỗng', () => {
    // Ghi nhận hành vi hiện tại, xem mục OPEN trong báo cáo.
    const s = parseLine('0:01|0:02|a|b|c|');
    expect(s.vi).toBe('');
    expect(s.en).toBe('c');
  });

  it('stream có xuống dòng kiểu Windows (CRLF) vẫn tách đúng hai câu', () => {
    const p = createLineParser();
    const out = p.push('0:01|0:02|a|b|c\r\n0:03|0:04|d|e|f\r\n');
    expect(out.map((s) => s.start)).toEqual([1, 3]);
    expect(p.flush()).toEqual([]);
  });

  it('dòng trống trong stream không tạo câu', () => {
    const p = createLineParser();
    expect(p.push('\n\n')).toEqual([]);
  });
});

describe('planWindows: biên chia đoạn', () => {
  it('video dài đúng 721 giây thì tách thành 2 đoạn', () => {
    expect(SINGLE_PASS_MAX).toBe(720);
    expect(planWindows(721)).toEqual([
      { start: 0, end: WINDOW_SIZE },
      { start: WINDOW_SIZE, end: 721 },
    ]);
  });

  it('đoạn cuối 119 giây bị gộp, đoạn cuối 120 giây thì giữ riêng', () => {
    expect(planWindows(1319)).toEqual([
      { start: 0, end: 600 },
      { start: 600, end: 1319 },
    ]);
    expect(planWindows(1320)).toEqual([
      { start: 0, end: 600 },
      { start: 600, end: 1200 },
      { start: 1200, end: 1320 },
    ]);
  });

  it('các đoạn nối liền nhau, phủ kín từ 0 đến hết video', () => {
    const w = planWindows(3000);
    expect(w[0].start).toBe(0);
    expect(w[w.length - 1].end).toBe(3000);
    for (let i = 1; i < w.length; i++) expect(w[i].start).toBe(w[i - 1].end);
  });

  it('độ dài âm thì coi như chưa biết, chạy một lần', () => {
    expect(planWindows(-5)).toEqual([{ start: 0, end: null }]);
  });
});

describe('keepInWindow: biên lọc', () => {
  it('giữ câu bắt đầu trước cửa sổ tối đa 1 giây, và bỏ câu từ mốc kết thúc trở đi', () => {
    const segs = [598.9, 599, 1199.9, 1200.9, 1201].map((start) => ({ start }));
    const kept = keepInWindow(segs, { start: 600, end: 1200 }).map((s) => s.start);
    expect(kept).toEqual([599, 1199.9, 1200.9]);
  });

  it('không có mốc kết thúc thì giữ mọi câu từ mốc bắt đầu trở đi', () => {
    const segs = [{ start: 0 }, { start: 5000 }];
    expect(keepInWindow(segs, { start: 0, end: null })).toHaveLength(2);
  });
});

describe('normalize: biên sửa dữ liệu', () => {
  it('bỏ câu có mốc bắt đầu không phải số', () => {
    const out = normalize([
      { start: NaN, end: 1, orig: 'a' },
      { start: 2, end: 3, orig: 'b' },
    ]);
    expect(out.map((s) => s.orig)).toEqual(['b']);
  });

  it('mốc kết thúc thiếu hoặc không sau mốc bắt đầu thì thành bắt đầu + 3 giây', () => {
    const out = normalize([
      { start: 2, end: NaN, orig: 'a' },
      { start: 10, end: 10, orig: 'b' },
    ]);
    expect(out.map((s) => s.end)).toEqual([5, 13]);
  });

  it('câu chồng lên câu sau thì cắt, nhưng ít nhất còn 0,3 giây', () => {
    const out = normalize([
      { start: 1, end: 5, orig: 'a' },
      { start: 1.1, end: 2, orig: 'b' },
    ]);
    expect(out[0].end).toBeCloseTo(1.3, 6);
    expect(out[1].end).toBe(2);
  });

  it('bỏ câu trùng khi cách nhau dưới 0,5 giây và cùng câu gốc; cách đúng 0,5 thì giữ', () => {
    const near = normalize([
      { start: 1, end: 2, orig: 'a' },
      { start: 1.4, end: 2.4, orig: 'a' },
    ]);
    expect(near).toHaveLength(1);
    const apart = normalize([
      { start: 1, end: 2, orig: 'a' },
      { start: 1.5, end: 2.5, orig: 'a' },
    ]);
    expect(apart).toHaveLength(2);
  });

  it('cùng mốc nhưng khác câu gốc thì giữ cả hai', () => {
    const out = normalize([
      { start: 1, end: 2, orig: 'a' },
      { start: 1, end: 2, orig: 'b' },
    ]);
    expect(out).toHaveLength(2);
  });

  it('không sửa các object đầu vào', () => {
    const input = [{ start: 2, orig: 'b' }];
    normalize(input);
    expect(input[0].end).toBeUndefined();
  });
});

describe('findActive: biên thời gian', () => {
  const segs = [
    { start: 0, end: 2 },
    { start: 5, end: 7 },
  ];

  it('đúng mốc bắt đầu thì câu đó đang phát, còn trước 0 thì không có', () => {
    expect(findActive(segs, 0)).toBe(0);
    expect(findActive(segs, -0.1)).toBe(-1);
  });

  it('thời gian ân hạn 0,6 giây: đúng tại biên thì đã hết', () => {
    expect(findActive(segs, 2.5)).toBe(0);
    expect(findActive(segs, 2.6)).toBe(-1);
  });

  it('không ân hạn (grace = 0) thì hết đúng tại mốc kết thúc', () => {
    expect(findActive(segs, 2, 0)).toBe(-1);
    expect(findActive(segs, 1.999, 0)).toBe(0);
  });

  it('khoảng trống ngắn hơn ân hạn thì ân hạn bị cắt tại mốc câu sau', () => {
    const tight = [
      { start: 0, end: 2 },
      { start: 2.2, end: 3 },
    ];
    expect(findActive(tight, 2.1)).toBe(0);
    expect(findActive(tight, 2.2)).toBe(1);
  });

  it('câu cuối vẫn có ân hạn sau mốc kết thúc', () => {
    expect(findActive(segs, 7.5)).toBe(1);
    expect(findActive(segs, 7.7)).toBe(-1);
  });
});

describe('textFor: biên chọn lời', () => {
  it('thiếu bản tiếng Anh hoặc tiếng Việt thì dùng câu gốc', () => {
    const seg = { orig: 'x', en: '', vi: 'Việt' };
    expect(textFor(seg, 'en')).toBe('x');
    expect(textFor({ orig: 'x' }, 'vi')).toBe('x');
  });

  it('ngôn ngữ không biết thì coi như tiếng Việt', () => {
    expect(textFor({ orig: 'x', vi: 'Việt' }, 'fr')).toBe('Việt');
    expect(textFor({ orig: 'x' }, 'fr')).toBe('x');
  });

  it('không có chữ nào hoặc không có câu thì trả chuỗi rỗng', () => {
    expect(textFor({ orig: '', en: '', vi: '' }, 'vi')).toBe('');
    expect(textFor(undefined, 'en')).toBe('');
  });
});
