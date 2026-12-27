// Model giả chạy trên máy: trả lần lượt các lượt đã viết sẵn theo định dạng Messages API.
// Dùng để thử harness thật (Claude Code) mà không cần đăng nhập và không tốn token.
import { createServer } from 'node:http';

export async function mockModel(turns) {
  let n = 0;
  const seen = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      if (!req.url.startsWith('/v1/messages')) return res.writeHead(404).end();
      const body = JSON.parse(raw || '{}');
      if (req.url.includes('count_tokens')) return res.writeHead(200, { 'content-type': 'application/json' }).end('{"input_tokens":1}');
      // Harness còn gọi model cho việc phụ như đặt tên phiên. Những lần đó không có công cụ.
      const main = body.tools?.length > 0;
      const turn = main ? turns[n++] ?? { text: 'Hết kịch bản.' } : { text: 'ok' };
      if (main) seen.push(body);
      const content = [{ type: 'text', text: turn.text }, ...(turn.tool ? [{ type: 'tool_use', id: `toolu_${n}`, name: turn.tool, input: turn.input }] : [])];
      const message = { id: `msg_${n}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
      const stop = turn.tool ? 'tool_use' : 'end_turn';
      if (!body.stream) return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...message, content, stop_reason: stop }));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      send('message_start', { message });
      content.forEach((b, index) => {
        send('content_block_start', { index, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } });
        send('content_block_delta', { index, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
        send('content_block_stop', { index });
      });
      send('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 1 } });
      send('message_stop', {});
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => server.close() };
}
