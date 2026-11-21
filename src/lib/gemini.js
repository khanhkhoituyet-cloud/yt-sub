import { createLineParser } from './parse.js';
import { planWindows, keepInWindow } from './segments.js';
import { fmtTs } from './time.js';
import { watchUrl } from './youtube.js';

export const DEFAULT_MODEL = 'gemini-4-hydrogen';

// Tài liệu Gemini dùng v1beta cho tính năng nhận link YouTube; SDK mặc định là v1.
export const API_VERSION = 'v1beta';

export async function createClient(apiKey) {
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({ apiKey, apiVersion: API_VERSION });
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

export function buildRequest({ model, videoId, win, minimal }) {
  const req = {
    model,
    contents: [
      {
        role: 'user',
        parts: [{ fileData: { fileUri: watchUrl(videoId) } }, { text: buildPrompt(win) }],
      },
    ],
    config: { temperature: 0.2 },
  };
  if (!minimal) {
    // Mình chỉ cần lời thoại, nên hình ảnh độ phân giải thấp là đủ và tốn ít token hơn.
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
  const m = /\b(4\d\d|5\d\d)\b/.exec(String(err?.message || ''));
  return m ? Number(m[1]) : 0;
}

function retryDelayMs(err, attempt) {
  const m = /retry in ([\d.]+)\s*s/i.exec(String(err?.message || ''));
  if (m) return Math.ceil(Number(m[1]) * 1000) + 500;
  return [10, 20, 40, 60][Math.min(attempt, 3)] * 1000;
}

export function describeError(err) {
  const status = statusOf(err);
  const msg = String(err?.message || err);
  if (/api key not valid|API_KEY_INVALID|permission|unauthori[sz]ed/i.test(msg) || status === 401 || status === 403) {
    return new TranscribeError('key', 'API key không hợp lệ hoặc chưa có quyền. Kiểm tra lại key trong phần Cài đặt.', err);
  }
  if (status === 429) {
    return new TranscribeError('quota', 'Đã hết lượt miễn phí tạm thời. Đợi một lúc rồi bấm Tiếp tục.', err);
  }
  if (status === 404 || /not found/i.test(msg)) {
    return new TranscribeError('model', 'Không tìm thấy model hoặc video. Kiểm tra tên model trong Cài đặt, và video phải là video công khai.', err);
  }
  if (status === 400) {
    return new TranscribeError('request', `Gemini từ chối yêu cầu (video riêng tư, quá dài, hoặc không hỗ trợ). Chi tiết: ${msg.slice(0, 200)}`, err);
  }
  if (err?.name === 'AbortError') return new TranscribeError('abort', 'Đã dừng.', err);
  return new TranscribeError('network', `Lỗi kết nối hoặc lỗi máy chủ Gemini. Bấm Tiếp tục để thử lại. (${msg.slice(0, 120)})`, err);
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
  videoId,
  duration,
  startFrom = 0,
  onSegments = () => {},
  onProgress = () => {},
  signal,
  sleep = sleepDefault,
  maxAttempts = 5,
}) {
  const windows = planWindows(duration);
  let minimal = false;
  let doneUntil = startFrom;

  for (let wi = 0; wi < windows.length; wi++) {
    const win = windows[wi];
    if (win.end != null && win.end <= startFrom) continue;

    let cur = { start: Math.max(win.start, startFrom), end: win.end };
    let attempt = 0;
    let lastStart = -Infinity;

    while (true) {
      if (signal?.aborted) throw describeError({ name: 'AbortError' });
      onProgress({ doneUntil, windowIndex: wi, windowCount: windows.length, waitingMs: 0 });

      let finishReason = null;
      try {
        const stream = await ai.models.generateContentStream(buildRequest({ model, videoId, win: cur, minimal }));
        const parser = createLineParser();
        const emit = (segs) => {
          const fresh = keepInWindow(segs, cur).filter((s) => s.start > lastStart);
          if (!fresh.length) return;
          lastStart = fresh[fresh.length - 1].start;
          doneUntil = Math.max(doneUntil, lastStart);
          onSegments(fresh);
          onProgress({ doneUntil, windowIndex: wi, windowCount: windows.length, waitingMs: 0 });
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
        if (describeError(err).kind === 'key') throw describeError(err);
        if (status === 400 && !minimal) {
          minimal = true; // thử lại với cấu hình tối giản
          continue;
        }
        const retryable = status === 429 || status >= 500 || status === 0;
        if (!retryable || attempt >= maxAttempts - 1) throw describeError(err);
        const wait = retryDelayMs(err, attempt);
        attempt++;
        onProgress({ doneUntil, windowIndex: wi, windowCount: windows.length, waitingMs: wait });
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

  onProgress({ doneUntil, windowIndex: windows.length, windowCount: windows.length, waitingMs: 0 });
  return { doneUntil, complete: true };
}
