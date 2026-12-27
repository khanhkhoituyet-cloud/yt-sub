import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

export const schema = JSON.parse(read('./schema.json'));

const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function loadPrompt(file = './prompt.v1.md') {
  const raw = read(file);
  const [, id, version] = /<!-- id: (\S+) \| version: (\S+) -->/.exec(raw) ?? [];
  const [head, user] = raw.split('<!-- USER -->');
  const system = head?.split('<!-- SYSTEM -->')[1];
  if (!id || !system || !user) throw new Error(`Prompt file ${file} thiếu id, SYSTEM hoặc USER`);
  const hash = createHash('sha256').update(raw).digest('hex').slice(0, 12);
  return { id, version, hash, system: system.trim(), user: user.trim() };
}

// Thiếu biến thì báo lỗi ngay, không gửi prompt còn chỗ trống cho model.
export function fill(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (vars[key] == null) throw new Error(`Thiếu biến "${key}" cho prompt`);
    return vars[key];
  });
}

export function renderUser(prompt, { title, lines }) {
  return fill(prompt.user, {
    video_title: title == null ? null : escapeXml(title),
    subtitle_lines: lines?.map((l) => `<line id="${l.id}">${escapeXml(l.text)}</line>`).join('\n'),
  });
}
