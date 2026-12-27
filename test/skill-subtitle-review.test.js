import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { check, fix, format, parse } from '../.claude/skills/subtitle-review/scripts/check_srt.mjs';

const dir = '.claude/skills/subtitle-review';
const cue = (start, end, ...lines) => ({ number: null, start, end, lines });
const numbered = (...cues) => cues.map((c, i) => ({ ...c, number: i + 1 }));
const codes = (cues) => check(cues).map((p) => p.code);
const run = (...args) => spawnSync('node', [`${dir}/scripts/check_srt.mjs`, ...args], { encoding: 'utf8' });
const temp = (name) => {
  const path = join(mkdtempSync(join(tmpdir(), 'srt-')), name);
  copyFileSync(`aim/skill/fixtures/${name}`, path);
  return path;
};

describe('SKILL.md', () => {
  const head = readFileSync(`${dir}/SKILL.md`, 'utf8').split('---')[1];
  const field = (k) => new RegExp(`^${k}: (.*)$`, 'm').exec(head)[1];
  it('tên đúng quy tắc và trùng thư mục', () => {
    expect(field('name')).toBe(basename(dir));
    expect(field('name')).toMatch(/^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  it('mô tả không quá 1024 ký tự', () => expect(field('description').length).toBeLessThanOrEqual(1024));
});

describe('check', () => {
  it.each([
    ['order', numbered(cue(5000, 6000, 'a'), cue(1000, 2000, 'b'))],
    ['bad_time', numbered(cue(2000, 2000, 'a'))],
    ['overlap', numbered(cue(0, 2000, 'a'), cue(1000, 3000, 'b'))],
    ['too_long', numbered(cue(0, 9000, 'a'.repeat(43)))],
    ['too_long', numbered(cue(0, 9000, 'a', 'b', 'c'))],
    ['too_short', numbered(cue(0, 600, 'a'))],
    ['too_fast', numbered(cue(0, 1000, 'a'.repeat(21)))],
    ['empty', numbered(cue(0, 1000))],
  ])('bắt được %s', (code, cues) => expect(codes(cues)).toEqual([code]));
});

describe('fix', () => {
  it('sửa phần an toàn, không đổi chữ', () => {
    const cues = parse(readFileSync('aim/skill/fixtures/cooking.srt', 'utf8'));
    const out = parse(format(fix(cues)));
    const words = (cs) => [...cs].sort((a, b) => a.start - b.start).map((c) => c.lines.join(' '));
    expect(words(out)).toEqual(words(cues));
    expect(out.map((c) => c.start)).toEqual(cues.map((c) => c.start).sort((a, b) => a - b));
    expect(new Set(codes(out))).toEqual(new Set(['too_fast', 'too_long']));
  });
  it('không kéo dài lấn sang câu sau', () => {
    expect(fix([cue(0, 100, 'xin chào'), cue(300, 2000, 'b')])[0].end).toBe(300);
  });
});

describe('dòng lệnh', () => {
  it('file tốt: mã 0 và không tạo bản sao', () => {
    const f = temp('clean.srt');
    expect(run(f, '--fix').status).toBe(0);
    expect(existsSync(f.replace('.srt', '.fixed.srt'))).toBe(false);
  });
  it('không sửa file gốc, không ghi đè bản sao đã có', () => {
    const f = temp('interview.srt');
    const before = readFileSync(f, 'utf8');
    expect(run(f, '--fix').status).toBe(1);
    expect(readFileSync(f, 'utf8')).toBe(before);
    expect(run(f, '--fix')).toMatchObject({ status: 2, stderr: expect.stringContaining('already exists') });
  });
  it('mã 2 khi không đọc được', () => {
    const f = temp('clean.srt');
    writeFileSync(f, '1\nkhông có giờ\nabc\n');
    for (const args of [[f], ['khong-co.srt'], ['package.json'], [], [f, '--force']]) expect(run(...args).status).toBe(2);
  });
});
