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

// level 0: chỉ gửi phần âm thanh (ít token nhất, vì mình chỉ cần lời thoại)
// level 1: gửi cả hình ở độ phân giải thấp + âm thanh
// level 2: cấu hình tối giản (khi Gemini không nhận các tuỳ chọn trên)
export const MAX_LEVEL = 2;

export function buildRequest({ model, videoId, win, level = 0 }) {
  const video = { fileData: { fileUri: watchUrl(videoId) } };
  if (level === 0) video.videoMetadata = { contentLayers: ['AUDIO'] };
  const req = {
    model,
    contents: [{ role: 'user', parts: [video, { text: buildPrompt(win) }] }],
    config: {},
  };
  if (level < 2) {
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
  if (/api key not valid|API_KEY_INVALID|unauthori[sz]ed/i.test(msg) || status === 401 || status === 403) {
    return new TranscribeError('key', `API key không hợp lệ hoặc chưa có quyền. Kiểm tra lại key trong phần Cài đặt.${detail}`, err);
  }
  if (status === 429 && isPerDay(msg)) {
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
 * Tạo phụ đề cho video, gọi lần lượt từng khoảng thời gian và stream kết quả.
 * - onSegments(segs): mỗi khi có câu mới (mốc thời gian tính từ đầu video)
 * - onProgress({ doneUntil, windowIndex, windowCount, waitingMs })
 * - startFrom: tiếp tục từ giây này (sau khi bị gián đoạn)
 * Trả về { doneUntil, complete }.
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
}) {
  const windows = planWindows(duration);
  let level = 0;
  let doneUntil = startFrom;
  const models = [model, fallbackModel].filter((m, i, arr) => m && arr.indexOf(m) === i);
  let mi = 0;
  const dead = new Set(); // model hết lượt trong ngày hoặc không tồn tại
  const nextAlive = () => {
    for (let k = 1; k <= models.length; k++) {
      const j = (mi + k) % models.length;
      if (!dead.has(j)) return j;
    }
    return -1;
  };
  const progress = (p) => onProgress({ model: models[mi], fallback: mi > 0, reason: '', waitingMs: 0, ...p });

  for (let wi = 0; wi < windows.length; wi++) {
    const win = windows[wi];
    if (win.end != null && win.end <= startFrom) continue;

    let cur = { start: Math.max(win.start, startFrom), end: win.end };
    let attempt = 0;
    let lastStart = -Infinity;

    while (true) {
      if (signal?.aborted) throw describeError({ name: 'AbortError' });
      progress({ doneUntil, windowIndex: wi, windowCount: windows.length });

      let finishReason = null;
      let gotAny = false;
      try {
        const stream = await ai.models.generateContentStream(buildRequest({ model: models[mi], videoId, win: cur, level }));
        const parser = createLineParser();
        const emit = (segs) => {
          const fresh = keepInWindow(segs, cur).filter((s) => s.start > lastStart);
          if (!fresh.length) return;
          gotAny = true;
          lastStart = fresh[fresh.length - 1].start;
          doneUntil = Math.max(doneUntil, lastStart);
          onSegments(fresh);
          progress({ doneUntil, windowIndex: wi, windowCount: windows.length });
        };
        for await (const chunk of stream) {
          if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
          const text = chunk?.text;
          if (text) emit(parser.push(text));
          const fr = chunk?.candidates?.[0]?.finishReason;
          if (fr) finishReason = fr;
        }
        emit(parser.flush());
      } catch (err) {
        if (err?.name === 'AbortError') throw describeError(err);
        const status = statusOf(err);
        const kind = describeError(err).kind;
        if (kind === 'key') throw describeError(err);
        if (gotAny) attempt = 0; // có tiến triển thì không tính là thất bại liên tiếp

        // Model hết lượt trong ngày / không tồn tại: bỏ hẳn, chuyển ngay sang model khác.
        if (kind === 'quota-day' || status === 404) {
          dead.add(mi);
          const j = nextAlive();
          if (j === -1) throw describeError(err);
          mi = j;
          attempt = 0;
          level = 0;
          progress({ doneUntil, windowIndex: wi, windowCount: windows.length, reason: shortReason(err) });
          if (lastStart > -Infinity) cur = { start: lastStart + 0.1, end: cur.end };
          continue;
        }
        if (status === 400 && level < MAX_LEVEL) {
          level++; // thử lại với cấu hình đơn giản hơn
          continue;
        }
        const retryable = status === 429 || status >= 500 || status === 0;
        if (!retryable || attempt >= maxAttempts - 1) throw describeError(err);
        const wait = retryDelayMs(err, attempt);
        attempt++;
        // Quá tải / giới hạn tạm thời: lần thử sau dùng model còn lại (luân phiên).
        if (status === 503 || status === 429) {
          const j = nextAlive();
          if (j !== -1 && j !== mi) {
            mi = j;
            level = 0;
          }
        }
        progress({ doneUntil, windowIndex: wi, windowCount: windows.length, waitingMs: wait, reason: shortReason(err) });
        await sleep(wait, signal);
        if (lastStart > -Infinity) cur = { start: lastStart + 0.1, end: cur.end };
        continue;
      }

      // Bị cắt vì hết token output: chép tiếp phần còn lại của khoảng này.
      const windowEnd = cur.end ?? duration;
      const truncated =
        finishReason === 'MAX_TOKENS' && lastStart > -Infinity && (windowEnd == null || lastStart < windowEnd - 10);
      if (truncated) {
        cur = { start: lastStart + 0.1, end: cur.end };
        continue;
      }
      break;
    }
    doneUntil = Math.max(doneUntil, win.end ?? doneUntil);
  }

  progress({ doneUntil, windowIndex: windows.length, windowCount: windows.length });
  return { doneUntil, complete: true };
}
