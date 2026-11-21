// "75" | "1:15" | "01:15.5" | "1:02:03" -> giây. Trả về NaN nếu không hợp lệ.
export function parseTs(raw) {
  if (raw == null) return NaN;
  const s = String(raw).trim().replace(/^\[|\]$/g, '').replace(',', '.');
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return NaN;
  const parts = s.split(':').map(Number);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

// giây -> "M:SS" hoặc "H:MM:SS"
export function fmtTs(sec) {
  const t = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
