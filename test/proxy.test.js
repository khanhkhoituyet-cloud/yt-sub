// Kiểm tra trạm trung chuyển api/gemini.js: chuyển tiếp stream, chèn ping đúng chỗ,
// gói lỗi của Gemini thành sự kiện SSE mà SDK hiểu, và chạy thông với SDK thật.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createProxy } from '../api/gemini.js';
import { createClient, transcribe, pickBaseUrl } from '../src/lib/gemini.js';

const PATH = '/api/g/v1beta/models/gemini-4-hydrogen:streamGenerateContent';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (path = PATH, key = 'k') =>
  new Request(`https://app.test${path}?alt=sse`, { method: 'POST', headers: key ? { 'x-goog-api-key': key } : {}, body: '{"contents":[]}' });

// Upstream giả: gửi các mẩu byte cách nhau một khoảng thời gian.
function slowUpstream(pieces, gapMs) {
  return new Response(
    new ReadableStream({
      async start(c) {
        for (const p of pieces) {
          await sleep(gapMs);
          c.enqueue(new TextEncoder().encode(p));
        }
        c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
}
const ev = (text) => `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] })}\r\n\r\n`;

afterEach(() => vi.unstubAllGlobals());

describe('proxy', () => {
  it('chặn đường dẫn lạ và request thiếu key', async () => {
    const h = createProxy({ fetchImpl: vi.fn() });
    expect((await h(post('/api/g/v1beta/models/x:generateContent'))).status).toBe(404);
    expect((await h(post('/api/g/v1beta/files'))).status).toBe(404);
    expect((await h(post(PATH, null))).status).toBe(401);
    const health = await h(new Request('https://app.test/api/g/health'));
    expect(await health.json()).toEqual({ ok: true });
  });

  it('gửi đúng URL + key, chèn ping khi im lặng, không chèn vào giữa sự kiện', async () => {
    const fetchImpl = vi.fn(async () => {
      const e1 = ev('0:01|0:02|a|a|a\n');
      // Sự kiện thứ hai bị cắt đôi, giữa hai nửa có khoảng chờ dài hơn nhịp ping.
      return slowUpstream([e1, ev('0:03|0:04|b|b|b\n').slice(0, 20), ev('0:03|0:04|b|b|b\n').slice(20)], 60);
    });
    const h = createProxy({ fetchImpl, heartbeatMs: 15 });
    const res = await h(post());
    const out = await res.text();

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:streamGenerateContent?alt=sse');
    expect(init.headers['x-goog-api-key']).toBe('k');
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    expect(out.startsWith(': connected')).toBe(true);
    expect(out).toContain(': ping');
    // Mỗi sự kiện data: phải còn nguyên vẹn (parse được JSON).
    const events = out.split('\n\n').filter((e) => e.startsWith('data:'));
    expect(events).toHaveLength(2);
    events.forEach((e) => expect(() => JSON.parse(e.slice(5))).not.toThrow());
  });

  it('lỗi từ Gemini (503) được gói thành sự kiện lỗi', async () => {
    const body = JSON.stringify({ error: { code: 503, message: 'high demand', status: 'UNAVAILABLE' } }, null, 2);
    const h = createProxy({ fetchImpl: async () => new Response(body, { status: 503 }) });
    const out = await (await h(post())).text();
    const data = out.split('\n\n').find((e) => e.startsWith('data:'));
    expect(JSON.parse(data.slice(5)).error).toMatchObject({ code: 503, message: 'high demand' });
  });

  it('quá hạn thì báo lỗi 504 để app chạy tiếp', async () => {
    const h = createProxy({
      timeoutMs: 30,
      fetchImpl: (url, init) =>
        new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))),
    });
    const out = await (await h(post())).text();
    expect(out).toContain('"code":504');
  });

  it('chạy thông với SDK thật + transcribe: lấy được câu, lỗi 503 qua trạm vẫn được nhận ra', async () => {
    let call = 0;
    const handler = createProxy({
      heartbeatMs: 10,
      fetchImpl: async () => {
        call++;
        if (call === 1) return new Response(JSON.stringify({ error: { code: 503, message: 'high demand', status: 'UNAVAILABLE' } }), { status: 503 });
        return slowUpstream([ev('0:01|0:03|안녕|Hello|Xin chào\n'), ev('0:04|0:06|네|Yes|Vâng\n')], 30);
      },
    });
    // Mọi request của SDK đi vào handler như thể đang chạy trên Vercel.
    vi.stubGlobal('fetch', async (input, init) => handler(new Request(input, init)));

    const ai = await createClient('k', { baseUrl: 'https://app.test/api/g' });
    const got = [];
    const reasons = [];
    await transcribe({
      ai, videoId: 'dQw4w9WgXcQ', duration: 300, fallbackModel: null, sleep: async () => {},
      onSegments: (s) => got.push(...s), onProgress: (p) => p.reason && reasons.push(p.reason),
    });
    expect(reasons[0]).toBe('503: high demand');
    expect(got.map((s) => s.vi)).toEqual(['Xin chào', 'Vâng']);
  });

  it('ghi một dòng log mỗi lượt, không lộ key hay nội dung', async () => {
    const lines = [];
    const run = async (fetchImpl) => {
      const res = await createProxy({ fetchImpl, log: (l) => lines.push(l) })(new Request(`https://app.test${PATH}`, { method: 'POST', headers: { 'x-goog-api-key': 'KEY-BI-MAT' }, body: 'link-video' }));
      await res.text();
      return res;
    };
    const ok = await run(async () => slowUpstream([ev('0:01|0:02|a|a|a\n')], 1));
    await run(async () => new Response('{}', { status: 429 }));
    await run(async () => { throw new Error('mất mạng'); });
    const logs = lines.map((l) => JSON.parse(l));
    expect(logs.map((l) => l.status)).toEqual([200, 429, 502]);
    expect(logs[0]).toMatchObject({ event: 'relay', model: 'gemini-4-hydrogen', trace: ok.headers.get('x-trace-id') });
    expect(lines.join()).not.toMatch(/KEY-BI-MAT|link-video/);
  });

  it('tắt khẩn cấp: không gọi Google, app chuyển sang gọi thẳng', async () => {
    const fetchImpl = vi.fn();
    const h = createProxy({ fetchImpl, isOff: () => true });
    expect((await h(post())).status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await pickBaseUrl('https://app.test', (u) => h(new Request(u)))).toBeUndefined();
  });

  it('pickBaseUrl: có trạm thì dùng, không có thì gọi thẳng', async () => {
    const h = createProxy();
    expect(await pickBaseUrl('https://app.test', (u) => h(new Request(u)))).toBe('https://app.test/api/g');
    expect(await pickBaseUrl('https://x.test', async () => new Response('Not found', { status: 404 }))).toBeUndefined();
    expect(await pickBaseUrl('https://x.test', async () => { throw new TypeError('Load failed'); })).toBeUndefined();
  });
});

describe('hết lượt trong ngày (lỗi thật của Google, chữ PerDay chỉ nằm trong details)', () => {
  const dayBody = (model) => JSON.stringify({ error: { code: 429,
    message: `You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: ${model}\nPlease retry in 41.5s.`,
    status: 'RESOURCE_EXHAUSTED',
    details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '20' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '41s' },
    ] } }, null, 2);

  it('chuyển ngay sang model dự phòng, không chờ, và báo để nhớ model hết lượt', async () => {
    const upstream = async (url) => {
      const model = /models\/([^:]+):/.exec(url)[1];
      if (model === 'gemini-4-hydrogen') return new Response(dayBody(model), { status: 429 });
      return slowUpstream([ev('0:01|0:02|a|a|a\n')], 1);
    };
    const handler = createProxy({ fetchImpl: upstream, heartbeatMs: 5 });
    vi.stubGlobal('fetch', async (input, init) => handler(new Request(input, init)));
    const ai = await createClient('k', { baseUrl: 'https://app.test/api/g' });
    const sleeps = [];
    const dead = [];
    const got = [];
    await transcribe({ ai, videoId: 'dQw4w9WgXcQ', duration: 1500, sleep: async (ms) => sleeps.push(ms),
      onModelDead: (m) => dead.push(m), onSegments: (s) => got.push(...s) });
    expect(sleeps).toEqual([]);
    expect(dead).toEqual(['gemini-4-hydrogen']);
    expect(got.length).toBeGreaterThan(0);
  });
});
