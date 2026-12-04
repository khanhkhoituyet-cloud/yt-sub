// Quản lý việc tạo phụ đề ở cấp toàn app, tách khỏi màn hình xem video:
// đang dịch video A vẫn mở được video B để xem, A tiếp tục chạy ngầm.
// Phụ đề và trạng thái được lưu vào máy ngay khi có câu mới.
import { useEffect, useReducer } from 'react';
import { transcribe, createClient, pickBaseUrl, DEFAULT_MODEL, DEFAULT_FALLBACK_MODEL } from './gemini.js';
import { normalize } from './segments.js';
import { loadVideo, saveVideo, deleteVideo as removeStored, loadDeadModels, markModelDead } from './storage.js';

const IDLE = Object.freeze({
  running: false,
  waitingMs: 0,
  reason: '',
  error: '',
  model: '',
  fallback: false,
  windowsDone: 0,
  windowCount: 1,
});

const videos = new Map(); // id -> dữ liệu video (bản trong bộ nhớ của localStorage)
const jobs = new Map(); // id -> { ctrl, status }
const listeners = new Map(); // id hoặc '*' -> Set(callback)

function notify(id) {
  listeners.get(id)?.forEach((cb) => cb());
  listeners.get('*')?.forEach((cb) => cb());
}

export function subscribe(id, cb) {
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id).add(cb);
  return () => listeners.get(id)?.delete(cb);
}

export function getVideo(id) {
  if (!videos.has(id)) {
    const c = loadVideo(id) || {};
    videos.set(id, {
      title: c.title || '',
      segments: c.segments || [],
      doneUntil: c.doneUntil || 0,
      complete: !!c.complete,
      offset: c.offset || 0,
      plan: c.plan || null,
    });
  }
  return videos.get(id);
}

export function updateVideo(id, patch = {}) {
  const next = { ...getVideo(id), ...patch };
  videos.set(id, next);
  saveVideo(id, next);
  notify(id);
}

export function getStatus(id) {
  return jobs.get(id)?.status || IDLE;
}

export function runningCount() {
  return [...jobs.values()].filter((j) => j.status.running).length;
}

function setStatus(id, patch) {
  const job = jobs.get(id);
  if (!job) return;
  job.status = { ...job.status, ...patch };
  notify(id);
}

// Giữ màn hình sáng khi còn ít nhất một video đang được dịch.
let wakeLock = null;
async function holdScreen() {
  if (wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
    wakeLock?.addEventListener?.('release', () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}
function releaseScreenIfIdle() {
  if (runningCount() === 0) {
    wakeLock?.release?.().catch?.(() => {});
    wakeLock = null;
  }
}
// iPhone tự nhả khoá màn hình khi chuyển app; quay lại thì giữ lại nếu còn việc.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && runningCount() > 0) holdScreen();
  });
}

/**
 * Bắt đầu / tiếp tục tạo phụ đề cho video id.
 * mode: 'new' (làm lại từ đầu) | 'resume' (làm tiếp phần còn thiếu)
 */
export async function startJob({ id, mode, settings, duration, deps = {} }) {
  if (jobs.get(id)?.status.running) return;
  const {
    transcribeImpl = transcribe,
    makeClient = async () => createClient(settings.apiKey, { baseUrl: await pickBaseUrl(window.location.origin) }),
  } = deps;

  if (mode === 'new') updateVideo(id, { segments: [], doneUntil: 0, complete: false, plan: null });
  const v = getVideo(id);
  // Có trạng thái từng đoạn thì làm tiếp đúng chỗ dở; dữ liệu cũ (chưa có) thì tiếp từ chỗ liền mạch.
  const resumePlan = mode === 'resume' && v.plan?.length ? v.plan : null;
  const from = mode === 'resume' && !resumePlan ? v.doneUntil + 0.1 : 0;

  const ctrl = new AbortController();
  jobs.set(id, { ctrl, status: { ...IDLE, running: true } });
  notify(id);
  holdScreen();

  try {
    const ai = await makeClient();
    await transcribeImpl({
      ai,
      model: settings.model?.trim() || DEFAULT_MODEL,
      fallbackModel: settings.fallbackModel?.trim() || DEFAULT_FALLBACK_MODEL,
      videoId: id,
      duration,
      startFrom: from,
      plan: resumePlan,
      deadModels: loadDeadModels(),
      onModelDead: (m) => markModelDead(m),
      signal: ctrl.signal,
      onSegments: (segs) => {
        const cur = getVideo(id).segments;
        // Phòng trùng khi làm tiếp: bỏ câu mới nằm sát (dưới 1 giây) một câu đã có.
        const fresh = mode === 'resume' ? segs.filter((s) => !cur.some((o) => Math.abs(o.start - s.start) < 1)) : segs;
        updateVideo(id, { segments: normalize([...cur, ...fresh]) });
      },
      onProgress: (p) => {
        const cur = getVideo(id);
        updateVideo(id, { doneUntil: Math.max(cur.doneUntil, p.doneUntil), ...(p.plan ? { plan: p.plan } : {}) });
        setStatus(id, {
          waitingMs: p.waitingMs,
          reason: p.reason || '',
          model: p.model,
          fallback: p.fallback,
          windowsDone: p.windowsDone,
          windowCount: p.windowCount,
        });
      },
    });
    updateVideo(id, { complete: true });
    setStatus(id, { running: false, waitingMs: 0 });
  } catch (e) {
    setStatus(id, { running: false, waitingMs: 0, error: e?.kind === 'abort' ? '' : e?.message || String(e) });
  } finally {
    releaseScreenIfIdle();
  }
}

export function stopJob(id) {
  jobs.get(id)?.ctrl.abort();
}

export function removeVideo(id) {
  stopJob(id);
  jobs.delete(id);
  videos.delete(id);
  removeStored(id);
  notify(id);
}

// Hook: vẽ lại khi dữ liệu/trạng thái của video id (hoặc '*' = mọi video) thay đổi.
export function useJobStore(id) {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => subscribe(id, force), [id]);
}

// Chỉ dùng cho test.
export function _reset() {
  videos.clear();
  jobs.clear();
  listeners.clear();
}
