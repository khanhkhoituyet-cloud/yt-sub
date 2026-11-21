# YT Sub

Phụ đề tiếng Việt / tiếng Anh cho video YouTube, kể cả video không có phụ đề sẵn (Hàn, Nhật, Trung…).
Dùng Gemini API (model `gemini-4-hydrogen`, gói miễn phí) để nghe video, chép lời và dịch.

## Cách hoạt động

- App là trang web tĩnh (React + Vite). Không có server riêng.
- Điện thoại gọi thẳng Gemini API, gửi link YouTube kèm yêu cầu chép lời và dịch. Kết quả được stream về, câu nào xong thì hiện câu đó.
- Video dài hơn 25 phút được chia thành các khoảng 20 phút và gọi lần lượt.
- Gặp giới hạn lượt gọi (429) hoặc lỗi mạng thì app tự chờ và thử lại, tiếp tục từ câu cuối đã có.
- Phụ đề và API key chỉ lưu trong `localStorage` của trình duyệt trên máy đó.

## Bảo mật API key

- Key **không** nằm trong code, repo hay bản build. Bạn tự nhập key trong phần Cài đặt của app.
- Tạo key trong một **project riêng, không bật thanh toán**. Như vậy dù key có bị lộ thì cũng không phát sinh tiền.

## Deploy (Vercel)

1. vercel.com → Add New → Project → import repo này.
2. Framework: Vite (Vercel tự nhận). Không cần biến môi trường.
3. Deploy → mở link trên Safari → Chia sẻ → **Thêm vào MH chính**.
4. Mở app → Cài đặt → dán API key → Lưu.

## Phát triển

```bash
npm install
npm test        # unit test
npm run dev
npm run build
```

## Checklist thử trên iPhone

- [ ] Video Hàn không có phụ đề: phụ đề hiện dần, đổi Việt / Anh / Gốc được
- [ ] Video tiếng Anh: cột Anh giữ nguyên lời gốc, cột Việt là bản dịch
- [ ] Video bị chủ kênh tắt nhúng: app báo lỗi và có link mở trên YouTube
- [ ] Video dài (> 25 phút): chia đoạn, nếu dừng giữa chừng thì bấm "Tiếp tục" chạy tiếp được
- [ ] Video nhiều nhạc nền: phụ đề không hiện lời bài hát
- [ ] Đóng app, mở lại: video cũ nằm trong "Đã xem gần đây", phụ đề còn nguyên
- [ ] Nút Sớm hơn / Trễ hơn chỉnh được độ lệch, chạm một câu trong danh sách thì video tua tới câu đó
