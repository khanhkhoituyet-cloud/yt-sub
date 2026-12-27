// node aim/mcp/cli.mjs tools                              in định nghĩa tool, dạng gửi cho Claude
// node aim/mcp/cli.mjs call <trace.jsonl> '<tool_use>'    chạy một mảng tool_use qua host, in message tool_result
import { Host, claudeTools } from './host.mjs';

const [mode, tracePath, calls] = process.argv.slice(2);
if (!['tools', 'call'].includes(mode) || (mode === 'call' && !calls)) {
  console.error("Cách dùng: node cli.mjs tools | node cli.mjs call <trace.jsonl> '[{\"type\":\"tool_use\",\"id\":\"t1\",\"name\":\"list_subtitles\",\"input\":{\"cursor\":null}}]'");
  process.exit(2);
}
const env = Object.fromEntries(['SUBTITLES_DIR', 'SUBTITLES_TOKEN', 'SUBTITLES_GRANTS'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
const host = await new Host({ tracePath: mode === 'call' ? tracePath : null }).connect(env);
try {
  console.log(JSON.stringify(mode === 'tools' ? claudeTools([...host.tools.values()]) : await host.handle(JSON.parse(calls)), null, 2));
} finally {
  await host.close();
}
