// node aim/skill/trigger/run.mjs                 chấm các lần chạy đã lưu
// node aim/skill/trigger/run.mjs render <file>   ghi prompt chọn skill, dùng mô tả hiện tại trong SKILL.md
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const url = (p) => new URL(p, import.meta.url);
const queries = JSON.parse(readFileSync(url('./queries.json'), 'utf8'));
const SKILL = 'subtitle-review';

if (process.argv[2] === 'render') {
  const own = /^description: (.*)$/m.exec(readFileSync(url(`../../../.claude/skills/${SKILL}/SKILL.md`), 'utf8'))[1];
  const skills = {
    [SKILL]: own,
    'code-review': 'Reviews a diff or pull request for bugs. Use when asked to review code changes.',
    'translate-text': 'Translates documents and files between languages. Use when asked to translate.',
    'media-convert': 'Converts, cuts or combines audio, video and caption files with ffmpeg. Use for format conversion or burning in captions.',
    'transcribe-audio': 'Turns speech in audio or video into text or subtitles. Use when there is a recording and no transcript yet.',
    'write-tests': 'Writes unit tests for existing code.',
  };
  writeFileSync(
    process.argv[3],
    `You are an assistant that can load one skill before answering. You see only each skill's name and description.

<skills>
${Object.entries(skills).map(([n, d]) => `<skill name="${n}">${d}</skill>`).join('\n')}
</skills>

<requests>
${queries.map((q) => `<request id="${q.id}">${q.query}</request>`).join('\n')}
</requests>

For each request, on its own, choose the skill you would load, or "none" when no skill fits.
Return only a JSON object that maps each request id to a skill name or "none", for example {"1":"none"}.
`,
  );
} else {
  console.log('| Lần chạy | Precision | Recall | Chọn sai |\n| --- | --- | --- | --- |');
  for (const f of readdirSync(url('./runs/')).sort()) {
    const got = JSON.parse(readFileSync(url(`./runs/${f}`), 'utf8'));
    const fired = queries.filter((q) => got[q.id] === SKILL);
    const right = fired.filter((q) => q.should).length;
    const wrong = queries.filter((q) => (got[q.id] === SKILL) !== q.should).map((q) => `${q.id} (${got[q.id] ?? 'thiếu'})`);
    console.log(`| ${f.replace('.json', '')} | ${right}/${fired.length} | ${right}/${queries.filter((q) => q.should).length} | ${wrong.join(', ') || 'không'} |`);
  }
}
