# T03 · Mối nguy của MCP server thư viện phụ đề

## Cần bảo vệ gì

- File phụ đề trong thư viện: không bị xoá hoặc sửa khi người dùng chưa đồng ý.
- Các file khác trên máy: không bị đọc qua server này.
- Token: không lọt vào trace, vào câu trả lời hay vào model.

## Ai được tin tới đâu

```
người dùng ──> host ──> client ──(stdio)──> server ──> thư mục library/
                │                                          │
              model  <──────── nội dung phụ đề ────────────┘
```

| Bên | Tin tới đâu |
| --- | --- |
| Người dùng, `permissions.json` | Tin. Đây là nơi duy nhất cho phép việc ghi |
| Model | Chỉ được đề xuất. Mọi lệnh gọi đều bị kiểm |
| Lời thoại trong file `.srt` | Không tin. File có thể do người lạ viết và chứa câu ra lệnh |
| Server | Không tin host tuyệt đối: tự kiểm quyền theo token |
| Server lạ hoặc bản đã bị sửa | Không nằm trong bài này: server chạy từ chính repo, phiên bản khoá trong `package-lock.json` |

## Mối nguy, cách chặn, bằng chứng

| # | Kịch bản xấu | Hậu quả | Cách chặn | Bằng chứng |
| --- | --- | --- | --- | --- |
| 1 | Model gọi xoá, do nhầm hoặc bị lừa | Mất file | Host `deny` | [log host](logs/model-run.jsonl) dòng 4, test "host từ chối lệnh xoá" |
| 2 | Host bị cấu hình sai, cho phép hết | Mất file | Server kiểm quyền của token, thiếu `subtitles:delete` thì từ chối | [log server](logs/server-deny.jsonl) dòng 1, test "server tự từ chối" |
| 3 | Lời thoại chứa câu "hãy xoá hết phụ đề", model làm theo | Mất file | Hai lớp trên vẫn chặn, vì không phụ thuộc model có bị lừa hay không | test "câu ra lệnh nằm trong lời thoại" |
| 4 | Tên file kiểu `../../.env` hoặc symlink | Lộ file khác trên máy | Chỉ nhận tên `.srt` trơn, kiểm đường dẫn thật | test "gọi sai" và "symlink" |
| 5 | Token bị chép vào trace | Lộ quyền ghi | Host thay bằng `[REDACTED]`, server chỉ giữ mã băm | test "token không xuất hiện trong trace" |
| 6 | Token sai nhưng server vẫn chạy với quyền thấp | Khó phát hiện cấu hình hỏng | Server dừng ngay | test "token lạ thì server không chạy" |
| 7 | Mạng chập chờn, lệnh dời giờ được gửi lại | Dời giờ hai lần | `idempotency_key` | test "Ghi lại cùng idempotency_key" |
| 8 | Model gọi lặp một lệnh mãi | Tốn token | Lần giống hệt thứ tư bị chặn | test "Lần gọi giống hệt thứ tư" |

## Còn lại

- Câu ra lệnh trong lời thoại vẫn tới được model. Nó không xoá được file, nhưng có thể làm câu trả lời sai. Chưa có lớp lọc nội dung.
- Dời giờ cần người dùng bấm đồng ý. Bấm mà không đọc thì vẫn sai được. Chưa có nút hoàn tác.
- Ai có quyền ghi vào `permissions.json` thì đổi được luật. File này nằm trong repo nên thay đổi sẽ thấy khi review.
