import { useCallback, useEffect, useRef, useState } from 'react';
import { parseVideoId, watchUrl } from './lib/youtube.js';
import { fmtTs } from './lib/time.js';
import { normalize, findActive, textFor } from './lib/segments.js';
import { transcribe, createClient, pickBaseUrl, DEFAULT_MODEL, DEFAULT_FALLBACK_MODEL } from './lib/gemini.js';
import { loadSettings, saveSettings, loadVideo, saveVideo, deleteVideo, listVideos, loadDeadModels, markModelDead } from './lib/storage.js';
import { useYouTube } from './lib/useYouTube.js';

const LANGS = [
  { id: 'vi', label: 'Việt' },
  { id: 'en', label: 'Anh' },
  { id: 'orig', label: 'Gốc' },
];

export default function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [showSettings, setShowSettings] = useState(() => !loadSettings().apiKey);
  const [videoId, setVideoId] = useState(null);

  const updateSettings = (patch) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });
  };

  return (
    <div className="app">
      <header className="bar">
        {videoId ? (
          <button className="ghost" onClick={() => setVideoId(null)} aria-label="Quay lại">
            ‹ Video khác
          </button>
        ) : (
          <h1>YT Sub</h1>
        )}
        <button className="ghost" onClick={() => setShowSettings(true)} aria-label="Cài đặt">
          ⚙︎ Cài đặt
        </button>
      </header>

      {videoId ? (
        <Watch
          key={videoId}
          videoId={videoId}
          settings={settings}
          setLang={(lang) => updateSettings({ lang })}
          needKey={() => setShowSettings(true)}
        />
      ) : (
        <Home onOpen={setVideoId} />
      )}

      {showSettings && (
        <Settings
          settings={settings}
          onSave={(patch) => {
            updateSettings(patch);
            setShowSettings(false);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

function Home({ onOpen }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [recent, setRecent] = useState(listVideos);

  const open = (text = input) => {
    const id = parseVideoId(text);
    if (!id) {
      setError('Link chưa đúng. Dán link YouTube dạng youtube.com/watch?v=… hoặc youtu.be/…');
      return;
    }
    setError('');
    onOpen(id);
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setInput(text);
      if (parseVideoId(text)) open(text);
    } catch {
      setError('Không đọc được bộ nhớ tạm. Bạn chạm giữ ô nhập rồi chọn Dán nhé.');
    }
  };

  return (
    <main className="home">
      <form
        className="open"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <input
          type="url"
          inputMode="url"
          placeholder="Dán link YouTube vào đây"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <div className="row">
          <button type="button" className="secondary" onClick={paste}>
            Dán
          </button>
          <button type="submit" className="primary">
            Mở video
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </form>

      {recent.length > 0 && (
        <section className="recent">
          <h2>Đã xem gần đây</h2>
          <ul>
            {recent.map((v) => (
              <li key={v.id}>
                <button className="item" onClick={() => onOpen(v.id)}>
                  <span className="title">{v.title || v.id}</span>
                  <span className="meta">
                    {v.count === 0 ? 'Chưa có phụ đề' : `${v.count} câu${v.complete ? '' : ' · chưa xong'}`}
                  </span>
                </button>
                <button
                  className="ghost del"
                  aria-label="Xoá"
                  onClick={() => {
                    deleteVideo(v.id);
                    setRecent(listVideos());
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="hint">
        Phụ đề tạo xong được lưu trên máy này, mở lại không tốn thêm lượt Gemini.
      </p>
    </main>
  );
}

function Watch({ videoId, settings, setLang, needKey }) {
  const boxRef = useRef(null);
  const { playerRef, info } = useYouTube(boxRef, videoId);
  const cached = useRef(loadVideo(videoId)).current;

  const [segments, setSegments] = useState(cached?.segments || []);
  const [doneUntil, setDoneUntil] = useState(cached?.doneUntil || 0);
  const [complete, setComplete] = useState(!!cached?.complete);
  const [offset, setOffset] = useState(cached?.offset || 0);
  // Trạng thái từng đoạn (xong / làm dở tới đâu), để Tiếp tục không làm lại phần đã có.
  const [plan, setPlan] = useState(cached?.plan || null);
  const [job, setJob] = useState({ running: false, waitingMs: 0, error: '', windowsDone: 0, windowCount: 1 });
  const [activeIdx, setActiveIdx] = useState(-1);
  const [showList, setShowList] = useState(false);
  const [theater, setTheater] = useState(false);

  const stageStyle = useTheaterBox(theater);

  // Chế độ toàn màn hình của app: khoá cuộn trang phía sau.
  useEffect(() => {
    document.documentElement.classList.toggle('no-scroll', theater);
    return () => document.documentElement.classList.remove('no-scroll');
  }, [theater]);
  const abortRef = useRef(null);
  const lang = settings.lang || 'vi';

  const segRef = useRef(segments);
  const offsetRef = useRef(offset);
  segRef.current = segments;
  offsetRef.current = offset;

  // Lưu lại mỗi khi có thay đổi. Mở video là lưu luôn vào "Đã xem gần đây",
  // kể cả khi chưa tạo được phụ đề (VD đang hết lượt), để lần sau khỏi dán lại link.
  useEffect(() => {
    saveVideo(videoId, { title: info.title || cached?.title || '', segments, doneUntil, complete, offset, plan });
  }, [videoId, segments, doneUntil, complete, offset, plan, info.title, cached]);

  // Đồng bộ phụ đề với thời gian video.
  useEffect(() => {
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!p?.getCurrentTime) return;
      const t = p.getCurrentTime() - offsetRef.current;
      const idx = findActive(segRef.current, t);
      setActiveIdx((prev) => (prev === idx ? prev : idx));
    }, 150);
    return () => clearInterval(id);
  }, [playerRef]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const start = useCallback(
    async (mode) => {
      if (!settings.apiKey) {
        needKey();
        return;
      }
      const resumeAt = doneUntil;
      // Có trạng thái từng đoạn thì làm tiếp đúng chỗ dở; dữ liệu cũ (chưa có) thì tiếp từ chỗ liền mạch.
      const resumePlan = mode === 'resume' && plan?.length ? plan : null;
      const from = mode === 'resume' && !resumePlan ? resumeAt + 0.1 : 0;
      if (mode === 'new') {
        setSegments([]);
        setDoneUntil(0);
        setComplete(false);
        setPlan(null);
      }
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setJob({ running: true, waitingMs: 0, error: '', windowsDone: 0, windowCount: 1 });
      // Giữ màn hình sáng trong lúc chạy (iPhone khoá màn hình sẽ làm đứt kết nối).
      let wakeLock = null;
      try {
        wakeLock = await navigator.wakeLock?.request('screen');
      } catch {
        /* không hỗ trợ */
      }
      try {
        // SDK được tải khi cần, để trang mở nhanh hơn.
        const baseUrl = await pickBaseUrl(window.location.origin);
        const ai = await createClient(settings.apiKey, { baseUrl });
        await transcribe({
          ai,
          model: settings.model?.trim() || DEFAULT_MODEL,
          fallbackModel: settings.fallbackModel?.trim() || DEFAULT_FALLBACK_MODEL,
          videoId,
          duration: info.duration,
          startFrom: from,
          plan: resumePlan,
          deadModels: loadDeadModels(),
          onModelDead: (m) => markModelDead(m),
          signal: ctrl.signal,
          onSegments: (segs) =>
            setSegments((prev) => {
              // Phòng trùng: bỏ câu mới nằm sát (dưới 1 giây) một câu đã có.
              const fresh =
                mode === 'resume' ? segs.filter((s) => !prev.some((o) => Math.abs(o.start - s.start) < 1)) : segs;
              return normalize([...prev, ...fresh]);
            }),
          onProgress: (p) => {
            setDoneUntil((d) => Math.max(d, p.doneUntil));
            if (p.plan) setPlan(p.plan);
            setJob((j) => ({ ...j, waitingMs: p.waitingMs, reason: p.reason || '', model: p.model, fallback: p.fallback, windowsDone: p.windowsDone, windowCount: p.windowCount }));
          },
        });
        setComplete(true);
        setJob((j) => ({ ...j, running: false, waitingMs: 0 }));
      } catch (e) {
        setJob((j) => ({ ...j, running: false, waitingMs: 0, error: e.kind === 'abort' ? '' : e.message || String(e) }));
      } finally {
        wakeLock?.release?.().catch?.(() => {});
      }
    },
    [settings.apiKey, settings.model, settings.fallbackModel, doneUntil, videoId, info.duration, needKey],
  );

  const seekTo = (seg) => {
    const p = playerRef.current;
    if (!p?.seekTo) return;
    p.seekTo(Math.max(0, seg.start + offset), true);
    p.playVideo?.();
  };

  const active = activeIdx >= 0 ? segments[activeIdx] : null;
  const total = info.duration ? ` / ${fmtTs(info.duration)}` : '';

  let caption = textFor(active, lang);
  let captionClass = 'caption';
  if (!caption) {
    captionClass += ' empty';
    caption = job.running && !segments.length ? 'Đang chờ những câu đầu tiên…' : '';
  }

  return (
    <main className="watch">
      {/* Giữ nguyên div player khi bật/tắt toàn màn hình, để video không bị tải lại. */}
      <div className={theater ? `stage theater${stageStyle?.rotated ? ' rotated' : ''}` : 'stage'} style={stageStyle?.style}>
        <div className="player">
          <div ref={boxRef} className="player-inner" />
        </div>
        {theater && (
          <>
            {textFor(active, lang) && <div className="overlay-caption">{textFor(active, lang)}</div>}
            <div className="theater-bar">
              <button
                onClick={() => setLang(LANGS[(LANGS.findIndex((l) => l.id === lang) + 1) % LANGS.length].id)}
                aria-label="Đổi ngôn ngữ phụ đề"
              >
                {LANGS.find((l) => l.id === lang)?.label}
              </button>
              <button onClick={() => setTheater(false)} aria-label="Thoát toàn màn hình">
                ✕
              </button>
            </div>
          </>
        )}
      </div>

      {info.error ? (
        <div className="notice error">
          <p>{info.error}</p>
          <a href={watchUrl(videoId)} target="_blank" rel="noreferrer">
            Mở trên YouTube
          </a>
        </div>
      ) : (
        <>
          <div className={captionClass} aria-live="polite">
            {caption}
          </div>

          <button className="secondary full-btn" onClick={() => setTheater(true)}>
            ⛶ Xem toàn màn hình (có phụ đề)
          </button>

          <div className="controls">
            <div className="seg" role="group" aria-label="Ngôn ngữ phụ đề">
              {LANGS.map((l) => (
                <button key={l.id} className={lang === l.id ? 'on' : ''} onClick={() => setLang(l.id)}>
                  {l.label}
                </button>
              ))}
            </div>
            <div className="offset" role="group" aria-label="Chỉnh lệch phụ đề">
              <button onClick={() => setOffset((o) => Math.round((o - 0.5) * 10) / 10)}>Sớm hơn</button>
              <span>{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</span>
              <button onClick={() => setOffset((o) => Math.round((o + 0.5) * 10) / 10)}>Trễ hơn</button>
            </div>
          </div>

          <div className="status">
            {job.running ? (
              <>
                <p>
                  {job.waitingMs > 0
                    ? `Gemini báo lỗi, tự thử lại sau ~${Math.round(job.waitingMs / 1000)} giây…`
                    : `Đang tạo phụ đề… đã tới ${fmtTs(doneUntil)}${total} · ${segments.length} câu${
                        job.windowCount > 1 ? ` · xong ${job.windowsDone}/${job.windowCount} phần` : ''
                      }`}
                  {job.model && (
                    <small className="model">
                      Model: {job.model}
                      {job.fallback ? ' (dự phòng, vì model chính đang lỗi)' : ''}
                    </small>
                  )}
                  {job.waitingMs > 0 && job.reason && <small className="reason">{job.reason}</small>}
                </p>
                <button className="secondary" onClick={() => abortRef.current?.abort()}>
                  Dừng
                </button>
              </>
            ) : complete ? (
              <>
                <p>Xong · {segments.length} câu</p>
                <button
                  className="ghost"
                  onClick={() => window.confirm('Tạo lại phụ đề từ đầu? Sẽ tốn thêm lượt Gemini.') && start('new')}
                >
                  Tạo lại
                </button>
              </>
            ) : segments.length || doneUntil ? (
              <>
                <p>
                  Tạm dừng · {segments.length} câu
                  {plan?.length > 1 ? ` · xong ${plan.filter((w) => w.done).length}/${plan.length} phần` : ` · tới ${fmtTs(doneUntil)}${total}`}
                </p>
                <button className="primary" onClick={() => start('resume')} disabled={!info.ready}>
                  Tiếp tục
                </button>
              </>
            ) : (
              <>
                <p>Chưa có phụ đề. Mất khoảng vài phút, câu nào xong sẽ hiện trước.</p>
                <button className="primary" onClick={() => start('new')} disabled={!info.ready}>
                  {info.ready ? 'Tạo phụ đề' : 'Đang tải video…'}
                </button>
              </>
            )}
          </div>
          {job.error && <p className="error">{job.error}</p>}

          {segments.length > 0 && (
            <button className="ghost list-toggle" onClick={() => setShowList((v) => !v)}>
              {showList ? 'Ẩn danh sách câu' : `Xem danh sách câu (${segments.length})`}
            </button>
          )}
          {showList && <SegmentList segments={segments} activeIdx={activeIdx} lang={lang} onPick={seekTo} />}
        </>
      )}
    </main>
  );
}

// Đo đúng vùng đang nhìn thấy trên màn hình (Safari có thanh công cụ nên CSS vh/dvh
// không đáng tin). Màn hình đang dọc thì xoay khung 90° để xem ngang.
function useTheaterBox(active) {
  const [box, setBox] = useState(null);
  useEffect(() => {
    if (!active) {
      setBox(null);
      return undefined;
    }
    const measure = () => {
      const vv = window.visualViewport;
      const w = Math.round(vv?.width || window.innerWidth);
      const h = Math.round(vv?.height || window.innerHeight);
      const top = Math.round(vv?.offsetTop || 0);
      const left = Math.round(vv?.offsetLeft || 0);
      if (h > w) {
        setBox({
          rotated: true,
          style: { top, left, width: h, height: w, transform: `translateX(${w}px) rotate(90deg)`, transformOrigin: 'top left' },
        });
      } else {
        setBox({ rotated: false, style: { top, left, width: w, height: h } });
      }
    };
    measure();
    const later = setTimeout(measure, 400); // Safari cập nhật kích thước sau khi xoay
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      clearTimeout(later);
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [active]);
  return box;
}

function SegmentList({ segments, activeIdx, lang, onPick }) {
  const listRef = useRef(null);
  useEffect(() => {
    const list = listRef.current;
    const el = list?.querySelector('.on');
    if (!list || !el) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - el.offsetHeight) {
      list.scrollTo({ top: top - list.clientHeight / 3, behavior: 'smooth' });
    }
  }, [activeIdx]);

  return (
    <ol className="list" ref={listRef}>
      {segments.map((s, i) => (
        <li key={`${s.start}-${i}`} className={i === activeIdx ? 'on' : ''}>
          <button onClick={() => onPick(s)}>
            <time>{fmtTs(s.start)}</time>
            <span>{textFor(s, lang)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Settings({ settings, onSave, onClose }) {
  const [apiKey, setApiKey] = useState(settings.apiKey || '');
  const [model, setModel] = useState(settings.model || '');
  const [fallbackModel, setFallbackModel] = useState(settings.fallbackModel || '');
  const [show, setShow] = useState(false);

  return (
    <div className="sheet-bg" onClick={onClose}>
      <form
        className="sheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ apiKey: apiKey.trim(), model: model.trim(), fallbackModel: fallbackModel.trim() });
        }}
      >
        <h2>Cài đặt</h2>

        <label>
          Gemini API key
          <div className="row">
            <input
              type={show ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Dán key từ Google AI Studio"
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
            />
            <button type="button" className="ghost" onClick={() => setShow((v) => !v)}>
              {show ? 'Ẩn' : 'Hiện'}
            </button>
          </div>
        </label>
        <p className="hint">
          Key chỉ lưu trên điện thoại này, không nằm trong code hay gửi đi đâu ngoài Google. Lấy key ở{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
            aistudio.google.com/apikey
          </a>
          .
        </p>

        <label>
          Model
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={DEFAULT_MODEL}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <p className="hint">Để trống là dùng {DEFAULT_MODEL}. Chỉ đổi khi Google đổi tên model.</p>

        <label>
          Model dự phòng
          <input
            value={fallbackModel}
            onChange={(e) => setFallbackModel(e.target.value)}
            placeholder={DEFAULT_FALLBACK_MODEL}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <p className="hint">Tự chuyển sang model này khi model chính quá tải hoặc hết lượt. Để trống là dùng {DEFAULT_FALLBACK_MODEL}.</p>

        <div className="row end">
          <button type="button" className="ghost" onClick={onClose}>
            Đóng
          </button>
          <button type="submit" className="primary">
            Lưu
          </button>
        </div>
      </form>
    </div>
  );
}
