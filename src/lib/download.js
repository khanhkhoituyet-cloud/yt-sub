export const srtName = (title, id, lang) => `${(title || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || id}.${lang}.srt`;

// iPhone mở bảng Chia sẻ để lưu vào Tệp, vì app ở màn hình chính không tải file bằng link được.
export async function saveText(name, text) {
  const file = new File([text], name, { type: 'text/plain' });
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return; // người dùng tự đóng bảng Chia sẻ
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
