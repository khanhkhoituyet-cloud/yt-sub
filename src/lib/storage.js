// Lưu cài đặt và phụ đề ngay trên máy (localStorage). Không gửi đi đâu cả.
const SETTINGS_KEY = 'ytsub.settings';
const VIDEO_PREFIX = 'ytsub.video.';

function safeGet(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings() {
  return { apiKey: '', model: '', lang: 'vi', ...(safeGet(SETTINGS_KEY) || {}) };
}

export function saveSettings(s) {
  return safeSet(SETTINGS_KEY, s);
}

export function loadVideo(id) {
  return safeGet(VIDEO_PREFIX + id);
}

export function saveVideo(id, data) {
  return safeSet(VIDEO_PREFIX + id, { ...data, id, updatedAt: Date.now() });
}

export function deleteVideo(id) {
  try {
    localStorage.removeItem(VIDEO_PREFIX + id);
  } catch {
    /* ignore */
  }
}

export function listVideos() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(VIDEO_PREFIX)) {
        const v = safeGet(k);
        if (v) out.push({ id: v.id, title: v.title, updatedAt: v.updatedAt, count: v.segments?.length || 0, complete: !!v.complete });
      }
    }
  } catch {
    /* ignore */
  }
  return out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
