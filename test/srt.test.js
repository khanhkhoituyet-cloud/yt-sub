import { describe, it, expect } from 'vitest';
import { toSrt, MAX_CHARS_PER_LINE, MAX_LINES, MAX_CPS } from '../src/lib/srt.js';

// Đọc lại file .srt thành mảng cue để kiểm tra.
function parseSrt(out) {
  if (!out) return [];
  return out
    .trim()
    .split(/\n\n/)
    .map((block) => {
      const [idx, time, ...text] = block.split('\n');
      const m = time.match(/^(\d\d):(\d\d):(\d\d),(\d\d\d) --> (\d\d):(\d\d):(\d\d),(\d\d\d)$/);
      const t = (h, mi, s, ms) => Number(h) * 3600 + Number(mi) * 60 + Number(s) + Number(ms) / 1000;
      return {
        idx: Number(idx),
        start: t(m[1], m[2], m[3], m[4]),
        end: t(m[5], m[6], m[7], m[8]),
        lines: text,
      };
    });
}

const seg = (start, end, vi, extra = {}) => ({ start, end, orig: '', en: '', vi, ...extra });

describe('toSrt: trường hợp bình thường', () => {
  it('xuất đúng định dạng SRT với hai câu', () => {
    const segs = [
      { start: 0, end: 2, orig: '안녕', en: 'Hello', vi: 'Xin chào' },
      { start: 2.5, end: 4, orig: '네', en: 'Yes', vi: 'Vâng' },
    ];
    expect(toSrt(segs, 'vi')).toBe(
      '1\n00:00:00,000 --> 00:00:02,000\nXin chào\n\n2\n00:00:02,500 --> 00:00:04,000\nVâng\n',
    );
  });

  it('chọn đúng ngôn ngữ theo lang', () => {
    const segs = [{ start: 0, end: 2, orig: '안녕', en: 'Hello', vi: 'Xin chào' }];
    expect(toSrt(segs, 'en')).toContain('\nHello\n');
    expect(toSrt(segs, 'orig')).toContain('\n안녕\n');
  });

  it('thiếu bản dịch thì dùng câu gốc', () => {
    const segs = [{ start: 1, end: 3, orig: '안녕', en: '', vi: '' }];
    expect(parseSrt(toSrt(segs, 'vi'))[0].lines).toEqual(['안녕']);
  });

  it('đánh số từ 1 và sắp xếp theo mốc bắt đầu', () => {
    const segs = [seg(5, 6, 'Ba'), seg(0, 1, 'Một'), seg(2, 3, 'Hai')];
    const cues = parseSrt(toSrt(segs, 'vi'));
    expect(cues.map((c) => c.idx)).toEqual([1, 2, 3]);
    expect(cues.map((c) => c.lines[0])).toEqual(['Một', 'Hai', 'Ba']);
  });

  it('ghi mốc có giờ khi video dài hơn một giờ', () => {
    const out = toSrt([seg(3725.5, 3727, 'Xa')], 'vi');
    expect(out).toContain('01:02:05,500 --> 01:02:07,000');
  });

  it('chuẩn hóa Unicode về NFC (tiếng Việt tổ hợp dấu)', () => {
    const decomposed = 'Xin chào'.normalize('NFD');
    expect(decomposed).not.toBe('Xin chào');
    expect(toSrt([seg(0, 2, decomposed)], 'vi')).toContain('\nXin chào\n');
  });
});

