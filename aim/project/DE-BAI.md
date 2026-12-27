# Đề bài: soát phụ đề trước khi đăng

**Ai dùng.** Người làm video ngắn, tự đăng, xuất phụ đề bằng YT Sub. Người dùng đầu tiên là mình.

**Vấn đề.** Phụ đề máy tạo hay bị ba lỗi: câu hiện quá nhanh không đọc kịp, dòng quá dài trên điện thoại, hai câu chồng giờ nhau. Sửa giờ thì máy làm được. Rút gọn câu thì khó hơn, vì cắt sai một chữ "không" là người xem hiểu ngược.

**Kết quả cần có.** Đưa vào một file `.srt`, nhận lại một file mới dễ đọc, kèm danh sách câu đã đổi và câu cần tự sửa. File gốc không bị đụng tới.

**Cách chọn.** Quy trình cố định viết bằng code. Model chỉ rút gọn câu và kiểm nghĩa. Agent chỉ nhận những câu còn sót.

| Cách | Vì sao chọn hoặc không |
| --- | --- |
| Chỉ dùng code | Sửa được giờ và xuống dòng, không rút gọn được câu |
| Để agent làm hết | Làm được, nhưng tốn khoảng 9 lần token trên cùng 6 file |
| Nhiều agent, có điều phối | Đã đo ở phần Orchestrator: tốn khoảng 5 lần mà không tốt hơn một lần gọi |
| **Quy trình cố định, agent dự phòng** | Các bước luôn giống nhau nên code điều khiển được. Đây là cách đơn giản nhất mà đủ |

**Thế nào là đạt.** Không còn lỗi nào mà không được báo, không mất câu, không đổi số, giữ các ý quan trọng, không ghi gì khi chưa được duyệt.

**Không làm.** Không dịch, không tạo phụ đề từ video, không tự đăng.
