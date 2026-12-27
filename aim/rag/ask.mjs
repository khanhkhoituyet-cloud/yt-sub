// node aim/rag/ask.mjs "video dài thì sao?"      cần Claude Code đã đăng nhập trên máy
// node aim/rag/ask.mjs --search "video dài"       chỉ tìm, không gọi model
import { claudeCli } from '../agent/models.mjs';
import { Trace } from '../agent/trace.mjs';
import { Budget } from '../orchestrator/ask.mjs';
import { answer } from './answer.mjs';
import { buildIndex, load } from './index.mjs';

const args = process.argv.slice(2);
const only = args[0] === '--search';
const question = args.slice(only ? 1 : 0).join(' ').trim();
if (!question) {
  console.log('Cách dùng: node aim/rag/ask.mjs [--search] "câu hỏi"');
  process.exit(1);
}
const search = buildIndex(load());
if (only) for (const h of search(question)) console.log(`${h.score}  ${h.id}  ${h.title}  (${h.date})`);
else {
  const r = await answer(question, { model: claudeCli(), search }, { budget: new Budget({ calls: 8 }), trace: new Trace(`rag-${Date.now()}`) });
  console.log(r.answer);
  r.sources.forEach((s, i) => console.log(`[${i + 1}] ${s.source}:${s.line} (${s.title}, ${s.date})\n    "${s.quote}"`));
}
