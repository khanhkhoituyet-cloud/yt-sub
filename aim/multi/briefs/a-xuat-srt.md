# Phiên A: hàm xuất phụ đề ra file .srt

- **Mục tiêu:** từ danh sách câu của app, tạo nội dung file `.srt` mở được trong trình phát video và đọc được trên điện thoại.
- **Phạm vi:** `src/lib/srt.js`, `test/srt.test.js`.
- **Ngoài phạm vi:** giao diện (`src/App.jsx`), các file khác trong `src/`, thêm thư viện.
- **Input:** `src/lib/segments.js` (cấu trúc một câu: `start`, `end` tính bằng giây, `orig`, `en`, `vi`; hàm `textFor`). Dữ liệu từ model có thể thiếu hoặc sai.
- **Tool:** đọc và sửa file, chạy `npx vitest run test/srt.test.js`.
- **Output:** `export function toSrt(segs, lang)` trả về một chuỗi. `lang` là `'vi'`, `'en'` hoặc `'orig'`. Cách xử lý dữ liệu xấu và câu dài do bạn quyết, ghi vào DECISIONS.
- **Xong khi:** test của bạn chạy qua. Đủ ca bình thường và dữ liệu xấu.
