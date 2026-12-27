// Host: nhận tool_use của model, kiểm tra, hỏi quyền, gọi MCP server, trả tool_result.
// Quyền do file này và server quyết định. Model chỉ đề xuất.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client, fromJsonSchema } from '@modelcontextprotocol/client';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/client/stdio';

const MAX_SAME_CALL = 3;
const MAX_TRIES = 3;
const here = (name) => fileURLToPath(new URL(name, import.meta.url));

export const loadPolicy = (path = here('./permissions.json')) => JSON.parse(readFileSync(path, 'utf8'));

// deny thắng ask, ask thắng allow. Tool không có trong danh sách thì phải hỏi.
export function decide(policy, tool) {
  if (policy.deny.includes(tool)) return 'deny';
  if (policy.ask.includes(tool)) return 'ask';
  return policy.allow.includes(tool) ? 'allow' : 'ask';
}

export class Host {
  // approve(call) hỏi người dùng. Mặc định là không, vì không có ai trả lời.
  constructor({ policy = loadPolicy(), approve = async () => false, tracePath = null, secrets = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    Object.assign(this, { policy, approve, tracePath, wait });
    this.secrets = secrets.filter(Boolean);
    this.trace = tracePath && existsSync(tracePath) ? readFileSync(tracePath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  }

  // Server chạy với môi trường tối thiểu, chỉ thêm các biến được đưa vào đây.
  async connect(env = {}) {
    if (env.SUBTITLES_TOKEN) this.secrets.push(env.SUBTITLES_TOKEN);
    this.client = new Client({ name: 'yt-sub-host', version: '1.0.0' });
    await this.client.connect(new StdioClientTransport({
      command: process.execPath, args: [here('./server.mjs')], env: { ...getDefaultEnvironment(), ...env }, stderr: 'ignore',
    }));
    this.tools = new Map((await this.client.listTools()).tools.map((t) => [t.name, t]));
    return this;
  }

  close() {
    return this.client.close();
  }

  record(entry) {
    let line = JSON.stringify({ time: new Date().toISOString(), ...entry });
    for (const s of this.secrets) line = line.replaceAll(JSON.stringify(s).slice(1, -1), '[REDACTED]');
    this.trace.push(JSON.parse(line));
    if (this.tracePath) appendFileSync(this.tracePath, `${line}\n`);
  }

  // Mọi tool_use của một lượt được trả lời trong đúng một message, đúng id, đúng thứ tự.
  async handle(toolUses) {
    const content = [];
    for (const { id, name, input } of toolUses) {
      const { decision, isError, text } = await this.run(name, input);
      this.record({ id, tool: name, input, decision, is_error: isError, result: text });
      content.push({ type: 'tool_result', tool_use_id: id, ...(isError && { is_error: true }), content: text });
    }
    return { role: 'user', content };
  }

  async run(name, input) {
    const stop = (decision, text) => ({ decision, isError: true, text });
    const tool = this.tools.get(name);
    if (!tool) return stop('invalid', `There is no tool named "${name}". Available tools: ${[...this.tools.keys()].join(', ')}.`);

    const { issues } = await fromJsonSchema(tool.inputSchema)['~standard'].validate(input);
    if (issues) return stop('invalid', `Invalid input for ${name}: ${issues.map((i) => i.message).join('; ')}. Fix the input and call it again.`);

    const same = this.trace.filter((t) => t.tool === name && JSON.stringify(t.input) === JSON.stringify(input)).length;
    if (same >= MAX_SAME_CALL) return stop('loop', `${name} was already called ${same} times with this exact input. Use the earlier results, or tell the user what is blocking you.`);

    const decision = decide(this.policy, name);
    if (decision === 'deny') return stop('deny', `The user's settings do not allow ${name}. Do not retry or work around it. Tell the user it was not done.`);
    if (decision === 'ask' && !(await this.approve({ name, input }))) return stop('ask: no', `The user did not approve ${name}, so nothing was changed. Do not retry. Ask the user what they want instead.`);

    const passed = decision === 'ask' ? 'ask: yes' : 'allow';
    for (let attempt = 1; ; attempt++) {
      try {
        const out = await this.client.callTool({ name, arguments: input });
        return { decision: passed, isError: !!out.isError, text: out.content.map((c) => c.text).join('\n') };
      } catch (e) {
        // Lỗi kết nối hoặc hết giờ. Thử lại an toàn vì tool đọc không đổi gì, tool ghi có idempotency_key.
        if (attempt === MAX_TRIES) return stop(passed, `${name} did not answer after ${MAX_TRIES} tries. Tell the user the subtitle library is not reachable.`);
        await this.wait(500 * 2 ** attempt * (0.5 + Math.random() / 2));
      }
    }
  }
}

// Phần tools của một request Messages API. strict không nhận minimum/maximum nên bỏ, server vẫn tự kiểm.
export function claudeTools(tools) {
  const clean = (s) => {
    if (Array.isArray(s)) return s.map(clean);
    if (s === null || typeof s !== 'object') return s;
    return Object.fromEntries(Object.entries(s).filter(([k]) => !['$schema', 'minimum', 'maximum'].includes(k)).map(([k, v]) => [k, clean(v)]));
  };
  return {
    tool_choice: { type: 'auto' },
    tools: tools.map((t) => ({ name: t.name, description: t.description, strict: true, input_schema: clean(t.inputSchema) })),
  };
}
