# Lượt xác nhận: 5 ví dụ có giúp không

**Kết quả: có, đạt mức đã đặt.** Trên 65 mục mới, có 5 ví dụ đúng 98/195, không có ví dụ đúng 43/195. Mức tăng là 28,2 điểm phần trăm, khoảng tin cậy 95% từ 19,0 tới 37,9.

| Cách | Lần 1 | Lần 2 | Lần 3 | Tổng |
| --- | --- | --- | --- | --- |
| Không ví dụ | 29/65 | 10/65 | 4/65 | 43/195 (22%) |
| 5 ví dụ | 38/65 | 28/65 | 32/65 | **98/195 (50%)** |

**Ví dụ giúp ở đâu**

- Chủ yếu ở chỗ cắt cụm từ. Không có ví dụ, model hay chép quá dài, như "ăn hết 9 tô bún bò" thay vì "9 tô bún bò", và mỗi lần chạy một kiểu. Có ví dụ thì cắt đúng 40 tới 49 mục mỗi lần, so với 46, 16 và 9.
- Loại lỗi thì gần như không đổi: hai bên đều đúng 61 tới 64 mục trên 65.

**Cần nói thẳng**

- Tính theo mức cũ thì vẫn chưa đạt: lần kém nhất có ví dụ (28) thua lần tốt nhất không ví dụ (29) một mục.
- Có ví dụ cũng mới đúng một nửa, nên prompt này chưa dùng để tự sửa được. Ở bài trước, viết quy ước thành luật cho kết quả cao hơn (62/72). Cách đó không chạy lại ở đây.
- Các mục, nhãn đều do AI soạn. Người gán nhãn thứ hai cũng là model.

Chấm lại: `node aim/fewshot/confirm/run.mjs`.

## Kế hoạch (commit 2d19a42, bộ câu khoá ở commit 42731e6)

Phần này được commit trước khi có bộ câu mới và trước khi chạy. Đây là lượt cuối cho P02, ra kết quả nào cũng giữ nguyên.

- **Vì sao chạy thêm:** ở [lượt trước](../README.md) có ví dụ được 49/72, không có được 41/72. Hướng đúng nhưng 24 mục quá ít để kết luận.
- **Không đổi:** cùng [prompt.md](../prompt.md), cùng 5 ví dụ, cùng cách chấm một mục (đúng cả loại, đoạn từ, đoạn thay và mức).
- **Bộ câu mới:** một agent không thấy 5 ví dụ và kết quả cũ soạn 80 mục theo [write.md](write.md). Agent thứ hai gán nhãn lại mà không thấy nhãn đầu. Chỉ giữ mục hai bên giống nhau. Không sửa tay mục nào. Cần còn ít nhất 48 mục, tức gấp đôi lượt trước, nếu không thì soạn lại trước khi chạy.
- **Số lần chạy:** mỗi bản 3 lần, Claude Haiku.
- **Mức đạt, cần đủ cả hai:** tăng ít nhất 5 điểm phần trăm, và khoảng tin cậy 95% của mức tăng nằm hẳn trên 0 (lấy mẫu lại 10.000 lần theo từng mục, hạt giống cố định trong [run.mjs](run.mjs)).
- Mức này khác lượt trước (lần kém nhất phải hơn lần tốt nhất), vì so từng mục dùng được hết dữ liệu và không phụ thuộc một lần chạy may rủi. Mức cũ vẫn được báo kèm.

Soạn 80 mục, hai bên gán giống nhau 65 mục.
