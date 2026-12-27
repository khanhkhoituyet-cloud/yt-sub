// Chốt chặn bằng code: chạy trước mỗi tool, bất kể model nói gì.
import { readFileSync } from 'node:fs';
import { TOOLS, numbers } from './tools.mjs';

export const loadPolicy = () => JSON.parse(readFileSync(new URL('./permissions.json', import.meta.url), 'utf8'));

// deny thắng ask, ask thắng allow. Tool không có trong danh sách thì phải hỏi.
export function permission(policy, name, mode) {
  if (policy.deny.includes(name)) return 'deny';
  if (mode === 'plan' && TOOLS[name].writes) return 'deny';
  if (policy.ask.includes(name)) return 'ask';
  return policy.allow.includes(name) || policy.allowInExecuteMode.includes(name) ? 'allow' : 'ask';
}

// Mỗi hook trả về lý do để chặn, hoặc không trả gì.
export const HOOKS = [
  // Con số trong lời thoại (300 gram, 10 phút) không được mất khi rút gọn câu.
  function keepNumbers({ name, input, state }) {
    if (name !== 'edit_cue') return;
    const c = state.work.cues[input.cue - 1];
    const o = c && state.work.original.find((x) => x.id === c.id);
    if (!o) return;
    const had = numbers(o.lines.join(' '));
    if (had.join() !== numbers(input.lines.join(' ')).join()) return `The numbers in this cue must stay exactly: ${had.join(', ') || 'none'}.`;
  },
  // Ký tự mũi tên trong lời thoại làm hỏng định dạng SRT.
  function keepFormat({ name, input }) {
    if (name === 'edit_cue' && input.lines.some((l) => l.includes('-->') || l.includes('\n'))) return 'A line cannot contain "-->" or a line break.';
  },
];

// Kiểm input theo schema. Chỉ hỗ trợ đúng những từ khoá mà TOOLS dùng.
export function schemaError(s, v, path = 'input') {
  if (s.oneOf) return s.oneOf.some((o) => !schemaError(o, v, path)) ? null : `${path} does not match any allowed form: ${JSON.stringify(s.oneOf.map((o) => Object.fromEntries(Object.entries(o.properties).map(([k, p]) => [k, p.const ?? p.type]))))}`;
  if ('const' in s) return v === s.const ? null : `${path} must be ${JSON.stringify(s.const)}`;
  if (s.enum) return s.enum.includes(v) ? null : `${path} must be one of ${s.enum.join(', ')}`;
  if (s.type === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return `${path} must be an object`;
    const missing = s.required.find((k) => !(k in v));
    if (missing) return `${path}.${missing} is missing`;
    const extra = Object.keys(v).find((k) => !(k in s.properties));
    if (extra) return `${path}.${extra} is not a known field`;
    for (const k of Object.keys(v)) {
      const e = schemaError(s.properties[k], v[k], `${path}.${k}`);
      if (e) return e;
    }
    return null;
  }
  if (s.type === 'array') {
    if (!Array.isArray(v)) return `${path} must be a list`;
    if (v.length < (s.minItems ?? 0) || v.length > (s.maxItems ?? Infinity)) return `${path} must have ${s.minItems ?? 0} to ${s.maxItems ?? 'any number of'} items, not ${v.length}`;
    for (const [i, x] of v.entries()) {
      const e = schemaError(s.items, x, `${path}[${i}]`);
      if (e) return e;
    }
    return null;
  }
  if (s.type === 'integer' || s.type === 'number') {
    if (typeof v !== 'number' || (s.type === 'integer' && !Number.isInteger(v))) return `${path} must be ${s.type === 'integer' ? 'a whole number' : 'a number'}`;
    if (v < (s.minimum ?? -Infinity) || v > (s.maximum ?? Infinity)) return `${path} must be between ${s.minimum ?? 'any'} and ${s.maximum ?? 'any'}`;
    return null;
  }
  if (s.type === 'boolean') return typeof v === 'boolean' ? null : `${path} must be true or false`;
  if (typeof v !== 'string') return `${path} must be text`;
  if ([...v].length < (s.minLength ?? 0) || [...v].length > (s.maxLength ?? Infinity)) return `${path} must be ${s.minLength ?? 0} to ${s.maxLength ?? 'any'} characters`;
  if (s.pattern && !new RegExp(s.pattern).test(v)) return `${path} must match ${s.pattern}`;
  return null;
}
