import { useEffect, useRef, useState } from 'react';

let apiPromise;
function loadApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT);
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => {
        apiPromise = null;
        reject(new Error('Không tải được YouTube player'));
      };
      document.head.appendChild(tag);
    });
  }
  return apiPromise;
}

const ERRORS = {
  2: 'Link video không hợp lệ.',
  5: 'Trình duyệt không phát được video này.',
  100: 'Video không tồn tại hoặc đã bị xoá / để riêng tư.',
  101: 'Chủ video đã tắt phát trên trang khác, nên không xem được trong app. Bạn vẫn có thể mở trên YouTube.',
  150: 'Chủ video đã tắt phát trên trang khác, nên không xem được trong app. Bạn vẫn có thể mở trên YouTube.',
  153: 'Lỗi cấu hình player (thiếu thông tin trang). Thử tải lại trang.',
};

// Gắn YouTube player vào một div. Trả về ref của player và thông tin video.
export function useYouTube(containerRef, videoId) {
  const playerRef = useRef(null);
  const [info, setInfo] = useState({ ready: false, duration: 0, title: '', error: '' });

  useEffect(() => {
    if (!videoId || !containerRef.current) return undefined;
    let cancelled = false;
    let poll;
    setInfo({ ready: false, duration: 0, title: '', error: '' });

    const mount = document.createElement('div');
    containerRef.current.innerHTML = '';
    containerRef.current.appendChild(mount);

    loadApi()
      .then((YT) => {
        if (cancelled) return;
        playerRef.current = new YT.Player(mount, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, fs: 0, cc_load_policy: 0, iv_load_policy: 3 },
          events: {
            onReady: (e) => {
              let tries = 0;
              const read = () => {
                const d = e.target.getDuration?.() || 0;
                const title = e.target.getVideoData?.()?.title || '';
                if (cancelled) return;
                if (d > 0 || tries++ > 20) {
                  clearInterval(poll);
                  setInfo((s) => ({ ...s, ready: true, duration: d, title }));
                }
              };
              read();
              poll = setInterval(read, 250);
            },
            onError: (e) => {
              if (!cancelled) setInfo((s) => ({ ...s, error: ERRORS[e.data] || `Lỗi player (${e.data}).` }));
            },
          },
        });
      })
      .catch((err) => !cancelled && setInfo((s) => ({ ...s, error: err.message })));

    return () => {
      cancelled = true;
      clearInterval(poll);
      try {
        playerRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
    };
  }, [videoId, containerRef]);

  return { playerRef, info };
}
