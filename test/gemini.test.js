import { describe, it, expect, vi } from 'vitest';
import { transcribe, buildRequest, describeError } from '../src/lib/gemini.js';

// Client giả: mỗi lần gọi lấy kịch bản tiếp theo trong danh sách.
function fakeAi(script) {
  const calls = [];
  return {
    calls,
    models: {
      async generateContentStream(req) {
        calls.push(req);
        const step = script.shift();
        if (!step) throw new Error('hết kịch bản');
        if (step.error) throw step.error;
        return (async function* () {
          for (const c of step.chunks) {
            if (c.error) throw c.error;
            yield c;
          }
        })();
      },
    },
  };
}
const t = (text, finishReason) => ({ text, candidates: finishReason ? [{ finishReason }] : [] });
const apiErr = (status, message = `HTTP ${status}`) => Object.assign(new Error(message), { status });
const noSleep = vi.fn(async () => {});

async function run(script, opts = {}) {
  const ai = fakeAi(script);
  const got = [];
  const res = await transcribe({ ai, videoId: 'dQw4w9WgXcQ', sleep: noSleep, fallbackModel: null, onSegments: (s) => got.push(...s), ...opts });
  return { ai, got, res };
}

describe('buildRequest', () => {
  it('gửi link YouTube + prompt, mặc định chỉ lấy âm thanh, suy nghĩ ít', () => {
    const r = buildRequest({ model: 'm', videoId: 'dQw4w9WgXcQ', win: { start: 0, end: 600 } });
    expect(r.config.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
    expect(r.contents[0].parts[0].fileData.fileUri).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(r.contents[0].parts[0].videoMetadata.contentLayers).toEqual(['AUDIO']);
    expect(r.contents[0].parts[1].text).toContain('START|END|ORIGINAL|ENGLISH|VIETNAMESE');
    expect(r.config.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
  });
  it('bản tối giản bỏ cấu hình phụ', () => {
    const r1 = buildRequest({ model: 'm', videoId: 'dQw4w9WgXcQ', win: { start: 0, end: 600 }, level: 1 });
    expect(r1.config.thinkingConfig).toBeUndefined();
    expect(r1.contents[0].parts[0].videoMetadata).toBeDefined();
    const r2 = buildRequest({ model: 'm', videoId: 'dQw4w9WgXcQ', win: { start: 0, end: 600 }, level: 2 });
    expect(r2.contents[0].parts[0].videoMetadata).toBeUndefined();
    expect(r2.config.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
    const r = buildRequest({ model: 'm', videoId: 'dQw4w9WgXcQ', win: { start: 0, end: null }, level: 3 });
    expect(r.config.mediaResolution).toBeUndefined();
    expect(r.contents[0].parts[1].text).toContain('whole video');
  });
  it('nêu khoảng thời gian khi chia đoạn', () => {
    const r = buildRequest({ model: 'm', videoId: 'dQw4w9WgXcQ', win: { start: 1200, end: 2400 } });
    expect(r.contents[0].parts[1].text).toContain('from 20:00 to 40:00');
  });
});

describe('transcribe', () => {
  it('stream một lần cho video ngắn', async () => {
    const { got, ai } = await run([{ chunks: [t('0:01|0:03|안녕|Hi|Chào\n0:04|0:0'), t('6|네|Yes|Vâng\n', 'STOP')] }], { duration: 600 });
    expect(got.map((s) => s.vi)).toEqual(['Chào', 'Vâng']);
    expect(ai.calls).toHaveLength(1);
  });

  it('video dài: gọi từng khoảng và lọc câu chép lố', async () => {
    const { got, ai } = await run(
      [
        { chunks: [t('0:10|0:12|a|a|a\n9:50|9:55|b|b|b\n11:00|11:02|lố|x|x\n')] },
        { chunks: [t('0:10|0:12|lố|x|x\n10:30|10:33|c|c|c\n19:00|19:03|d|d|d\n')] },
      ],
      { duration: 1200 },
    );
    expect(ai.calls).toHaveLength(2);
    expect(got.map((s) => s.orig)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('429 thì chờ rồi chép tiếp từ câu cuối, không trùng', async () => {
    noSleep.mockClear();
    const { got, ai } = await run(
      [
        { chunks: [t('0:01|0:02|a|a|a\n0:05|0:06|b|b|b\n'), { error: apiErr(429, 'quota. Please retry in 7.5s') }] },
        { chunks: [t('0:05|0:06|b|b|b\n0:09|0:10|c|c|c\n')] },
      ],
      { duration: 600 },
    );
    expect(got.map((s) => s.orig)).toEqual(['a', 'b', 'c']);
    expect(noSleep).toHaveBeenCalledWith(8500, expect.anything());
    expect(ai.calls[1].contents[0].parts[1].text).toContain('from 0:05');
  });

  it('400 thì lùi dần về cấu hình đơn giản hơn', async () => {
    const { got, ai } = await run(
      [{ error: apiErr(400) }, { error: apiErr(400) }, { error: apiErr(400) }, { chunks: [t('0:01|0:02|a|a|a')] }],
      { duration: 300 },
    );
    expect(got).toHaveLength(1);
    expect(ai.calls[0].config.thinkingConfig).toBeDefined();
    expect(ai.calls[1].config.thinkingConfig).toBeUndefined();
    expect(ai.calls[2].contents[0].parts[0].videoMetadata).toBeUndefined();
    expect(ai.calls[3].config.mediaResolution).toBeUndefined();
  });

  it('400 ở cả 4 mức thì báo lỗi', async () => {
    const errs = Array.from({ length: 4 }, () => ({ error: apiErr(400) }));
    await expect(run(errs, { duration: 300 })).rejects.toMatchObject({ kind: 'request' });
  });

  it('hết lượt trong ngày thì dừng ngay, không thử lại', async () => {
    const msg = JSON.stringify({ error: { code: 429, message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier', status: 'RESOURCE_EXHAUSTED' } });
    await expect(run([{ error: apiErr(429, msg) }], { duration: 300 })).rejects.toMatchObject({ kind: 'quota-day' });
  });

  it('lỗi mạng (Safari: Load failed) được thử lại và báo đúng loại', async () => {
    const errs = Array.from({ length: 5 }, () => ({ error: new TypeError('Load failed') }));
    await expect(run(errs, { duration: 300, maxAttempts: 5 })).rejects.toMatchObject({ kind: 'network' });
  });

  it('đọc retryDelay trong JSON lỗi và báo lý do khi chờ', async () => {
    noSleep.mockClear();
    const msg = JSON.stringify({ error: { code: 429, message: 'Quota exceeded for metric: input_token_count, limit: 125000', details: [{ retryDelay: '37s' }] } });
    const reasons = [];
    await run([{ error: apiErr(429, msg) }, { chunks: [t('0:01|0:02|a|a|a')] }], { duration: 300, onProgress: (p) => p.waitingMs && reasons.push(p.reason) });
    expect(noSleep).toHaveBeenCalledWith(38000, expect.anything());
    expect(reasons[0]).toBe('429: Quota exceeded for metric: input_token_count, limit: 125000');
  });

  it('key sai thì dừng ngay, không thử lại', async () => {
    await expect(run([{ error: apiErr(400, 'API key not valid. Please pass a valid API key.') }, { error: apiErr(400, 'API key not valid') }], { duration: 300 })).rejects.toMatchObject({ kind: 'key' });
  });

  it('bị cắt vì hết token thì chép tiếp', async () => {
    const { got, ai } = await run(
      [
        { chunks: [t('0:01|0:02|a|a|a\n1:00|1:02|b|b|b\n', 'MAX_TOKENS')] },
        { chunks: [t('2:00|2:02|c|c|c\n', 'STOP')] },
      ],
      { duration: 600 },
    );
    expect(ai.calls).toHaveLength(2);
    expect(got.map((s) => s.orig)).toEqual(['a', 'b', 'c']);
  });

  it('gọi song song 2 khoảng, doneUntil chỉ tính phần liền mạch', async () => {
    const prog = [];
    let release;
    const gate = new Promise((r) => { release = r; });
    const ai = {
      calls: [],
      models: {
        async generateContentStream(req) {
          ai.calls.push(req);
          const n = ai.calls.length;
          return (async function* () {
            if (n === 1) { await gate; yield t('0:30|0:32|a|a|a\n'); }       // khoảng 1 chậm
            if (n === 2) { yield t('10:30|10:32|b|b|b\n'); release(); }        // khoảng 2 xong trước
            if (n === 3) yield t('20:30|20:32|c|c|c\n');
          })();
        },
      },
    };
    const got = [];
    const res = await transcribe({ ai, videoId: 'dQw4w9WgXcQ', duration: 1800, fallbackModel: null,
      onSegments: (s) => got.push(...s), onProgress: (p) => prog.push(p) });
    expect(ai.calls).toHaveLength(3);
    // Khoảng 2 bắt đầu trước khi khoảng 1 xong -> đang chạy song song.
    expect(got[0].orig).toBe('b');
    // Khi mới có khoảng 2 xong, phần liền mạch vẫn là 0 (khoảng 1 chưa có câu nào).
    const afterB = prog.find((p) => p.windowsDone === 1);
    expect(afterB.doneUntil).toBe(0);
    expect(res.doneUntil).toBe(1800);
  });

  it('tiếp tục theo plan đã lưu: bỏ qua đoạn xong, làm tiếp đoạn dở ngay sau câu cuối', async () => {
    const plan = [
      { start: 0, end: 600, done: false, lastStart: 300 },
      { start: 600, end: 1200, done: true, lastStart: 1190 },
      { start: 1200, end: 1800, done: false, lastStart: null },
    ];
    const plans = [];
    const { ai, got, res } = await run(
      [{ chunks: [t('5:00|5:02|cũ|x|x\n5:10|5:12|a|a|a\n')] }, { chunks: [t('20:30|20:32|b|b|b\n')] }],
      { duration: 1800, plan, concurrency: 1, onProgress: (p) => plans.push(p.plan) },
    );
    expect(ai.calls).toHaveLength(2);
    expect(ai.calls[0].contents[0].parts[1].text).toContain('from 5:00 to 10:00');
    expect(ai.calls[1].contents[0].parts[1].text).toContain('from 20:00 to 30:00');
    expect(got.map((s) => s.orig)).toEqual(['a', 'b']); // câu 5:00 đã có nên không lấy lại
    expect(res.plan.every((w) => w.done)).toBe(true);
    expect(res.doneUntil).toBe(1800);
    // Trạng thái gửi ra ngoài lưu được bằng JSON (không có Infinity)
    expect(JSON.parse(JSON.stringify(plans[0]))).toEqual(plans[0]);
  });

  it('lỗi giữa chừng: plan cuối cùng vẫn ghi lại phần đã làm', async () => {
    const plans = [];
    const err = await run(
      [
        { chunks: [t('0:10|0:12|a|a|a\n'), { error: apiErr(400, 'API key not valid') }] },
      ],
      { duration: 1200, concurrency: 1, onProgress: (p) => plans.push(p.plan) },
    ).catch((e) => e);
    expect(err.kind).toBe('key');
    expect(plans.at(-1)[0]).toMatchObject({ start: 0, end: 600, done: false, lastStart: 10 });
  });

  it('cả hai model hết lượt trong ngày: báo rõ cả hai', async () => {
    const day = JSON.stringify({ error: { code: 429, message: 'quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier' } });
    const err = await run([{ error: apiErr(429, day) }, { error: apiErr(429, day) }], { duration: 300, model: 'main', fallbackModel: 'backup' }).catch((e) => e);
    expect(err.kind).toBe('quota-day');
    expect(err.message).toContain('Cả model chính và model dự phòng');
  });

  it('tiếp tục từ giữa video (startFrom)', async () => {
    const { ai } = await run([{ chunks: [t('25:00|25:02|x|x|x')] }], { duration: 1800, startFrom: 1500 });
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0].contents[0].parts[1].text).toContain('from 25:00 to 30:00');
  });

  it('thử lại tối đa rồi báo lỗi quota', async () => {
    const errs = Array.from({ length: 5 }, () => ({ error: apiErr(429) }));
    await expect(run(errs, { duration: 300, maxAttempts: 5 })).rejects.toMatchObject({ kind: 'quota' });
  });
});

describe('model dự phòng', () => {
  const opts = { duration: 600, model: 'main', fallbackModel: 'backup' };
  it('503 thì chờ rồi luân phiên giữa hai model, chép tiếp từ câu cuối', async () => {
    const models = [];
    const { got, ai } = await run(
      [
        { chunks: [t('0:01|0:02|a|a|a\n'), { error: apiErr(503) }] },
        { error: apiErr(503) },
        { chunks: [t('0:01|0:02|a|a|a\n0:05|0:06|b|b|b\n')] },
      ],
      { ...opts, onProgress: (p) => models.push(p.model) },
    );
    expect(ai.calls.map((c) => c.model)).toEqual(['main', 'backup', 'main']);
    expect(got.map((s) => s.orig)).toEqual(['a', 'b']);
  });

  it('cả hai model cùng quá tải: vẫn kiên nhẫn thử lại, có câu mới thì không tính là thất bại', async () => {
    const { got } = await run(
      [
        { chunks: [t('0:01|0:02|a|a|a\n'), { error: apiErr(503) }] },
        { chunks: [t('0:03|0:04|b|b|b\n'), { error: apiErr(503) }] },
        { chunks: [t('0:05|0:06|c|c|c\n'), { error: apiErr(503) }] },
        { chunks: [t('0:07|0:08|d|d|d\n')] },
      ],
      { ...opts, maxAttempts: 2 },
    );
    expect(got.map((s) => s.orig)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('một model hết lượt trong ngày thì chỉ dùng model còn lại', async () => {
    const day = JSON.stringify({ error: { code: 429, message: 'quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier' } });
    const { ai } = await run(
      [{ error: apiErr(429, day) }, { error: apiErr(503) }, { chunks: [t('0:01|0:02|a|a|a')] }],
      opts,
    );
    expect(ai.calls.map((c) => c.model)).toEqual(['main', 'backup', 'backup']);
  });
  it('hết lượt trong ngày ở model chính thì chuyển ngay', async () => {
    const msg = JSON.stringify({ error: { code: 429, message: 'limit, quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier' } });
    const { ai } = await run([{ error: apiErr(429, msg) }, { chunks: [t('0:01|0:02|a|a|a')] }], opts);
    expect(ai.calls.map((c) => c.model)).toEqual(['main', 'backup']);
  });
  it('model chính không tồn tại (404) thì chuyển ngay', async () => {
    const { ai } = await run([{ error: apiErr(404) }, { chunks: [t('0:01|0:02|a|a|a')] }], opts);
    expect(ai.calls.map((c) => c.model)).toEqual(['main', 'backup']);
  });
  it('model dự phòng trùng model chính thì không chuyển', async () => {
    await expect(run([{ error: apiErr(404) }], { ...opts, fallbackModel: 'main' })).rejects.toMatchObject({ kind: 'model' });
  });
});

describe('chuyển model không chờ', () => {
  const opts = { duration: 600, model: 'main', fallbackModel: 'backup' };
  it('model đã biết hết lượt từ lần trước: dùng thẳng model dự phòng', async () => {
    const { ai } = await run([{ chunks: [t('0:01|0:02|a|a|a')] }], { ...opts, deadModels: ['main'] });
    expect(ai.calls.map((c) => c.model)).toEqual(['backup']);
  });
  it('đều bị đánh dấu hết lượt thì vẫn thử lại (có thể đã reset)', async () => {
    const { ai } = await run([{ chunks: [t('0:01|0:02|a|a|a')] }], { ...opts, deadModels: ['main', 'backup'] });
    expect(ai.calls.map((c) => c.model)).toEqual(['main']);
  });
  it('503 ở model chính: thử ngay model dự phòng, không chờ', async () => {
    noSleep.mockClear();
    const { ai } = await run([{ error: apiErr(503) }, { chunks: [t('0:01|0:02|a|a|a')] }], opts);
    expect(ai.calls.map((c) => c.model)).toEqual(['main', 'backup']);
    expect(noSleep).not.toHaveBeenCalled();
  });
});

describe('describeError', () => {
  it('phân loại lỗi', () => {
    expect(describeError(apiErr(403)).kind).toBe('key');
    expect(describeError(apiErr(404)).kind).toBe('model');
    expect(describeError(apiErr(503)).kind).toBe('server');
    expect(describeError(new TypeError('Failed to fetch')).kind).toBe('network');
    expect(describeError({ name: 'AbortError' }).kind).toBe('abort');
  });
  it('403 vì video không công khai: báo về video, không bảo key sai', () => {
    const e = describeError(apiErr(403, 'The caller does not have permission'));
    expect(e.kind).toBe('video');
    expect(e.message).toMatch(/riêng tư hoặc không công khai/);
    expect(e.message).not.toMatch(/API key không hợp lệ/);
  });
  it('key sai thật thì vẫn báo key', () => {
    expect(describeError(apiErr(400, 'API key not valid. Please pass a valid API key.')).kind).toBe('key');
    expect(describeError(apiErr(403, 'Your API key was reported as leaked.')).kind).toBe('key');
    expect(describeError(apiErr(401, 'Unauthorized')).kind).toBe('key');
  });
  it('video không công khai: dừng ngay, không thử lại', async () => {
    const ai = fakeAi([{ error: apiErr(403, 'The caller does not have permission') }]);
    await expect(transcribe({ ai, videoId: 'dQw4w9WgXcQ', sleep: noSleep })).rejects.toMatchObject({ kind: 'video' });
    expect(ai.calls).toHaveLength(1);
  });
});
