import { createLineParser } from './parse.js';
import { planWindows, keepInWindow } from './segments.js';
import { fmtTs } from './time.js';
import { watchUrl } from './youtube.js';

export const DEFAULT_MODEL = 'gemini-4-hydrogen';
// Dùng khi model chính quá tải (503), hết lượt (429) hoặc không tìm thấy (404).
export const DEFAULT_FALLBACK_MODEL = 'gemini-3.8-flash';

// Tài liệu Gemini dùng v1beta cho tính năng nhận link YouTube; SDK mặc định là v1.
export const API_VERSION = 'v1beta';

// baseUrl: đi qua trạm trung chuyển trên Vercel (xem api/gemini.js); bỏ trống = gọi thẳng Google.
export async function createClient(apiKey, { baseUrl } = {}) {
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({ apiKey, apiVersion: API_VERSION, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });
}

// Dùng trạm trung chuyển nếu nó đang chạy (trên Vercel); không thì gọi thẳng Google.
export async function pickBaseUrl(origin, fetchImpl = (...a) => fetch(...a)) {
  try {
    const res = await fetchImpl(`${origin}/api/g/health`, { cache: 'no-store' });
    const j = res.ok ? await res.json() : null;
    return j?.ok ? `${origin}/api/g` : undefined;
  } catch {
    return undefined;
  }
}

export function buildPrompt(win) {
  const range =
    win.start > 0 || win.end != null
      ? `Only transcribe speech from ${fmtTs(win.start)} to ${win.end == null ? 'the end' : fmtTs(win.end)} of the video. Ignore everything outside that range.`
      : 'Transcribe the whole video.';

  return [
    'You create subtitles for the spoken dialogue in this YouTube video.',
    range,
    '',
    'Output one subtitle line per short sentence or phrase (at most about 7 seconds or 15 words each), in this exact format:',
    'START|END|ORIGINAL|ENGLISH|VIETNAMESE',
    '',
    'Rules:',
    '- START and END are when the phrase starts and stops being spoken, measured from the beginning of the full video, written as M:SS or H:MM:SS.',
    '- ORIGINAL is exactly what is said, in the spoken language. ENGLISH and VIETNAMESE are natural translations of it. If the speech is already English or Vietnamese, repeat it in that column.',
    '- Never use the "|" character inside the text, and never break a line inside a field.',
    '- Do not skip any speech and do not summarize. Keep the lines in time order.',
    '- Only transcribe speech. Skip song lyrics, singing and background music.',
    '- Output only the subtitle lines: no heading, no numbering, no code fences, no notes. If there is no speech in the range, output nothing.',
  ].join('\n');
}

// Các mức cấu hình, Gemini từ chối (400) thì lùi xuống mức sau:
// 0: chỉ âm thanh + suy nghĩ ít (nhanh nhất, ít token nhất)
// 1: chỉ âm thanh, suy nghĩ mặc định
// 2: hình độ phân giải thấp + âm thanh
// 3: tối giản
export const MAX_LEVEL = 3;

export function buildRequest({ model, videoId, win, level = 0 }) {
  const video = { fileData: { fileUri: watchUrl(videoId) } };
  if (level <= 1) video.videoMetadata = { contentLayers: ['AUDIO'] };
  const req = {
    model,
    contents: [{ role: 'user', parts: [video, { text: buildPrompt(win) }] }],
    config: {},
  };
  if (level === 0) req.config.thinkingConfig = { thinkingLevel: 'LOW' };
  if (level <= 2) {
    req.config.mediaResolution = 'MEDIA_RESOLUTION_LOW';
    req.config.maxOutputTokens = 65536;
  }
  return req;
}

export class TranscribeError extends Error {
  constructor(kind, message, cause) {
    super(message);
    this.kind = kind;
    this.cause = cause;
  }
}

function statusOf(err) {
  const n = Number(err?.status ?? err?.code);
  if (Number.isFinite(n) && n > 0) return n;
  const m = /"code":\s*(\d{3})/.exec(String(err?.message || ''));
  return m ? Number(m[1]) : 0;
}

