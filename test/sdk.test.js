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
    expect(body.contents[0].parts[0].videoMetadata).toEqual({ contentLayers: ['AUDIO'] });
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
    expect(body.generationConfig?.temperature).toBeUndefined();
  });

  it('429 thật từ SDK: đọc được mã, lý do và thời gian chờ', async () => {
    const body = { error: { code: 429, message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_input_token_count, limit: 125000', status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' }] } };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 429, headers: { 'content-type': 'application/json' } })));
    const ai = await createClient('k');
    const waits = [];
    const err = await transcribe({ ai, videoId: 'dQw4w9WgXcQ', duration: 300, maxAttempts: 2, fallbackModel: null, sleep: async (ms) => waits.push(ms) }).catch((e) => e);
    expect(err.kind).toBe('quota');
    expect(err.message).toContain('limit: 125000');
    expect(waits).toEqual([38000]);
  });

  it('503 dạng JSON có xuống dòng (như trên iPhone) vẫn đọc được câu báo lỗi', async () => {
    const raw = '{\n  "error": {\n    "code": 503,\n    "message": "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",\n    "status": "UNAVAILABLE"\n  }\n}\n';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(raw, { status: 503, headers: { 'content-type': 'application/json' } })));
    const ai = await createClient('k');
    const reasons = [];
    await transcribe({ ai, videoId: 'dQw4w9WgXcQ', duration: 300, maxAttempts: 2, fallbackModel: null, sleep: async () => {}, onProgress: (p) => p.reason && reasons.push(p.reason) }).catch(() => {});
    expect(reasons[0]).toBe('503: This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.');
  });

  it('lỗi HTTP từ API được nhận diện đúng mã', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }), { status: 400, headers: { 'content-type': 'application/json' } }),
    ));
    const ai = await createClient('bad');
    await expect(transcribe({ ai, videoId: 'dQw4w9WgXcQ', duration: 300, fallbackModel: null })).rejects.toMatchObject({ kind: 'key' });
  });
});
