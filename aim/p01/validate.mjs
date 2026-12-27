import { schema } from './prompt.mjs';

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);

// Chỉ hỗ trợ các từ khoá JSON Schema dùng trong schema.json.
export function checkSchema(value, s = schema, path = '$') {
  const type = typeOf(value);
  if (![s.type].flat().includes(type)) return [`${path}: cần ${[s.type].flat().join(' hoặc ')}, nhận ${type}`];
  const errors = [];
  if (s.enum && !s.enum.includes(value)) errors.push(`${path}: "${value}" không nằm trong ${s.enum.join(', ')}`);
  if (type === 'string') {
    if (s.pattern && !new RegExp(s.pattern).test(value)) errors.push(`${path}: "${value}" sai định dạng`);
    if (s.maxLength && [...value].length > s.maxLength) errors.push(`${path}: dài ${[...value].length}, tối đa ${s.maxLength}`);
  }
  if (type === 'array') {
    if (value.length < (s.minItems ?? 0)) errors.push(`${path}: cần ít nhất ${s.minItems} phần tử`);
    value.forEach((v, i) => errors.push(...checkSchema(v, s.items, `${path}[${i}]`)));
  }
  if (type === 'object') {
    for (const k of s.required ?? []) if (!Object.hasOwn(value, k)) errors.push(`${path}: thiếu "${k}"`);
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(s.properties, k)) errors.push(...checkSchema(v, s.properties[k], `${path}.${k}`));
      else errors.push(`${path}: thừa "${k}"`);
    }
  }
  return errors;
}

// Luật mà schema không diễn tả được: đủ dòng, đúng thứ tự, trạng thái khớp với bản dịch.
function checkRules(out, lines) {
  const errors = [];
  const got = out.items.map((i) => i.id).join(',');
  const want = lines.map((l) => l.id).join(',');
  if (got !== want) errors.push(`id cần là ${want}, nhận ${got}`);
  for (const { id, status, english, vietnamese } of out.items) {
    const texts = [english, vietnamese];
    if (texts.some((t) => t?.includes('|'))) errors.push(`dòng ${id}: có ký tự "|"`);
    if (texts.some((t) => t !== null && !t.trim())) errors.push(`dòng ${id}: bản dịch rỗng`);
    if (status === 'ok' && texts.includes(null)) errors.push(`dòng ${id}: status ok nhưng thiếu bản dịch`);
    if (status === 'not_speech' && texts.some((t) => t !== null)) errors.push(`dòng ${id}: not_speech nhưng có bản dịch`);
    if ((english === null) !== (vietnamese === null)) errors.push(`dòng ${id}: chỉ có một bản dịch`);
  }
  return errors;
}

export function validateOutput(text, lines) {
  let out;
  try {
    out = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`không phải JSON: ${e.message}`] };
  }
  const errors = checkSchema(out);
  if (!errors.length) errors.push(...checkRules(out, lines));
  return { ok: !errors.length, errors, value: out };
}
