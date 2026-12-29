// Trạm trung chuyển tới Gemini, chạy trên Vercel.
//
// Vì sao cần: Safari trên iPhone tự cắt một request nếu khoảng ~60 giây không nhận được
// byte nào ("Load failed"). Gemini phải nghe hết video rồi mới trả câu đầu tiên, nên với
// video dài thì im lặng lâu hơn thế. Trạm này chuyển tiếp nguyên dữ liệu stream của Gemini
// và chèn dòng ": ping" (dòng chú thích SSE, trình đọc bỏ qua) mỗi vài giây cho Safari.
//
// Không lưu key hay nội dung: API key đi kèm request từ điện thoại, chỉ được chuyển tiếp sang Google.
// Mỗi lượt ghi một dòng log (mã lượt, model, trạng thái, thời gian) để theo dõi, xem docs/van-hanh.md.
//
// Tắt khẩn cấp: đặt biến môi trường RELAY_OFF=1 rồi deploy lại. App tự chuyển sang gọi thẳng Google.

const UPSTREAM = 'https://generativelanguage.googleapis.com/';
const PATH_RE = /^v1beta\/models\/[A-Za-z0-9._-]+:streamGenerateContent$/;
const enc = new TextEncoder();

const errorEvent = (code, message, status) => `data: ${JSON.stringify({ error: { code, message, status } })}\n\n`;

export function createProxy({ fetchImpl = (...a) => fetch(...a), heartbeatMs = 8000, timeoutMs = 280000, isOff = () => globalThis.process?.env?.RELAY_OFF === '1', log = (line) => console.log(line) } = {}) {
  return async function handle(request) {
    // vercel.json chuyển /api/g/<đường dẫn> về đây với ?p=<đường dẫn>.
    const url = new URL(request.url);
    const path = decodeURIComponent(url.searchParams.get('p') ?? url.pathname.replace(/^\/api\/(g|gemini)\/?/, ''));

    if (request.method === 'GET' && path === 'health') {
      return Response.json({ ok: !isOff() });
    }
    if (request.method !== 'POST' || !PATH_RE.test(path)) {
      return new Response('Not allowed', { status: 404 });
    }
    if (isOff()) return new Response('Relay is off', { status: 503 });
    const key = request.headers.get('x-goog-api-key');
    if (!key) return new Response('Missing API key', { status: 401 });
    const body = await request.text();

    const trace = crypto.randomUUID();
    const t0 = Date.now();
    let status = 'cancelled';
    let logged = false;
    const finish = () => {
      if (logged) return;
      logged = true;
      log(JSON.stringify({ event: 'relay', trace, model: path.slice(14).split(':')[0], status, ms: Date.now() - t0 }));
    };

    const upstreamAbort = new AbortController();
    request.signal?.addEventListener?.('abort', () => upstreamAbort.abort());

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        let midEvent = false; // đang giữa một sự kiện SSE thì không được chèn ping
        const send = (s) => {
          if (!closed) controller.enqueue(typeof s === 'string' ? enc.encode(s) : s);
        };

        send(': connected\n\n');
        const timer = setInterval(() => {
          if (!midEvent) send(': ping\n\n');
        }, heartbeatMs);
        const deadline = setTimeout(() => upstreamAbort.abort(new Error('proxy-timeout')), timeoutMs);

        try {
          const up = await fetchImpl(`${UPSTREAM}${path}?alt=sse`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
            body,
            signal: upstreamAbort.signal,
          });

          status = up.status;
          if (!up.ok || !up.body) {
            const text = await up.text();
            let json = null;
            try {
              json = JSON.parse(text);
            } catch {
              /* không phải JSON */
            }
            send(
              json?.error
                ? `data: ${JSON.stringify({ error: json.error })}\n\n`
                : errorEvent(up.status || 502, text.slice(0, 500) || `HTTP ${up.status}`, 'UPSTREAM_ERROR'),
            );
          } else {
            // Chỉ chuyển tiếp từng sự kiện SSE hoàn chỉnh, để ping không chen vào giữa.
            const reader = up.body.getReader();
            const dec = new TextDecoder();
            let buf = '';
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              let cut;
              while ((cut = buf.search(/\r?\n\r?\n/)) !== -1) {
                const sep = /\r?\n\r?\n/.exec(buf.slice(cut))[0];
                send(buf.slice(0, cut) + '\n\n');
                buf = buf.slice(cut + sep.length);
              }
              midEvent = buf.length > 0;
            }
            buf += dec.decode();
            if (buf.trim()) send(buf.trimEnd() + '\n\n');
          }
        } catch (e) {
          const timedOut = upstreamAbort.signal.reason?.message === 'proxy-timeout';
          status = timedOut ? 504 : upstreamAbort.signal.aborted ? 'cancelled' : 502;
          send(
            timedOut
              ? errorEvent(504, 'Trạm trung chuyển hết thời gian chờ (gần 5 phút). App sẽ chạy tiếp từ câu cuối.', 'DEADLINE_EXCEEDED')
              : errorEvent(502, `Trạm trung chuyển không gọi được Gemini: ${e?.message || e}`, 'BAD_GATEWAY'),
          );
        } finally {
          clearInterval(timer);
          clearTimeout(deadline);
          finish();
          closed = true;
          controller.close();
        }
      },
      cancel() {
        status = 'cancelled';
        finish();
        upstreamAbort.abort();
      },
    });

    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no',
        'x-trace-id': trace,
      },
    });
  };
}

const handler = createProxy();

export default { fetch: handler };
