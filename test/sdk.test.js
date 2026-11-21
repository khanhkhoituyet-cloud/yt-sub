// Chạy qua SDK thật (@google/genai) nhưng giả lập mạng, để chắc request đúng định dạng REST
// và đọc được dữ liệu stream SSE.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { transcribe, createClient } from '../src/lib/gemini.js';

function sse(objs) {
  const body = objs.map((o) => `data: ${JSON.stringify(o)}\r\n\r\n`).join('');
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
const part = (text, finishReason) => ({
  candidates: [{ content: { role: 'model', parts: [{ text }] }, ...(finishReason ? { finishReason } : {}) }],
});

afterEach(() => vi.unstubAllGlobals());

describe('SDK thật + mạng giả', () => {
  it('gửi đúng body và đọc được stream', async () => {
    const seen = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      seen.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers });
      return sse([part('0:01|0:03|안녕하세요|Hello|Xin chào\n0:04|0:0'), part('6|감사합니다|Thank you|Cảm ơn\n', 'STOP')]);
    }));

    const ai = await createClient('test-key');
    const got = [];
    await transcribe({ ai, model: 'gemini-4-hydrogen', videoId: 'dQw4w9WgXcQ', duration: 300, onSegments: (s) => got.push(...s) });

    expect(got.map((s) => s.vi)).toEqual(['Xin chào', 'Cảm ơn']);
    const { url, body } = seen[0];
    expect(url).toContain('/v1beta/models/gemini-4-hydrogen:streamGenerateContent');
    expect(url).toContain('alt=sse');
    expect(body.contents[0].parts[0].fileData.fileUri).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(body.generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
    expect(body.generationConfig.temperature).toBe(0.2);
  });

  it('lỗi HTTP từ API được nhận diện đúng mã', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }), { status: 400, headers: { 'content-type': 'application/json' } }),
    ));
    const ai = await createClient('bad');
    await expect(transcribe({ ai, videoId: 'dQw4w9WgXcQ', duration: 300 })).rejects.toMatchObject({ kind: 'key' });
  });
});
