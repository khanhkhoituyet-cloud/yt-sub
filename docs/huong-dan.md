# Hướng dẫn dùng YT Sub

YT Sub tạo phụ đề tiếng Việt và tiếng Anh cho video YouTube, kể cả video nói tiếng Hàn, Nhật, Trung. Trang này giúp bạn tạo phụ đề lần đầu và tự xử lý khi gặp lỗi.

## Chuẩn bị

1. **API key Gemini:** vào aistudio.google.com/apikey và tạo key. Nên tạo trong một project riêng, không bật thanh toán, để nếu key bị lộ cũng không phát sinh tiền.
2. **Link video:** video phải công khai. Video riêng tư, đã bị xoá, hoặc chủ video đã tắt phát trên trang khác thì app không tạo được phụ đề.
3. **Mở app** bằng link bạn được cung cấp.

## Các bước

1. Lần đầu mở app, màn hình **Cài đặt** tự hiện. Dán key vào ô "Dán key từ Google AI Studio", rồi bấm **Lưu**. Key được lưu trên máy này.
2. Dán link YouTube vào ô "Dán link YouTube vào đây". Bấm **Dán** để lấy link từ bộ nhớ tạm, hoặc tự dán rồi bấm **Mở video**.
3. Khi nút hiện **Tạo phụ đề** (không còn "Đang tải video…"), bấm **Tạo phụ đề**. Chờ vài phút: câu nào xong sẽ hiện trước.
4. Đổi ngôn ngữ phụ đề bằng **Việt**, **Anh**, **Gốc**. Phụ đề chạy trước tiếng thì bấm **Trễ hơn**, chạy sau tiếng thì bấm **Sớm hơn** (mỗi lần 0,5 giây).
5. Trong **Xem danh sách câu**, chạm một câu để video tua tới câu đó. Bấm **Xem toàn màn hình (có phụ đề)** để xem toàn màn hình.
6. Muốn dừng giữa chừng, bấm **Dừng**. Khi quay lại, bấm **Tiếp tục** để làm tiếp phần còn thiếu. Bấm **Tạo lại** nếu muốn làm từ đầu; app sẽ hỏi xác nhận vì việc này tốn thêm lượt Gemini.
7. Video đã mở nằm trong **Đã xem gần đây** ở màn hình đầu. Phụ đề được lưu trên máy, mở lại không tốn thêm lượt. Bấm ✕ bên cạnh để xoá.
8. Muốn giữ phụ đề ra file, chọn ngôn ngữ rồi bấm **Tải phụ đề .srt**. Trên iPhone, chọn **Lưu vào Tệp**.

Ghi chú: video dài hơn 12 phút được chia thành các đoạn 10 phút, dòng trạng thái hiện "xong x/y phần". Trong lúc đang dịch, giữ app mở để tránh việc dịch bị gián đoạn; app giữ màn hình sáng khi còn việc đang chạy.

## Bảng lỗi hay gặp và cách xử lý

Mỗi lỗi có kèm dòng "(Chi tiết từ Gemini — …)". Khi cần hỗ trợ, gửi kèm dòng đó.

| Câu báo trên app | Cách xử lý |
|---|---|
| Link chưa đúng. Dán link YouTube dạng youtube.com/watch?v=… hoặc youtu.be/… | Copy lại link video từ YouTube rồi dán lại. |
| Không đọc được bộ nhớ tạm. Bạn chạm giữ ô nhập rồi chọn Dán nhé. | Chạm giữ ô nhập, chọn Dán. |
| API key không hợp lệ hoặc chưa có quyền. Kiểm tra lại key trong phần Cài đặt. | Vào **Cài đặt**, dán lại key, bấm **Lưu**. |
| Gemini không mở được video này. Có thể video đang để riêng tư hoặc không công khai, mà Gemini chỉ đọc được video công khai. Nếu video đã công khai thì kiểm tra lại key trong phần Cài đặt. | Chuyển video sang Công khai hoặc thử video khác. Video đã công khai mà vẫn lỗi thì dán lại key. |
| Gemini đang giới hạn lượt gọi. Đợi vài phút rồi bấm Tiếp tục. | Đợi vài phút, bấm **Tiếp tục**. Trong lúc chờ, app tự thử lại. |
| Đã hết lượt miễn phí trong ngày của model này. Lượt mới có lại lúc khoảng 15h chiều (giờ VN). | Chờ tới chiều rồi bấm **Tiếp tục**. |
| Cả model chính và model dự phòng đều đã hết lượt miễn phí hôm nay. Phụ đề đã có vẫn được giữ. | Chờ đến ngày hôm sau. Phụ đề đã có vẫn xem được. |
| Không tìm thấy model hoặc video. Kiểm tra tên model trong Cài đặt; video phải là video công khai. | Mở **Cài đặt**, để trống ô Model, bấm **Lưu**. Kiểm tra video có công khai không. |
| Gemini từ chối yêu cầu (video riêng tư, quá dài, hoặc không hỗ trợ). | Thử video khác, công khai và ngắn hơn. |
| Không kết nối được tới Gemini. Kiểm tra mạng rồi bấm Tiếp tục. | Kiểm tra mạng, bấm **Tiếp tục**. |
| Máy chủ Gemini đang lỗi. Bấm Tiếp tục để thử lại. | Đợi một lúc, bấm **Tiếp tục**. |
| Video không tồn tại hoặc đã bị xoá / để riêng tư. | Kiểm tra lại link video. |
| Chủ video đã tắt phát trên trang khác, nên không xem được trong app. Bạn vẫn có thể mở trên YouTube. | Không tạo được phụ đề. Bấm **Mở trên YouTube** để xem trên YouTube. |