// Lấy câu báo lỗi gốc của Google (SDK gói nó trong chuỗi JSON).
export function apiMessage(err) {
  const raw = String(err?.message || err || '');
  try {
    const j = JSON.parse(raw.slice(raw.indexOf('{')));
    if (j?.error?.message) return String(j.error.message);
  } catch {
    /* không phải JSON hoàn chỉnh */
  }
  const m = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw);
  if (m) {
    try {
      return JSON.parse(`"${m[1]}"`);
    } catch {
      return m[1];
    }
  }
  return raw;
}

function retryDelayMs(err, attempt) {
  const raw = String(err?.message || '');
  const m = /retry in ([\d.]+)\s*s/i.exec(raw) || /"retryDelay":\s*"([\d.]+)s"/.exec(raw);
  if (m) return Math.min(120000, Math.ceil(Number(m[1]) * 1000) + 1000);
  return [10, 20, 30, 45, 60][Math.min(attempt, 4)] * 1000;
}

const isPerDay = (msg) => /per.?day|PerDay|_per_day|daily/i.test(msg);

export function shortReason(err) {
  const status = statusOf(err);
  const msg = apiMessage(err).replace(/\s+/g, ' ').trim();
  return `${status || 'mạng'}: ${msg.slice(0, 160)}`;
}

export function describeError(err) {
  if (err?.name === 'AbortError') return new TranscribeError('abort', 'Đã dừng.', err);
  const status = statusOf(err);
  const msg = apiMessage(err);
  const detail = `\n(Chi tiết từ Gemini — ${shortReason(err)})`;
  // Key đúng nhưng video không công khai thì Gemini cũng trả 403 với đúng câu này.
  if (status === 403 && /caller does not have permission/i.test(msg)) {
    return new TranscribeError('video', `Gemini không mở được video này. Có thể video đang để riêng tư hoặc không công khai, mà Gemini chỉ đọc được video công khai. Nếu video đã công khai thì kiểm tra lại key trong phần Cài đặt.${detail}`, err);
  }
  if (/api key not valid|API_KEY_INVALID|unauthori[sz]ed/i.test(msg) || status === 401 || status === 403) {
    return new TranscribeError('key', `API key không hợp lệ hoặc chưa có quyền. Kiểm tra lại key trong phần Cài đặt.${detail}`, err);
  }
  // Chữ "PerDay" thường chỉ nằm trong phần details (quotaId), không nằm trong câu báo lỗi.
  if (status === 429 && (isPerDay(msg) || isPerDay(String(err?.message || '')))) {
    return new TranscribeError('quota-day', `Đã hết lượt miễn phí trong ngày của model này. Lượt mới có lại lúc khoảng 15h chiều (giờ VN).${detail}`, err);
  }
  if (status === 429) {
    return new TranscribeError('quota', `Gemini đang giới hạn lượt gọi. Đợi vài phút rồi bấm Tiếp tục.${detail}`, err);
  }
  if (status === 404) {
    return new TranscribeError('model', `Không tìm thấy model hoặc video. Kiểm tra tên model trong Cài đặt; video phải là video công khai.${detail}`, err);
  }
  if (status === 400) {
    return new TranscribeError('request', `Gemini từ chối yêu cầu (video riêng tư, quá dài, hoặc không hỗ trợ).${detail}`, err);
  }
  if (!status) {
    return new TranscribeError('network', `Không kết nối được tới Gemini. Kiểm tra mạng rồi bấm Tiếp tục.${detail}`, err);
  }
  return new TranscribeError('server', `Máy chủ Gemini đang lỗi. Bấm Tiếp tục để thử lại.${detail}`, err);
}

const sleepDefault = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    });
  });

/**
 * Tạo phụ đề cho video. Chia video thành các khoảng, gọi song song (mặc định 2 khoảng
 * cùng lúc), stream kết quả về.
 * - onSegments(segs): mỗi khi có câu mới (mốc thời gian tính từ đầu video)
 * - onProgress({ doneUntil, windowsDone, windowCount, waitingMs, reason, model, fallback })
 *   doneUntil: phụ đề đã liền mạch từ startFrom tới mốc này (dùng để Tiếp tục)
 * - startFrom: tiếp tục từ giây này (sau khi bị gián đoạn)
 */
