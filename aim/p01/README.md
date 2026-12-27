# P01 · Instruction & context design

Prompt dịch các dòng phụ đề của YT Sub sang tiếng Anh và tiếng Việt, trả về JSON kiểm được bằng code.

Bài tập dựa trên app [YT Sub](https://yt-sub-two.vercel.app). Phần trong thư mục này nằm ở repo, chưa được đưa vào app đang chạy.

**Kết quả: 5/5 output mẫu đúng schema** (`node aim/p01/run.mjs check`).

| File | Nội dung |
| --- | --- |
| [prompt.v1.md](prompt.v1.md) | Prompt: phần SYSTEM (vai trò, chỉ dẫn, ràng buộc, ví dụ, định dạng) và phần USER (bối cảnh, dữ liệu), mỗi phần một thẻ XML |
| [schema.json](schema.json) | JSON Schema của output |
| [validate.mjs](validate.mjs) | Kiểm schema, rồi kiểm các luật schema không diễn tả được: đủ dòng, đúng thứ tự, trạng thái khớp bản dịch |
| [prompt.mjs](prompt.mjs) | Đọc prompt theo phiên bản, điền biến (thiếu biến thì báo lỗi), escape dữ liệu |
| [cases/](cases) | 5 đoạn phụ đề tự viết để thử: Hàn, Nhật, Anh, Việt, Trung |
| [outputs/](outputs) | 5 output tương ứng, giữ nguyên như model trả về |

## Đối chiếu phần tự kiểm

- **Tách system prompt, chỉ dẫn, dữ liệu, ví dụ bằng thẻ XML:** `<role>`, `<instructions>`, `<constraints>`, `<examples>`, `<output_format>` nằm trong system prompt; `<context>` và `<subtitle_lines>` nằm trong lượt user.
- **Chỉ dẫn cụ thể, kiểm được, có lý do:** 8 ràng buộc, cái nào cũng có `Reason`. Validator kiểm bằng code các ràng buộc 1, 3, 6 và phần định dạng của 7, 8. Ràng buộc 2, 4, 5 và chất lượng bản dịch phải đọc bằng mắt.

## Output được tạo thế nào

5 output do Claude Haiku tạo ngày 27/12/2026. Mỗi ca chạy một lần trong một phiên subagent riêng của Claude Code, không sửa lại. Subagent có system prompt riêng của Claude Code và nhận cả prompt này trong một file, nên điều kiện chạy khác với gọi API trực tiếp.

App YT Sub đang dùng Gemini. Prompt này chưa chạy trên Gemini và chưa gắn vào app. Để chạy:

```bash
GEMINI_API_KEY=... node aim/p01/run.mjs gemini
```

## Giới hạn đã biết

- 5 ca là quá ít để kết luận tỉ lệ đúng schema. P02 cần bộ đánh giá lớn hơn và tập holdout.
- Đúng schema chưa chắc dịch đúng. Ca 04, dòng 4: "khách **toàn** là bạn bè" bị dịch thành "**Most** of our customers".
- Chưa thử prompt injection, phần này thuộc P03.
