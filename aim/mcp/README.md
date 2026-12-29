# T01 – T03 · MCP server thư viện phụ đề

Agent tra, kiểm và chỉnh giờ file phụ đề `.srt` qua một MCP server nhỏ. Việc xoá bị chặn ở cả host lẫn server.

Bài tập dựa trên app [YT Sub](https://yt-sub-two.vercel.app). Phần trong thư mục này nằm ở repo, chưa được đưa vào app đang chạy.

| Checkpoint | Bằng chứng |
| --- | --- |
| T01 | [tools.mjs](tools.mjs), [log một lần chạy](logs/model-run.jsonl): dòng 1 trả lỗi, dòng 2 gọi đúng |
| T02 | [server.mjs](server.mjs), [ảnh MCP Inspector gọi được server](evidence/t02-inspector.png) |
| T03 | [permissions.json](permissions.json), log bị từ chối [ở host](logs/model-run.jsonl) (dòng 4) và [ở server](logs/server-deny.jsonl) (dòng 1) |
| Qua module | [Độ chính xác chọn tool](#độ-chính-xác-chọn-tool), [test từ chối và test token](test/mcp.test.mjs) |

## Chạy thử

Cần Node.js 20 trở lên.

```bash
cd aim/mcp && npm install
npm test                                     # 16 test
npx @modelcontextprotocol/inspector --protocol-era auto node server.mjs   # mở giao diện để gọi tool
```

Dùng trong Claude Code, chạy ở thư mục gốc của repo: `claude mcp add yt-sub-subtitles -- node aim/mcp/server.mjs`.

## T01: định nghĩa tool

| Tool | Việc | Quyền cần |
| --- | --- | --- |
| `list_subtitles` | Xem có file nào | `subtitles:read` |
| `search_subtitles` | Tìm câu đã nói và thời điểm | `subtitles:read` |
| `check_subtitle` | Tìm lỗi khó đọc | `subtitles:read` |
| `shift_subtitle` | Dời cả file sớm hoặc trễ | `subtitles:write` |
| `delete_subtitle` | Xoá file | `subtitles:delete` |

- Mỗi mô tả nói tool làm gì, dùng khi nào và không làm được gì.
- Input có kiểu chặt, trường nào cũng bắt buộc, không nhận trường lạ. `claudeTools()` trong [host.mjs](host.mjs) xuất ra dạng `strict: true` với `tool_choice: auto`.
- Kết quả dài được chia trang 10 dòng và trả tên file, số câu, thời điểm đọc được.
- Tool ghi cần `idempotency_key`, nên thử lại không dời giờ hai lần.
- Lỗi trả về là `is_error` và chỉ cách sửa. Trong log, model gọi `cokking.srt`, nhận danh sách file có thật, rồi tự gọi lại `cooking.srt`.
- Nhiều tool_use trong một lượt được trả lời trong một message, đúng id. Một lỗi không làm mất kết quả khác.

## T02: host, client, server

| Vai trò | Ở đây là | Làm gì |
| --- | --- | --- |
| Host | [host.mjs](host.mjs), Claude Code hoặc MCP Inspector | Giữ model, quyền, trace. Quyết định có chạy lệnh gọi không |
| Client | `Client` trong host | Giữ một kết nối tới một server, nói JSON-RPC |
| Server | [server.mjs](server.mjs) | Đưa ra khả năng và tự kiểm quyền |

| Primitive | Ai quyết định dùng | Trong server này |
| --- | --- | --- |
| Tools | Model | 5 tool ở trên |
| Resources | Ứng dụng | Luật đọc `subtitles://rules`, nội dung file `subtitles://file/{name}` |
| Prompts | Người dùng | `review_subtitle` |

**stdio hay Streamable HTTP?** stdio khi server chạy cùng máy, phục vụ một người: host tự bật server như một tiến trình con, không mở cổng mạng, token đi qua biến môi trường. Streamable HTTP khi server ở xa hoặc phục vụ nhiều người: cần OAuth 2.1, và server phải kiểm token được cấp đúng cho mình. Server này đọc file trên máy của một người nên dùng stdio.

## T03: quyền

Có hai lớp, và model không quyết định lớp nào:

1. **Host** đọc [permissions.json](permissions.json): đọc thì `allow`, dời giờ thì `ask`, xoá thì `deny`. Tool lạ thì phải hỏi, `deny` luôn thắng. Không có ai trả lời thì coi là không đồng ý.
2. **Server** tự kiểm quyền gắn với token. Không có token thì chỉ được đọc.

| Rủi ro | Cách chặn | Test |
| --- | --- | --- |
| Model bị lừa xoá file | Host `deny`. Nếu host cấu hình sai thì server vẫn từ chối | Hai test T03 đầu |
| Đọc file ngoài thư viện | Chỉ nhận tên file, không nhận đường dẫn, kiểm cả symlink | T01 symlink, T02 resource |
| Lộ token trong trace | Host thay token bằng `[REDACTED]`, kể cả khi token nằm trong input. Server chỉ giữ mã băm | Test token |
| Token sai bị hạ quyền âm thầm | Server dừng | Test token lạ |
| Model gọi lặp mãi | Lần gọi giống hệt thứ tư bị chặn | Test lặp |
| Lệnh độc nằm trong lời thoại | Lệnh vẫn phải qua hai lớp quyền. Chưa có lớp lọc nội dung | Test câu ra lệnh trong lời thoại |

Bản đầy đủ, gồm ai được tin tới đâu và phần còn lại chưa chặn: [THREAT-MODEL.md](THREAT-MODEL.md).

Nếu dùng Claude Code làm host, luật tương đương trong `.claude/settings.json`:

```json
{
  "permissions": {
    "allow": ["mcp__yt-sub-subtitles__list_subtitles", "mcp__yt-sub-subtitles__search_subtitles", "mcp__yt-sub-subtitles__check_subtitle"],
    "ask": ["mcp__yt-sub-subtitles__shift_subtitle"],
    "deny": ["mcp__yt-sub-subtitles__delete_subtitle"]
  }
}
```

## Độ chính xác chọn tool

[24 yêu cầu có nhãn](eval/cases.json), gồm 4 câu không cần tool và 2 câu cần gọi hai tool. Bộ câu hỏi được commit trước khi chạy. Chấm lại: `node eval/run.mjs`.

| Lần chạy | Đúng tool | Input hợp lệ | Đúng cả tool và tham số |
| --- | --- | --- | --- |
| 1 | 24/24 | 22/22 | 23/24 |
| 2 | 24/24 | 22/22 | 24/24 |
| 3 | 24/24 | 22/22 | 24/24 |

Tổng cộng 71/72. Câu bị tính sai là câu 22: model tìm "gram" thay vì "thịt heo", vẫn ra đúng câu cần tìm. Trang AIM không ghi ngưỡng của team.

## Giới hạn

- Các lần chạy dùng Claude Haiku trong phiên subagent của Claude Code, ngày 27/12/2026. Yêu cầu và nhãn được tạo bằng Claude.
- Phần đo độ chính xác gửi cả 24 yêu cầu trong một prompt và chỉ lấy bước đầu tiên. `strict` và `tool_choice` mới được kiểm bằng test, chưa gửi tới API thật. Có sẵn lệnh để thử khi có key: `node live.mjs` (vài request ngắn, ghi ra `logs/live-api.jsonl`).
- Yêu cầu khá rõ ràng và chỉ có 5 tool, nên con số này có thể cao hơn thực tế.
- [logs/server-deny.jsonl](logs/server-deny.jsonl) được tạo bằng tool_use viết sẵn, với host mở quyền xoá, để thấy server tự từ chối.
- Ảnh Inspector được chụp bằng trình duyệt tự động trên máy Linux.