export async function transcribe({
  ai,
  model = DEFAULT_MODEL,
  fallbackModel = DEFAULT_FALLBACK_MODEL,
  videoId,
  duration,
  startFrom = 0,
  onSegments = () => {},
  onProgress = () => {},
  signal,
  sleep = sleepDefault,
  maxAttempts = 10,
  concurrency = 2,
  plan = null,
  deadModels = [], // model đã biết là hết lượt hôm nay (lưu từ lần chạy trước)
  onModelDead = () => {},
}) {
  // plan: trạng thái từng khoảng đã lưu từ lần chạy trước -> chỉ làm tiếp phần còn thiếu.
  const windows = (
    Array.isArray(plan) && plan.length
      ? plan.map((w) => ({ start: w.start, end: w.end ?? null, done: !!w.done, lastStart: w.lastStart ?? -Infinity }))
      : planWindows(duration)
          .filter((w) => w.end == null || w.end > startFrom)
          .map((w) => ({ ...w, start: Math.max(w.start, startFrom), done: false, lastStart: -Infinity }))
  ).map((w) => ({ ...w, waitingMs: 0 }));
  const snapshot = () =>
    windows.map((w) => ({ start: w.start, end: w.end, done: w.done, lastStart: Number.isFinite(w.lastStart) ? w.lastStart : null }));

  const models = [model, fallbackModel].filter((m, i, arr) => m && arr.indexOf(m) === i);
  let mi = 0;
  let level = 0;
  const dead = new Set(); // model hết lượt trong ngày hoặc không tồn tại
  models.forEach((m, i) => deadModels.includes(m) && dead.add(i));
  if (dead.size >= models.length) dead.clear(); // đều bị đánh dấu thì cứ thử lại (có thể đã reset)
  while (dead.has(mi)) mi++;
  const failedAt = new Map(); // model -> lúc vừa lỗi tạm thời (quá tải / giới hạn phút)
  const nextAlive = () => {
    for (let k = 1; k <= models.length; k++) {
      const j = (mi + k) % models.length;
      if (!dead.has(j)) return j;
    }
    return -1;
  };

  // Phụ đề liền mạch tới đâu: các khoảng đã xong liên tiếp từ đầu, cộng phần đang làm dở.
  const contiguous = () => {
    let until = startFrom;
    for (const w of windows) {
      if (w.done) {
        until = w.end ?? Math.max(until, w.lastStart);
        continue;
      }
      if (w.lastStart > -Infinity) until = Math.max(until, w.lastStart);
      break;
    }
    return until;
  };
  const progress = (reason = '') =>
    onProgress({
      doneUntil: contiguous(),
      windowsDone: windows.filter((w) => w.done).length,
      windowCount: windows.length,
      waitingMs: Math.max(0, ...windows.filter((w) => !w.done).map((w) => w.waitingMs)),
      reason,
      model: models[mi],
      fallback: mi > 0,
      plan: snapshot(),
    });

  // Một khoảng lỗi hẳn thì dừng các khoảng khác.
  const stop = new AbortController();
  const onOuterAbort = () => stop.abort();
  signal?.addEventListener('abort', onOuterAbort);
  const aborted = () => signal?.aborted || stop.signal.aborted;
  const abortErr = () => Object.assign(new Error('aborted'), { name: 'AbortError' });

  async function runWindow(win) {
    // Khoảng làm dở: chép tiếp ngay sau câu cuối đã có.
    let cur = { start: Number.isFinite(win.lastStart) ? win.lastStart + 0.1 : win.start, end: win.end };
    let attempt = 0;

    while (true) {
      if (aborted()) throw abortErr();
      let finishReason = null;
      let gotAny = false;
      const usedModel = mi;
      const usedLevel = level;
      try {
        const stream = await ai.models.generateContentStream(buildRequest({ model: models[mi], videoId, win: cur, level }));
        const parser = createLineParser();
        const emit = (segs) => {
          const fresh = keepInWindow(segs, cur).filter((x) => x.start > win.lastStart);
          if (!fresh.length) return;
          gotAny = true;
          win.lastStart = fresh[fresh.length - 1].start;
          onSegments(fresh);
          progress();
        };
        for await (const chunk of stream) {
          if (aborted()) throw abortErr();
          const text = chunk?.text;
          if (text) emit(parser.push(text));
          const fr = chunk?.candidates?.[0]?.finishReason;
          if (fr) finishReason = fr;
        }
        emit(parser.flush());
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        const status = statusOf(err);
        const kind = describeError(err).kind;
        if (kind === 'key') throw describeError(err);
        if (gotAny) attempt = 0; // có tiến triển thì không tính là thất bại liên tiếp
        const resumeAfter = () => {
          if (win.lastStart > -Infinity) cur = { start: win.lastStart + 0.1, end: cur.end };
        };

        // Model hết lượt trong ngày / không tồn tại: bỏ hẳn, chuyển ngay sang model khác.
        if (kind === 'quota-day' || status === 404) {
          if (!dead.has(usedModel) && kind === 'quota-day') onModelDead(models[usedModel]);
          dead.add(usedModel);
          if (dead.has(mi)) {
            const j = nextAlive();
            if (j === -1) {
              const e = describeError(err);
              if (models.length > 1) {
                e.message = e.message.replace(
                  'Đã hết lượt miễn phí trong ngày của model này.',
                  'Cả model chính và model dự phòng đều đã hết lượt miễn phí hôm nay. Phụ đề đã có vẫn được giữ.',
                );
              }
              throw e;
            }
            mi = j;
          }
          attempt = 0;
          progress(shortReason(err));
          resumeAfter();
          continue;
        }
        if (status === 400 && usedLevel < MAX_LEVEL) {
          if (level === usedLevel) level++; // thử cấu hình đơn giản hơn (khoảng khác có thể đã hạ rồi)
          continue;
        }
        const retryable = status === 429 || status >= 500 || status === 0;
        if (!retryable || attempt >= maxAttempts - 1) throw describeError(err);
        const wait = retryDelayMs(err, attempt);
        attempt++;
        // Quá tải / giới hạn tạm thời: chuyển sang model còn lại. Nếu model đó chưa lỗi gần đây
        // thì thử ngay, không chờ; cả hai cùng vừa lỗi thì mới chờ.
        if (status === 503 || status === 429) {
          failedAt.set(usedModel, Date.now());
          if (usedModel === mi) {
            const j = nextAlive();
            if (j !== -1) mi = j;
          }
          if (mi !== usedModel && Date.now() - (failedAt.get(mi) ?? 0) > 60000) {
            progress(shortReason(err));
            resumeAfter();
            continue;
          }
        }
        win.waitingMs = wait;
        progress(shortReason(err));
        await sleep(wait, stop.signal);
        win.waitingMs = 0;
        resumeAfter();
        continue;
      }

      // Bị cắt vì hết token output: chép tiếp phần còn lại của khoảng này.
      const windowEnd = cur.end ?? duration;
      if (
        finishReason === 'MAX_TOKENS' &&
        win.lastStart > -Infinity &&
        (windowEnd == null || win.lastStart < windowEnd - 10)
      ) {
        cur = { start: win.lastStart + 0.1, end: cur.end };
        continue;
      }
      win.done = true;
      progress();
      return;
    }
  }

  let next = 0;
  const worker = async () => {
    while (next < windows.length) {
      const win = windows[next++];
      if (!win.done) await runWindow(win);
    }
  };

  progress();
  try {
    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, windows.length)) }, worker));
  } catch (err) {
    stop.abort();
    if (err?.name === 'AbortError') throw describeError(err);
    throw err;
  } finally {
    signal?.removeEventListener('abort', onOuterAbort);
  }
  progress();
  return { doneUntil: contiguous(), complete: true, plan: snapshot() };
}
