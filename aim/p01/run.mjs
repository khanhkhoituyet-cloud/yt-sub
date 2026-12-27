// node aim/p01/run.mjs check            kiểm các output đã lưu
// node aim/p01/run.mjs render <thư mục>  ghi prompt hoàn chỉnh của từng ca ra file
// GEMINI_API_KEY=... node aim/p01/run.mjs gemini [model]   chạy lại bằng Gemini
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPrompt, renderUser, schema } from './prompt.mjs';
import { validateOutput } from './validate.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const [mode = 'check', arg] = process.argv.slice(2);
const prompt = loadPrompt();
const cases = readdirSync(join(here, 'cases'))
  .sort()
  .map((f) => ({ name: f.replace('.json', ''), ...JSON.parse(readFileSync(join(here, 'cases', f), 'utf8')) }));

function report(dir) {
  let pass = 0;
  for (const c of cases) {
    const { ok, errors } = validateOutput(readFileSync(join(dir, `${c.name}.json`), 'utf8'), c.lines);
    if (ok) pass++;
    console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${c.name}${errors.map((e) => `\n      ${e}`).join('')}`);
  }
  console.log(`${pass}/${cases.length} output hợp lệ · ${prompt.id} v${prompt.version} (${prompt.hash})`);
  if (pass < cases.length) process.exitCode = 1;
}

if (mode === 'check') {
  report(join(here, 'outputs'));
} else if (mode === 'render') {
  if (!arg) throw new Error('Cần thư mục để ghi');
  mkdirSync(arg, { recursive: true });
  for (const c of cases) writeFileSync(join(arg, `${c.name}.txt`), `${prompt.system}\n\n${renderUser(prompt, c)}\n`);
} else if (mode === 'gemini') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('Cần biến môi trường GEMINI_API_KEY');
  const { DEFAULT_MODEL, createClient } = await import('../../src/lib/gemini.js');
  const ai = await createClient(apiKey);
  const dir = join(here, 'outputs-gemini');
  mkdirSync(dir, { recursive: true });
  for (const c of cases) {
    const res = await ai.models.generateContent({
      model: arg || DEFAULT_MODEL,
      contents: renderUser(prompt, c),
      config: { systemInstruction: prompt.system, responseMimeType: 'application/json', responseJsonSchema: schema },
    });
    writeFileSync(join(dir, `${c.name}.json`), `${res.text ?? ''}\n`);
  }
  report(dir);
} else {
  throw new Error(`Không có chế độ "${mode}"`);
}
