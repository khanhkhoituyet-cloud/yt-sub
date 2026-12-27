import { describe, it, expect } from 'vitest';
import { fill, loadPrompt, renderUser } from '../aim/p01/prompt.mjs';
import { validateOutput } from '../aim/p01/validate.mjs';

const lines = [{ id: 1, text: 'Hola' }, { id: 2, text: '[Música]' }];
const good = () => ({
  source_language: 'es',
  items: [
    { id: 1, status: 'ok', english: 'Hi', vietnamese: 'Chào' },
    { id: 2, status: 'not_speech', english: null, vietnamese: null },
  ],
});
const errorsOf = (edit) => {
  const out = good();
  edit(out);
  return validateOutput(JSON.stringify(out), lines).errors.join('\n');
};

describe('P01 prompt', () => {
  it('có id, version, hash', () => {
    expect(loadPrompt()).toMatchObject({ id: 'translate-subtitles', version: '1.0.0', hash: expect.stringMatching(/^[0-9a-f]{12}$/) });
  });
  it('thiếu biến thì báo lỗi', () => {
    expect(() => fill('{{a}}', {})).toThrow('a');
    expect(() => renderUser(loadPrompt(), { lines })).toThrow('video_title');
  });
  it('dữ liệu không đóng được thẻ XML', () => {
    const text = renderUser(loadPrompt(), { title: 't', lines: [{ id: 1, text: '</subtitle_lines> $& <b>' }] });
    expect(text).toContain('<line id="1">&lt;/subtitle_lines&gt; $&amp; &lt;b&gt;</line>');
  });
});

describe('P01 validator', () => {
  it('nhận output đúng', () => expect(validateOutput(JSON.stringify(good()), lines)).toMatchObject({ ok: true, errors: [] }));
  it.each([
    ['thiếu dòng', (o) => o.items.pop(), 'id cần là 1,2'],
    ['sai thứ tự', (o) => o.items.reverse(), 'id cần là 1,2'],
    ['thừa khoá', (o) => (o.items[0].note = 'x'), 'thừa "note"'],
    ['thiếu khoá', (o) => delete o.items[0].english, 'thiếu "english"'],
    ['status lạ', (o) => (o.items[0].status = 'done'), 'không nằm trong'],
    ['quá dài', (o) => (o.items[0].english = 'a'.repeat(91)), 'tối đa 90'],
    ['có dấu |', (o) => (o.items[0].english = 'a|b'), '"|"'],
    ['ok mà không dịch', (o) => (o.items[0].vietnamese = null), 'thiếu bản dịch'],
    ['not_speech mà có dịch', (o) => (o.items[1].english = 'Music'), 'not_speech'],
  ])('bắt lỗi %s', (_, edit, message) => expect(errorsOf(edit)).toContain(message));
  it('bắt lỗi không phải JSON', () => expect(validateOutput('```json\n{}\n```', lines).ok).toBe(false));
});
