# Vận hành YT Sub

**Người phụ trách:** DK Stinson (`khanhkhoituyet-cloud`). Kênh nhận góp ý: [Issues](https://github.com/khanhkhoituyet-cloud/yt-sub/issues), có link **Báo lỗi hoặc góp ý** ở màn hình đầu của app.

## Mức cần giữ

Đây là mức tự đặt để biết khi nào cần xem lại, không phải cam kết với người dùng.

| Đo gì | Mức | Xem ở đâu |
| --- | --- | --- |
| Lượt có `status` 200 | từ 95%, không tính 429 | Vercel → Project → Logs, tìm `"event":"relay"` |
| Thời gian một lượt (`ms`) | dưới 280.000 | cùng chỗ |
| Trạm còn sống | trả `{"ok":true}` | `/api/g/health` |
| Tiền | 0 đồng | key không bật thanh toán, Vercel gói miễn phí |

Mỗi lượt có một dòng log: mã lượt (`trace`), model, trạng thái, thời gian. Không có key, link video hay phụ đề. Mã lượt cũng nằm trong header `x-trace-id` của câu trả lời.

## Khi có sự cố

| Dấu hiệu | Việc cần làm |
| --- | --- |
| Nhiều 429 | Hết lượt miễn phí của key. Người dùng chờ, không phải lỗi app. |
| Nhiều 502 hoặc 504, Google vẫn chạy | Tắt trạm (mục dưới), xem log. |
| Nhiều 503 | Gemini quá tải. App tự chuyển sang model dự phòng. |
| Nhiều 404 | Google đã đổi hoặc bỏ model. Đổi `DEFAULT_MODEL` trong `src/lib/gemini.js`, chạy test, mở PR. |
| Lỗi ngay sau một lần deploy | Quay lại bản cũ. |

### Quay lại bản cũ

Vercel → Project → Deployments → chọn bản chạy tốt gần nhất → **Promote to Production** (hoặc **Instant Rollback**). Sau đó mở app, tạo thử một video ngắn. Sửa code trên nhánh riêng, không sửa gấp trên `main`.

### Tắt trạm trung chuyển

1. Vercel → Project → Settings → Environment Variables → thêm `RELAY_OFF` = `1`.
2. Deployments → bản mới nhất → **Redeploy**. Biến môi trường chỉ có tác dụng sau khi deploy lại.
3. Mở `/api/g/health`, phải thấy `{"ok":false}`.

Lượt mới sẽ gọi thẳng Google. Lượt đang chạy dở sẽ báo lỗi, người dùng bấm **Dừng** rồi **Tiếp tục**. Khi gọi thẳng, video dài trên iPhone có thể bị Safari ngắt giữa chừng. Xoá biến rồi deploy lại để bật lên.

## Phiên bản model

Tên model ghi cố định trong `src/lib/gemini.js`: chính `gemini-4-hydrogen`, dự phòng `gemini-3.8-flash`. Đổi model là đổi code: chạy test, thử checklist trong README, rồi mới deploy.

## Bảo mật

- Key do người dùng tự nhập, chỉ lưu trên máy họ và đi qua trạm khi gọi. Repo và Vercel không giữ key nào.
- Trạm chỉ nhận đúng một loại đường dẫn của Gemini và bắt buộc có key.
- Trạm chưa giới hạn số lượt theo người gọi. Ai biết địa chỉ cũng gọi được bằng key của họ, tốn băng thông Vercel. Thấy lượt lạ tăng nhiều thì tắt trạm.
