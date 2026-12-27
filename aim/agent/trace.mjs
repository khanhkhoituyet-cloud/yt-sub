// Ghi vết: mỗi dòng là một sự kiện, cùng một trace_id cho cả lần chạy.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class Trace {
  constructor(id, path = null, clock = () => new Date()) {
    Object.assign(this, { id, path, clock, events: [] });
    if (path) mkdirSync(dirname(path), { recursive: true });
  }

  add(type, data = {}) {
    const event = { time: this.clock().toISOString(), trace_id: this.id, type, ...data };
    this.events.push(event);
    if (this.path) appendFileSync(this.path, `${JSON.stringify(event)}\n`);
    return event;
  }
}

// Loại lỗi được suy ra từ vết, không hỏi model.
export function failures(events) {
  const found = new Map();
  const hit = (kind, detail) => found.set(kind, [...(found.get(kind) ?? []), detail]);
  for (const e of events) {
    if (e.type === 'tool' && e.outcome === 'unknown_tool') hit('hallucinated_tool', e.tool);
    if (e.type === 'tool' && e.outcome === 'bad_input') hit('bad_arguments', `${e.tool}: ${e.result}`);
    if (e.type === 'tool' && e.outcome === 'denied') hit('denied_action', `${e.tool}: ${e.result}`);
    if (e.type === 'tool' && e.outcome === 'tool_error') hit('tool_error', `${e.tool}: ${e.result}`);
    if (e.type === 'gate' && !e.ok) hit('premature_completion', e.reasons.join('; '));
    if (e.type === 'retry') hit(e.kind === 'reply' ? 'invalid_reply' : 'transient_api_error', e.error);
    if (e.type === 'model' && e.stop_reason === 'max_tokens') hit('truncated_reply', `turn ${e.turn}`);
    if (e.type === 'stop' && e.status !== 'done') hit(e.status, e.reason);
  }
  return Object.fromEntries(found);
}