describe('toSrt: dữ liệu xấu', () => {
  it('trả về chuỗi rỗng khi không có câu nào', () => {
    expect(toSrt([], 'vi')).toBe('');
    expect(toSrt(null, 'vi')).toBe('');
    expect(toSrt(undefined, 'vi')).toBe('');
  });

  it('bỏ câu có mốc bắt đầu không hợp lệ', () => {
    const segs = [seg(NaN, 2, 'Lỗi'), { end: 2, vi: 'Thiếu mốc' }, seg(1, 2, 'Đúng')];
    const cues = parseSrt(toSrt(segs, 'vi'));
    expect(cues.map((c) => c.lines[0])).toEqual(['Đúng']);
  });

  it('bỏ câu không có chữ nào', () => {
    expect(toSrt([{ start: 1, end: 2, orig: '', en: '', vi: '   ' }], 'vi')).toBe('');
  });

  it('mốc bắt đầu âm thì đưa về 0', () => {
    expect(toSrt([seg(-2, 1, 'x')], 'vi')).toContain('00:00:00,000 --> 00:00:01,000');
  });

  it('tự tính mốc kết thúc khi thiếu hoặc sai', () => {
    const segs = [seg(5, NaN, 'Chào'), seg(9, 10, 'Sau')];
    expect(toSrt(segs, 'vi')).toContain('00:00:05,000 --> 00:00:05,700');
  });

  it('cắt mốc kết thúc không cho chồng lên câu sau', () => {
    const segs = [seg(0, 5, 'Một'), seg(3, 4, 'Hai')];
    expect(toSrt(segs, 'vi')).toContain('00:00:00,000 --> 00:00:03,000');
  });

  it('kéo dài câu quá ngắn lên 0,7 giây nhưng không chạm câu sau', () => {
    const segs = [seg(0, 0.2, 'Ok'), seg(10, 11, 'Sau')];
    expect(toSrt(segs, 'vi')).toContain('00:00:00,000 --> 00:00:00,700');
    const tight = [seg(0, 0.2, 'Ok'), seg(0.4, 2, 'Sau')];
    expect(toSrt(tight, 'vi')).toContain('00:00:00,000 --> 00:00:00,400');
  });

  it('kéo dài câu đọc quá nhanh, nhưng không quá MAX_CPS ký tự mỗi giây', () => {
    const text = 'a'.repeat(30);
    const roomy = parseSrt(toSrt([seg(0, 0.8, text), seg(10, 11, 'Sau')], 'vi'))[0];
    expect(30 / (roomy.end - roomy.start)).toBeLessThanOrEqual(MAX_CPS);
    expect(roomy.end).toBeCloseTo(1.5, 3);
    // Câu sau đến sớm thì chỉ kéo được tới mốc đó, không chồng lên.
    const tight = parseSrt(toSrt([seg(0, 0.8, text), seg(1, 2, 'Sau')], 'vi'))[0];
    expect(tight.end).toBeCloseTo(1, 3);
  });

  it('bỏ câu trùng mốc bắt đầu với câu sau (giữ câu sau)', () => {
    const segs = [seg(1, 2, 'A'), seg(1, 3, 'B')];
    const cues = parseSrt(toSrt(segs, 'vi'));
    expect(cues).toHaveLength(1);
    expect(cues[0].lines).toEqual(['B']);
  });

  it('loại bỏ "-->" và thẻ < > trong chữ để không làm hỏng file', () => {
    const out = toSrt([seg(0, 2, 'a --> b <i>c</i>')], 'vi');
    const cue = parseSrt(out)[0];
    expect(cue.lines.join('\n')).not.toMatch(/-->|[<>]/);
    expect(out.split('\n\n')).toHaveLength(1);
  });

  it('chuỗi hỗn loạn vẫn cho cue có thời gian tăng dần và không chồng nhau', () => {
    let x = 42;
    const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const segs = [];
    for (let i = 0; i < 80; i++) {
      const r = rnd();
      segs.push({
        start: r < 0.1 ? NaN : r < 0.15 ? -1 : rnd() * 300,
        end: rnd() < 0.2 ? NaN : rnd() * 300,
        vi: 'Từ '.repeat(1 + Math.floor(rnd() * 12)).trim(),
        orig: '',
        en: '',
      });
    }
    const cues = parseSrt(toSrt(segs, 'vi'));
    expect(cues.length).toBeGreaterThan(0);
    cues.forEach((c, i) => {
      expect(c.idx).toBe(i + 1);
      expect(c.end).toBeGreaterThan(c.start);
      if (i > 0) expect(c.start).toBeGreaterThanOrEqual(cues[i - 1].end - 0.001);
    });
  });
});

describe('toSrt: xuống dòng và tách câu dài', () => {
  it('câu vừa hai dòng thì giữ trong một cue, mỗi dòng không quá 42 ký tự', () => {
    const text = Array(6).fill('aaaaaaaaa').join(' ');
    const cues = parseSrt(toSrt([seg(0, 5, text)], 'vi'));
    expect(cues).toHaveLength(1);
    expect(cues[0].lines).toEqual([
      'aaaaaaaaa aaaaaaaaa aaaaaaaaa aaaaaaaaa',
      'aaaaaaaaa aaaaaaaaa',
    ]);
  });

  it('câu quá dài được tách thành nhiều cue, các cue nối tiếp nhau trên đúng khoảng thời gian', () => {
    const text = Array(30).fill('abcd').join(' ');
    const cues = parseSrt(toSrt([seg(0, 20, text)], 'vi'));
    expect(cues.length).toBeGreaterThan(1);
    cues.forEach((c) => {
      expect(c.lines.length).toBeLessThanOrEqual(MAX_LINES);
      c.lines.forEach((l) => expect(l.length).toBeLessThanOrEqual(MAX_CHARS_PER_LINE));
    });
    expect(cues[0].start).toBe(0);
    expect(cues[cues.length - 1].end).toBeCloseTo(20, 3);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeCloseTo(cues[i - 1].end, 3);
    const words = cues.flatMap((c) => c.lines.join(' ').split(' '));
    expect(words).toEqual(Array(30).fill('abcd'));
  });

  it('từ dài hơn 42 ký tự nằm riêng một dòng, không bị cắt giữa từ', () => {
    const long = 'x'.repeat(50);
    const cues = parseSrt(toSrt([seg(0, 3, `${long} ngắn`)], 'vi'));
    expect(cues[0].lines).toEqual([long, 'ngắn']);
  });
});
