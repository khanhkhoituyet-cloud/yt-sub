// node aim/workflow/stop.mjs   ghi log quy trình dừng ở bước giữa khi output của bước đó sai
import { writeFileSync } from 'node:fs';
import { scripted } from '../agent/models.mjs';
import { Trace } from '../agent/trace.mjs';
import { Budget } from '../orchestrator/ask.mjs';
import { SOURCES, buildIndex, load } from '../rag/index.mjs';
import { reply } from './flow.mjs';

// Model viết sẵn: nhãn đúng, nhưng bản nháp trích một câu không có trong tài liệu, sửa lại vẫn bịa.
const fake = { quotes: [{ id: 'docs/huong-dan.md#3', text: 'Gọi tổng đài 1900 để được tăng lượt.' }], found: true, answer: 'Bạn gọi tổng đài để được tăng lượt nha.' };
const text = 'App báo hết lượt miễn phí trong ngày, giờ làm sao?';
const models = { main: scripted([{ category: 'gemini_limit', evidence: 'hết lượt miễn phí', sure: true, wants_person: false }, fake]), facts: scripted([]), fit: scripted([]), tone: scripted([]) };
const trace = new Trace('dung-giua-chung');
const budget = new Budget();
const r = await reply({ id: 'dung-giua-chung', text }, { models, search: buildIndex(load(SOURCES.app)) }, { budget, trace });
writeFileSync(new URL('./logs/dung-giua-chung.json', import.meta.url), `${JSON.stringify({ ghi_chu: 'model viết sẵn để thử', text, ...r, trace: trace.events }, null, 1)}\n`);
console.log(r.status, '|', r.step, '|', r.why, '| số lần gọi ba nhánh soát:', models.facts.requests.length);
