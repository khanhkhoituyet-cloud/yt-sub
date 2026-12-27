# Phiên C: test cho các hàm thời gian và danh sách câu

- **Mục tiêu:** bắt được lỗi khi ai đó sửa sai `src/lib/time.js`, `src/lib/segments.js` hoặc `src/lib/parse.js`.
- **Phạm vi:** `test/lib-edge.test.js`.
- **Ngoài phạm vi:** sửa code trong `src/`. Thấy lỗi thì ghi vào OPEN, không tự sửa.
- **Input:** ba file trên và `test/lib.test.js` (để không viết trùng).
- **Tool:** đọc file, chạy `npx vitest run test/lib-edge.test.js`.
- **Output:** file test, mỗi test có tên nói rõ điều đang kiểm. Ưu tiên giá trị ở biên.
- **Xong khi:** test chạy qua trên code hiện tại.
