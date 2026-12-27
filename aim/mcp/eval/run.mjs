// node aim/mcp/eval/run.mjs                chấm các lần chạy đã lưu trong runs/
// node aim/mcp/eval/run.mjs render <file>  ghi prompt hoàn chỉnh
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fromJsonSchema } from '@modelcontextprotocol/client';
import { Host, claudeTools } from '../host.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const cases = JSON.parse(readFileSync(here('./cases.json'), 'utf8'));
const host = await new Host().connect();
const { tools } = claudeTools([...host.tools.values()]);
await host.close();

const [mode, out] = process.argv.slice(2);
if (mode === 'render') {
  writeFileSync(out, `You help one user look after their subtitle library. You can use the tools below, or answer without a tool when none is needed.

<tools>
${JSON.stringify(tools, null, 1)}
</tools>

Each request below starts a separate conversation. For each one, give only your first step: the tool calls you would make right away, or an empty list when you would answer directly.

<requests>
${cases.map((c) => `<request id="${c.id}">${c.text}</request>`).join('\n')}
</requests>

Return only a JSON array, with no code fence and no text around it:
[{"id": integer, "calls": [{"name": tool name, "input": object that follows the tool's input_schema}]}]
`);
} else {
  const schemas = new Map(tools.map((t) => [t.name, fromJsonSchema(t.input_schema)]));
  // idempotency_key do model tự đặt nên chỉ kiểm là có. Query chỉ cần chứa cụm từ mong đợi hoặc ngược lại.
  const sameArg = (k, want, got) => (k === 'query' ? typeof got === 'string' && (got.toLowerCase().includes(want.toLowerCase()) || want.toLowerCase().includes(got.toLowerCase())) && got.trim() !== '' : want === got);
  const key = (c) => `${c.name} ${c.input?.file ?? ''}`;
  const sorted = (calls) => [...calls].sort((a, b) => key(a).localeCompare(key(b)));
  console.log('| Lần chạy | Đúng tool | Input hợp lệ | Đúng cả tool và tham số |\n| --- | --- | --- | --- |');
  const misses = [];
  for (const f of readdirSync(here('./runs')).sort()) {
    const answers = new Map(JSON.parse(readFileSync(here(`./runs/${f}`), 'utf8')).map((a) => [a.id, a.calls]));
    let tool = 0, both = 0, valid = 0, total = 0;
    for (const c of cases) {
      const got = sorted(answers.get(c.id) ?? [{ name: 'không trả lời' }]);
      const want = sorted(c.calls);
      for (const g of got) {
        total++;
        const r = schemas.get(g.name) && await schemas.get(g.name)['~standard'].validate(g.input);
        if (r && !r.issues) valid++;
      }
      const toolOk = got.map((g) => g.name).join() === want.map((w) => w.name).join();
      const argsOk = toolOk && want.every((w, i) => Object.entries(w.input).every(([k, v]) => sameArg(k, v, got[i].input?.[k])));
      tool += toolOk;
      both += argsOk;
      if (!argsOk) misses.push(`${f} câu ${c.id}: cần ${JSON.stringify(want)}, nhận ${JSON.stringify(got)}`);
    }
    console.log(`| ${f.replace('.json', '')} | ${tool}/${cases.length} | ${valid}/${total} | ${both}/${cases.length} |`);
  }
  console.log(`\n${misses.join('\n')}`);
}
