// Lấy video ID từ mọi dạng link YouTube phổ biến.
const ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function parseVideoId(input) {
  if (!input) return null;
  const text = String(input).trim();
  if (ID_RE.test(text)) return text;

  let url;
  try {
    url = new URL(text.startsWith('http') ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\.|^music\./, '');

  if (host === 'youtu.be') {
    const id = url.pathname.split('/')[1];
    return ID_RE.test(id || '') ? id : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = url.searchParams.get('v');
    if (v && ID_RE.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    if (['shorts', 'embed', 'live', 'v'].includes(parts[0]) && ID_RE.test(parts[1] || '')) {
      return parts[1];
    }
  }
  return null;
}

export function watchUrl(id) {
  return `https://www.youtube.com/watch?v=${id}`;
}
