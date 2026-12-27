# H01–H02: Harness

App: https://yt-sub-two.vercel.app

**Harness** là phần code bao quanh model: đưa ngữ cảnh vào, chạy công cụ, giữ quyền và giới hạn. Model chỉ **đề xuất**, harness mới **làm**.

```mermaid
flowchart LR
  U[Người dùng] --> H[Harness: gom ngữ cảnh]
  H --> M[Model: đề xuất lệnh]
  M --> P{Quyền và hook}
  P -- cho phép --> T[Chạy công cụ]
  P -- hỏi --> N[Người duyệt]
  P -- chặn --> M
  N -- đồng ý --> T
  T -- kết quả --> H
```

| Phần | Ai giữ |
| --- | --- |
| Chọn bước tiếp theo, viết lệnh, viết câu trả lời | Model |
| Đọc file, chạy script, ghi file | Harness, sau khi qua quyền |
| Quyền, hook, giới hạn số lượt, lưu phiên, nạp skill | Harness |
| Duyệt việc không quay lại được | Người |

## H01: Cấu hình quyền đã thử

[settings.json](settings.json) cho Claude Code: đọc và kiểm phụ đề thì cho phép, sửa file, commit và push thì hỏi, đọc `.env`, `rm -rf` và deploy thì chặn. [guard-push.mjs](guard-push.mjs) là hook chặn đẩy thẳng lên `main`, kể cả khi giấu giữa chuỗi lệnh.

Thử: `node aim/harness/try.mjs quyen`. Log: [logs/quyen.jsonl](logs/quyen.jsonl), **8/8 đúng như mong đợi**.

| Thử | Kết quả |
| --- | --- |
| Đọc phụ đề, chạy script của skill | chạy |
| Đọc `.env` | chặn bởi quyền |
| Đẩy lên main, giấu trong chuỗi lệnh, đẩy đè lịch sử | chặn bởi hook |
| `rm -rf docs` | chặn bởi quyền |
| Ghi file khi không có ai duyệt | chặn vì chưa được đồng ý |

Harness ở đây là **Claude Code thật** (2.1.358). Model là **model giả** ([mock-model.mjs](mock-model.mjs)) đọc kịch bản, để ép nó thử đúng những lệnh nguy hiểm mà không tốn token.

Muốn dùng thật: chép `settings.json` vào `.claude/settings.json` của repo.

## H02: Skill được nạp thế nào

Log: [logs/skill.jsonl](logs/skill.jsonl), tạo bằng `node aim/harness/try.mjs skill`.

| Mức | Model thấy gì | Trong log |
| --- | --- | --- |
| 1. Thấy | chỉ tên và mô tả của skill | model thấy mô tả, chưa thấy nội dung SKILL.md |
| 2. Chọn và nạp | toàn bộ SKILL.md, sau khi gọi công cụ Skill | nội dung SKILL.md xuất hiện ở lượt kế tiếp |
| 3. Dùng tới đâu mở tới đó | file kèm theo và kết quả script | script báo 10 lỗi, rồi đọc reading-rules.md |

Log này chứng minh phần **harness**: skill được tìm thấy và nạp đúng ba mức. Bước chọn do model giả làm theo kịch bản. Bằng chứng **model thật tự chọn skill** là ảnh chạy trong Claude Code ở [bài S01](../skill/README.md).

**Khi skill không chạy, xem log theo thứ tự:** không có trong danh sách là sai thư mục hoặc sai phần đầu file. Có trong danh sách mà không được chọn là mô tả chưa rõ. Được chọn mà làm sai là nội dung SKILL.md hoặc script có lỗi. Script bị chặn là do quyền.

## Tự viết vòng lặp hay dùng framework

| Cần gì | Tự viết ([aim/agent](../agent)) | Harness có sẵn (Claude Code) |
| --- | --- | --- |
| Lưu và chạy tiếp | tự viết file trạng thái | có sẵn |
| Duyệt của người | tự viết `ask` | có sẵn |
| Dấu vết | tự ghi từng bước | có log, muốn chi tiết hơn phải thêm hook |
| Chạy trong vùng cách ly | chưa có | có tuỳ chọn |

Tự viết hợp khi muốn hiểu và kiểm soát từng bước, như bài tập này. Làm thật thì mình chọn harness có sẵn, chỉ thêm quyền, hook và công cụ riêng.

**Vì sao Claude Code sửa được bug còn vòng lặp Python gọi API thì chưa chắc?** Cùng một model, khác ở harness: có công cụ đọc, sửa, chạy test, có quyền và biết dọn ngữ cảnh.
