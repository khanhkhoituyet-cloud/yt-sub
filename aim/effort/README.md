# Chọn mức effort cho từng loại việc

App gốc: https://yt-sub-two.vercel.app (bài thử nằm trong repo, chưa đưa vào app).

**Kết quả: cả hai loại việc đều chọn low.** Mức cao hơn tốn thêm token và thời gian, mà điểm chênh không vượt độ dao động giữa các lần chạy.

## Kế hoạch, viết trước khi chạy

- Hai loại việc: phân loại báo lỗi (57 báo cáo, prompt v1 của P02) và rút gọn phụ đề (13 câu khó của Mock project).
- Ba mức effort: low, medium, high. Mỗi mức 3 lần chạy, cùng một prompt.
- Chọn mức thấp nhất có điểm trung bình không thua mức tốt nhất quá độ dao động giữa các lần chạy.
- Prompt, nhãn và cách chấm không đổi sau khi chạy.

## Kết quả

Chấm lại bằng `node aim/effort/run.mjs`.

| Phân loại báo lỗi | Từng lần (trên 57) | Trung bình | Token | Giây |
| --- | --- | --- | --- | --- |
| **low** | 51, 50, 52 | 51,0 | 47.641 | 35,6 |
| medium | 54, 53, 47 | 51,3 | 51.913 | 50,6 |
| high | 51, 54, 51 | 52,0 | 56.802 | 66,3 |

| Rút gọn phụ đề | Từng lần (trên 13) | Trung bình | Token | Giây |
| --- | --- | --- | --- | --- |
| **low** | 10, 13, 12 | 11,7 | 43.441 | 30,5 |
| medium | 10, 10, 12 | 10,7 | 44.987 | 36,8 |
| high | 12, 12, 12 | 12,0 | 50.385 | 53,1 |

## Quyết định

| Việc | Effort | Lý do |
| --- | --- | --- |
| Phân loại báo lỗi | low | Kém high 1 câu trên 57, trong khi các lần chạy lệch nhau tới 7 câu. Nhanh gần gấp đôi |
| Rút gọn phụ đề | low | Kém high 0,3 câu trên 13, các lần chạy lệch nhau tới 3 câu. Code kiểm lại và gửi trả câu chưa đạt, nên lỗi lẻ được sửa ở lượt sau. Đã đặt trong `aim/project/soat.mjs` |
| Kiểm nghĩa, agent, hỏi đáp tài liệu | mặc định | Chưa đo nên chưa đổi |

Riêng việc rút gọn, high cho kết quả đều hơn (12, 12, 12). Nếu bỏ lượt sửa lại thì nên cân nhắc high.

**Khi nào bắt model viết suy luận trong thẻ `<thinking>` và `<answer>`:** không dùng cho hai việc này. Người đọc lại chỉ cần câu trích làm bằng chứng (`evidence`) hoặc câu trước và sau, và code kiểm được cả hai. Chỉ dùng thẻ suy luận khi cần lưu lại lý do để người khác kiểm, ví dụ từ chối một yêu cầu của khách.

## Giới hạn

- Mỗi mức chỉ 3 lần chạy. Kết quả chỉ nói là chưa thấy khác biệt, không chứng minh các mức ngang nhau.
- Chạy bằng Claude Haiku trong phiên subagent của Claude Code. Token và giây gồm cả phần khởi động của phiên, nên phần chênh thật giữa các mức lớn hơn tỉ lệ trong bảng.
- Chưa thử xhigh và max.
- Báo cáo, nhãn và phụ đề do AI soạn. Bộ 57 báo cáo đã dùng ở P02, nhưng prompt không sửa theo nó.
- Chấm rút gọn bằng từ khoá nên có câu đúng ý vẫn bị trừ, ví dụ "Mưa to thì cấm qua suối".
