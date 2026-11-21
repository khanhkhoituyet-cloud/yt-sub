// Video ngắn hơn ngưỡng này thì gửi một lần; dài hơn thì chia cửa sổ 10 phút
// (mỗi lần gọi xong trong vài chục giây, câu đầu hiện sớm, lỗi thì mất ít).
export const SINGLE_PASS_MAX = 12 * 60;
export const WINDOW_SIZE = 10 * 60;

export function planWindows(duration) {
  if (!Number.isFinite(duration) || duration <= 0 || duration <= SINGLE_PASS_MAX) {
    return [{ start: 0, end: Number.isFinite(duration) && duration > 0 ? duration : null }];
  }
  const windows = [];
  for (let s = 0; s < duration; s += WINDOW_SIZE) {
    const e = Math.min(duration, s + WINDOW_SIZE);
    // Đoạn cuối quá ngắn thì gộp vào đoạn trước.
    if (windows.length && e - s < 120) {
      windows[windows.length - 1].end = e;
    } else {
      windows.push({ start: s, end: e });
    }
  }
  return windows;
}

// Mỗi lần gọi đều gửi cả video (để mốc thời gian luôn tính từ đầu video),
// rồi dặn model chỉ chép một khoảng. Lọc lại phòng khi model chép lố ra ngoài.
export function keepInWindow(segs, win) {
  const lo = win.start - 1;
  const hi = win.end == null ? Infinity : win.end + 1;
  return segs.filter((s) => s.start >= lo && s.start < hi);
}

// Sắp xếp, bỏ trùng, sửa mốc kết thúc thiếu/sai, không cho chồng lên câu sau.
export function normalize(segs) {
  const sorted = [...segs]
    .filter((s) => Number.isFinite(s.start))
    .sort((a, b) => a.start - b.start);

  const out = [];
  for (const s of sorted) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.start - s.start) < 0.5 && prev.orig === s.orig) continue;
    out.push({ ...s });
  }
  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    const next = out[i + 1];
    if (!Number.isFinite(s.end) || s.end <= s.start) {
      s.end = s.start + 3;
    }
    if (next && s.end > next.start) s.end = Math.max(s.start + 0.3, next.start);
  }
  return out;
}

// Câu đang phát tại thời điểm t (giây). Cho thêm chút thời gian sau khi câu kết thúc
// để phụ đề không nhấp nháy. Trả về -1 nếu không có.
export function findActive(segs, t, grace = 0.6) {
  let lo = 0;
  let hi = segs.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid].start <= t) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx === -1) return -1;
  const s = segs[idx];
  const next = segs[idx + 1];
  const limit = next ? Math.min(s.end + grace, next.start) : s.end + grace;
  return t < limit ? idx : -1;
}

export function textFor(seg, lang) {
  if (!seg) return '';
  return (lang === 'orig' ? seg.orig : lang === 'en' ? seg.en : seg.vi) || seg.orig || '';
}
