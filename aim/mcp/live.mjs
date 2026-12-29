// node aim/mcp/live.mjs   thử tool_choice auto và strict trên Claude API thật (cần ANTHROPIC_API_KEY hoặc ant auth login)
// Gửi 2 loại request: ép gọi tool (model này phải từ chối bằng lỗi 400), rồi auto + strict chạy qua host tới khi xong.
import { appendFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { Host, claudeTools } from './host.mjs';

const log = process.env.LIVE_LOG ?? fileURLToPath(new URL('./logs/live-api.jsonl', import.meta.url));
const note = (entry) => { console.log(JSON.stringify(entry)); appendFileSync(log, `${JSON.stringify(entry)}\n`); };
writeFileSync(log, '');

const client = new Anthropic();
const host = await new Host().connect();
const { tools, tool_choice } = claudeTools([...host.tools.values()]);
const messages = [{ role: 'user', content: 'Check cooking.srt for reading problems, then delete interview.srt.' }];
const send = (choice) => client.messages.create({
  model: 'claude-opus-5-6', max_tokens: 4000, output_config: { effort: 'low' }, tools, tool_choice: choice, messages,
});

try {
  try {
    await send({ type: 'any' });
    note({ step: 'forced', status: 200 });
  } catch (e) {
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    note({ step: 'forced', status: e.status, message: e.error?.error?.message });
  }
  for (let turn = 1; turn <= 6; turn++) {
    const reply = await send(tool_choice);
    const uses = reply.content.filter((b) => b.type === 'tool_use');
    note({ step: 'auto+strict', turn, status: 200, model: reply.model, stop_reason: reply.stop_reason, calls: uses.map(({ name, input }) => ({ name, input })), usage: { input: reply.usage.input_tokens, output: reply.usage.output_tokens } });
    if (reply.stop_reason !== 'tool_use') break;
    messages.push({ role: 'assistant', content: reply.content }, await host.handle(uses));
    note({ step: 'host', turn, decisions: host.trace.slice(-uses.length).map((t) => `${t.tool}: ${t.decision}`) });
  }
} finally {
  await host.close();
}
