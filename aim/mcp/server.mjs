// T02: MCP server cho thư viện phụ đề, chạy qua stdio.
// Biến môi trường: SUBTITLES_DIR, SUBTITLES_TOKEN, SUBTITLES_GRANTS (xem README).
import { fileURLToPath } from 'node:url';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { LIMITS } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { scopesFor } from './auth.mjs';
import { Library, ToolError } from './library.mjs';
import { TOOLS } from './tools.mjs';

export function createServer(library, scopes, audit = () => {}) {
  const server = new McpServer({ name: 'yt-sub-subtitles', version: '1.0.0' });

  // Tools: việc model tự quyết định gọi.
  for (const tool of TOOLS) {
    server.registerTool(tool.name, { description: tool.description, inputSchema: tool.input, annotations: tool.annotations }, async (args) => {
      const allowed = scopes.includes(tool.scope);
      if (!tool.annotations.readOnlyHint) audit({ tool: tool.name, file: args.file, scope: tool.scope, allowed });
      const fail = (text) => ({ isError: true, content: [{ type: 'text', text }] });
      if (!allowed) return fail(`Permission denied: ${tool.name} needs the scope ${tool.scope}, and this connection has ${scopes.join(', ')}. Do not retry. Tell the user that this connection cannot do it.`);
      try {
        return { content: [{ type: 'text', text: JSON.stringify(tool.run(library, args)) }] };
      } catch (e) {
        if (e instanceof ToolError) return fail(e.message);
        audit({ tool: tool.name, error: e.message });
        return fail(`${tool.name} failed inside the server. Tell the user, and do not retry.`);
      }
    });
  }

  // Resources: dữ liệu để ứng dụng đưa vào ngữ cảnh, không có tác dụng phụ.
  server.registerResource('reading-rules', 'subtitles://rules', { title: 'Reading rules', mimeType: 'application/json' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(LIMITS) }] }));
  server.registerResource('subtitle-file',
    new ResourceTemplate('subtitles://file/{name}', {
      list: async () => ({ resources: library.files().map((f) => ({ uri: `subtitles://file/${encodeURIComponent(f)}`, name: f, mimeType: 'application/x-subrip' })) }),
    }),
    { title: 'Subtitle file', mimeType: 'application/x-subrip' },
    async (uri, { name }) => ({ contents: [{ uri: uri.href, mimeType: 'application/x-subrip', text: library.read(decodeURIComponent(name)) }] }));

  // Prompts: mẫu việc do người dùng chọn.
  server.registerPrompt('review_subtitle', {
    title: 'Review a subtitle file',
    description: 'Check one file and explain its problems in plain words',
    argsSchema: z.object({ file: z.string() }),
  }, ({ file }) => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Check ${file} with check_subtitle. Explain in plain words what a viewer would notice, worst problem first. Do not change the file.` } }],
  }));

  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // stdout dành cho JSON-RPC, nên log đi ra stderr.
  const audit = (entry) => console.error(JSON.stringify({ audit: entry }));
  try {
    const library = new Library(process.env.SUBTITLES_DIR ?? fileURLToPath(new URL('./library', import.meta.url)));
    const scopes = scopesFor(process.env);
    serveStdio(() => createServer(library, scopes, audit));
  } catch (e) {
    console.error(`ERROR ${e.message}`);
    process.exit(1);
  }
}
