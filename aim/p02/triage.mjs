import { readFileSync } from 'node:fs';
import { fill, loadPrompt } from '../p01/prompt.mjs';
import { checkSchema } from '../p01/validate.mjs';

export const CATEGORIES = ['gemini_limit', 'api_key', 'video_unavailable', 'subtitle_text', 'subtitle_timing', 'app_ui', 'cannot_classify'];
export const PRIORITIES = ['P1', 'P2', 'P3'];

export const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'category', 'priority', 'evidence'],
        properties: {
          id: { type: 'integer' },
          category: { type: 'string', enum: CATEGORIES },
          priority: { type: 'string', enum: PRIORITIES },
          evidence: { type: ['string', 'null'], maxLength: 80 },
        },
      },
    },
  },
};

const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const load = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
export const sets = { dev: load('./dev.json'), holdout: load('./holdout.json'), 'holdout-2': load('./holdout-2.json') };
export const promptFor = (version) => loadPrompt(`../p02/prompt.v${version}.md`);

export function renderReports(prompt, reports) {
  const user = fill(prompt.user, {
    bug_reports: reports.map((r) => `<report id="${r.id}">${escapeXml(r.text)}</report>`).join('\n'),
  });
  return `${prompt.system}\n\n${user}\n`;
}

// Chấm từng dòng, để một dòng sai không làm hỏng kết quả của các dòng khác.
export function validateTriage(text, reports) {
  let out;
  try {
    out = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`không phải JSON: ${e.message}`], items: [] };
  }
  const errors = checkSchema(out, schema);
  if (errors.length) return { ok: false, errors, items: [] };
  const got = out.items.map((i) => i.id).join(',');
  const want = reports.map((r) => r.id).join(',');
  if (got !== want) return { ok: false, errors: [`id cần là ${want}, nhận ${got}`], items: [] };

  const items = out.items.map((item, n) => {
    const itemErrors = [];
    if (item.category === 'cannot_classify') {
      if (item.evidence !== null) itemErrors.push('cannot_classify thì evidence phải là null');
      if (item.priority !== 'P3') itemErrors.push('cannot_classify thì priority phải là P3');
    } else if (!item.evidence?.trim() || !reports[n].text.includes(item.evidence)) {
      itemErrors.push(`evidence không có trong báo cáo: "${item.evidence}"`);
    }
    return { ...item, errors: itemErrors };
  });
  const all = items.flatMap((i) => i.errors.map((e) => `báo cáo ${i.id}: ${e}`));
  return { ok: !all.length, errors: all, items };
}

export function score(text, labels) {
  const { errors, items } = validateTriage(text, labels);
  const rows = labels.map((l, n) => {
    const i = items[n];
    return { id: l.id, valid: !!i && !i.errors.length, category: i?.category === l.category, priority: i?.priority === l.priority, got: i };
  });
  const count = (f) => rows.filter(f).length;
  return {
    errors,
    rows,
    valid: count((r) => r.valid),
    category: count((r) => r.category),
    priority: count((r) => r.priority),
    both: count((r) => r.valid && r.category && r.priority),
  };
}
