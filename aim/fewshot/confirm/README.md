# Lượt xác nhận: 5 ví dụ có giúp không

Phần này được commit trước khi có bộ câu mới và trước khi chạy. Đây là lượt cuối cho P02, ra kết quả nào cũng giữ nguyên.

- **Vì sao chạy thêm:** ở [lượt trước](../README.md) có ví dụ được 49/72, không có được 41/72. Hướng đúng nhưng 24 mục quá ít để kết luận.
- **Không đổi:** cùng [prompt.md](../prompt.md), cùng 5 ví dụ, cùng cách chấm một mục (đúng cả loại, đoạn từ, đoạn thay và mức).
- **Bộ câu mới:** một agent không thấy 5 ví dụ và kết quả cũ soạn 80 mục theo [write.md](write.md). Agent thứ hai gán nhãn lại mà không thấy nhãn đầu. Chỉ giữ mục hai bên giống nhau. Không sửa tay mục nào. Cần còn ít nhất 48 mục, tức gấp đôi lượt trước, nếu không thì soạn lại trước khi chạy.
- **Số lần chạy:** mỗi bản 3 lần, Claude Haiku.
- **Mức đạt, cần đủ cả hai:** tăng ít nhất 5 điểm phần trăm, và khoảng tin cậy 95% của mức tăng nằm hẳn trên 0 (lấy mẫu lại 10.000 lần theo từng mục, hạt giống cố định trong [run.mjs](run.mjs)).
- Mức này khác lượt trước (lần kém nhất phải hơn lần tốt nhất), vì so từng mục dùng được hết dữ liệu và không phụ thuộc một lần chạy may rủi. Mức cũ vẫn được báo kèm.
