# Hướng dẫn dùng YT Sub

YT Sub tạo phụ đề Việt và Anh cho video YouTube, kể cả video chưa có phụ đề.

## Chuẩn bị

1. Một **Gemini API key**, lấy ở aistudio.google.com/apikey.
2. Nên tạo key trong một project riêng và **không bật thanh toán**, để key lỡ bị lộ cũng không phát sinh tiền.
3. Video phải **công khai**. Video riêng tư không chạy được.
4. Mở link app trên Safari.

## Các bước

1. Chạm **Cài đặt** → dán key vào ô **Gemini API key** → **Lưu**.
2. Dán link YouTube vào ô "Dán link YouTube vào đây" (chạm **Dán** nếu cần) → **Mở video**.
3. Khi nút **Tạo phụ đề** hiện (chưa thì đang hiện "Đang tải video…") thì chạm **Tạo phụ đề**.
4. Câu nào xong sẽ hiện trước. Chạm **Xem danh sách câu** để xem cả danh sách; chạm một câu để video tua tới đó.
5. Đổi ngôn ngữ bằng **Việt / Anh / Gốc**. Lệch thì chạm **Sớm hơn** hoặc **Trễ hơn** (mỗi lần 0,5 giây).
6. Xem toàn màn hình: chạm **Xem toàn màn hình (có phụ đề)**. Trong chế độ này có nút đổi ngôn ngữ và nút ✕ để thoát.

## Khi video dài hoặc app dừng giữa chừng

- Video trên 12 phút được chia thành đoạn 10 phút. Nếu đang **Tạm dừng**, chạm **Tiếp tục** để làm tiếp phần còn thiếu.
- Muốn làm lại từ đầu: chạm **Tạo lại** và xác nhận (tốn thêm lượt Gemini).
- Chạm **Dừng** để dừng việc đang chạy.
- Video đã mở nằm trong **Đã xem gần đây**. Nút **Xoá** bỏ video khỏi danh sách.

## Lỗi hay gặp

| Thông báo | Cách xử lý |
| --- | --- |
| Link chưa đúng. Dán link YouTube dạng youtube.com/watch?v=… hoặc youtu.be/… | Sửa link cho đúng dạng. |
| Video không tồn tại hoặc đã bị xoá / để riêng tư. | Kiểm tra link, hoặc video không còn công khai. |
| Chủ video đã tắt phát trên trang khác, nên không xem được trong app. | Mở video trên YouTube. Không có cách nào khác trong app. |
| API key không hợp lệ hoặc chưa có quyền. | Dán lại key trong **Cài đặt**. |
| Gemini đang giới hạn lượt gọi. Đợi vài phút rồi bấm Tiếp tục. | Đợi rồi chạm **Tiếp tục**. |
| Đã hết lượt miễn phí trong ngày của model này. | Đợi đến khoảng 15h chiều (giờ VN), hoặc điền **Model dự phòng** trong **Cài đặt**. |
| Cả model chính và model dự phòng đều đã hết lượt miễn phí hôm nay. | Đợi ngày mai. Phụ đề đã có vẫn được giữ. |
| Không tìm thấy model hoặc video. | Kiểm tra tên model trong **Cài đặt**, rồi kiểm tra video có công khai không. |
| Gemini từ chối yêu cầu (video riêng tư, quá dài, hoặc không hỗ trợ). | Thử video khác. |
| Không kết nối được tới Gemini. Kiểm tra mạng rồi bấm Tiếp tục. | Kiểm tra mạng, rồi chạm **Tiếp tục**. |
| Máy chủ Gemini đang lỗi. Bấm Tiếp tục để thử lại. | Chạm **Tiếp tục** sau ít phút. |
| Gemini báo lỗi, tự thử lại sau ~ | Không cần làm gì. App tự thử lại. |
