// Ba cách gọi model, cùng một giao diện: nhận { system, tools, messages }, trả { stop_reason, content, usage }.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { schemaError } from './guard.mjs';
import { writeAtomic } from './store.mjs';

export const MODEL = 'claude-haiku-5-5';
export const estimate = (x) => Math.ceil((typeof x === 'string' ? x : JSON.stringify(x)).length / 3.5);

// Model trả lời bằng một object JSON. `tools` rỗng nghĩa là đã xong.
export const REPLY = {
  type: 'object', additionalProperties: false, required: ['text', 'tools'],
  properties: {
    text: { type: 'string' },
    tools: { type: 'array', maxItems: 8, items: { type: 'object', additionalProperties: false, required: ['name', 'input'], properties: { name: { type: 'string' }, input: { type: 'object' } } } },
  },
};

export class ReplyError extends Error {}

export function toResponse(raw, { schema = REPLY, usage, stopReason } = {}) {
  let v = raw;
  if (typeof raw === 'string') {
    try {
      v = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch (e) {
      throw new ReplyError(`Your reply was not valid JSON (${e.message}). Reply with one JSON object only.`);
    }
  }
  if (schema !== REPLY) {
    const error = schemaError(schema, v, 'reply');
    if (error) throw new ReplyError(`${error}. Reply again with the whole corrected JSON object.`);
    return { stop_reason: stopReason ?? 'end_turn', data: v, usage };
  }
  if (typeof v?.text !== 'string' || !Array.isArray(v?.tools) || v.tools.some((t) => typeof t?.name !== 'string' || typeof t?.input !== 'object')) {
    throw new ReplyError('Your reply must be {"text": string, "tools": [{"name": string, "input": object}]}.');
  }
  return {
    stop_reason: stopReason ?? (v.tools.length ? 'tool_use' : 'end_turn'),
    content: [...(v.text ? [{ type: 'text', text: v.text }] : []), ...v.tools.map((t) => ({ type: 'tool_use', name: t.name, input: t.input }))],
    usage,
  };
}

const show = (m) => `<${m.role}>\n${typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : JSON.stringify(b))).join('\n')}\n</${m.role}>`;

const RULES = 'Reply with one JSON object and nothing else: {"text": "one short sentence on what you are doing, or your final answer", "tools": [{"name": "...", "input": {...}}]}. Use an empty "tools" list only when the task is finished.';

export function render({ system, tools, messages, schema }) {
  return [system, tools?.length && `<tools>\n${tools.map((t) => JSON.stringify(t)).join('\n')}\n</tools>`, schema ? `Reply with one JSON object that follows this schema, and nothing else:\n${JSON.stringify(schema)}` : RULES, ...messages.map(show)].filter(Boolean).join('\n\n');
}

// Model giả cho test: trả lần lượt các câu viết sẵn.
export const scripted = (replies) => {
  let i = 0;
  const model = async (request) => {
    model.requests.push(structuredClone(request));
    const r = replies[Math.min(i++, replies.length - 1)];
    if (r instanceof Error) throw r;
    const v = typeof r === 'function' ? r(request) : r;
    return v.stop_reason ? { usage: { input_tokens: 100, output_tokens: 10 }, ...v } : toResponse(v, { schema: request.schema, usage: { input_tokens: 100, output_tokens: 10 } });
  };
  model.requests = [];
  model.id = 'scripted';
  return model;
};

// Claude Code trên máy, dùng tài khoản đang đăng nhập. Tắt hết tool có sẵn: chỉ harness này được chạy tool.
export function claudeCli({ id = MODEL, command = 'claude', effort } = {}) {
  const model = ({ schema, signal, ...request }) => new Promise((resolve, reject) => {
    const args = ['-p', '--model', id, '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--output-format', 'json', '--json-schema', JSON.stringify(schema ?? REPLY), ...(effort ? ['--effort', effort] : [])];
    const child = spawn(command, [...args, '--system-prompt', request.system], { stdio: ['pipe', 'pipe', 'pipe'], signal });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('error', (e) => reject(Object.assign(e, { permanent: e.code === 'ENOENT' })));
    child.on('close', () => {
      try {
        const r = JSON.parse(out);
        if (r.is_error) return reject(Object.assign(new Error(String(r.result).slice(0, 300)), { status: r.api_error_status ?? undefined, permanent: /authenticat|sign|log ?in/i.test(r.result) }));
        const u = r.usage ?? {};
        const usage = { input_tokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output_tokens: u.output_tokens ?? 0, cost_usd: r.total_cost_usd };
        const cut = ['max_tokens', 'refusal'].includes(r.stop_reason) ? r.stop_reason : undefined;
        if (cut) return resolve({ stop_reason: cut, content: [], usage });
        resolve(toResponse(r.structured_output ?? r.result, { schema, usage }));
      } catch (e) {
        reject(e instanceof ReplyError ? e : new Error(`Claude Code returned something unreadable: ${out.slice(0, 200)}`));
      }
    });
    child.stdin.end(render({ ...request, schema, system: '' }));
  });
  model.id = id;
  return model;
}

// Cầu nối bằng file: một tiến trình khác (xem bridge.mjs) đọc yêu cầu và ghi câu trả lời.
export function bridge(dir, { id = 'claude-haiku (Claude Code subagent)', everyMs = 100 } = {}) {
  mkdirSync(dir, { recursive: true });
  let n = 0;
  let last = null;
  const model = async (request) => {
    const full = render(request);
    const system = createHash('sha1').update(request.system).digest('hex');
    // Cùng cuộc hội thoại thì chỉ đưa phần mới, giống cách prompt cache dùng lại phần đầu.
    const fresh = !last || last.system !== system || request.messages.length <= last.messages.length || JSON.stringify(request.messages.slice(0, last.messages.length)) !== JSON.stringify(last.messages);
    const text = fresh ? `NEW CONVERSATION. Forget everything before this line.\n\n${full}` : request.messages.slice(last.messages.length).filter((m) => m.role === 'user').map(show).join('\n');
    last = { system, messages: structuredClone(request.messages) };
    n += 1;
    writeAtomic(`${dir}/request.json`, JSON.stringify({ n, text }));
    const answer = `${dir}/answer-${n}.txt`;
    while (!existsSync(answer)) {
      request.signal?.throwIfAborted();
      await new Promise((r) => setTimeout(r, everyMs));
    }
    const raw = readFileSync(answer, 'utf8');
    rmSync(answer);
    return toResponse(raw, { schema: request.schema, usage: { input_tokens: estimate(full), output_tokens: estimate(raw), estimated: true } });
  };
  model.id = id;
  model.end = (summary = 'ALL DONE. Stop now.') => writeAtomic(`${dir}/request.json`, JSON.stringify({ n: n + 1, text: summary, end: true }));
  return model;
}
