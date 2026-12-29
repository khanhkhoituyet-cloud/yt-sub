# YT Sub

Phụ đề tiếng Việt / tiếng Anh cho video YouTube, kể cả video không có phụ đề sẵn (Hàn, Nhật, Trung…).
Dùng Gemini API (model `gemini-4-hydrogen`, gói miễn phí) để nghe video, chép lời và dịch.

## Cách hoạt động

- App là trang web React + Vite, kèm một function nhỏ `api/gemini.js` trên Vercel.
- Điện thoại gửi link YouTube kèm yêu cầu chép lời và dịch tới Gemini, qua function đó. Kết quả được stream về, câu nào xong thì hiện câu đó.
- Function chỉ chuyển tiếp dữ liệu và chèn dòng `: ping` mỗi 8 giây, vì Safari trên iPhone tự cắt request nếu ~60 giây không nhận được gì. Function không lưu key, link hay phụ đề, chỉ ghi mỗi lượt một dòng log gồm mã lượt, model, trạng thái và thời gian. Nếu không có function (ví dụ chạy local), app gọi thẳng Google.
- Video dài hơn 12 phút được chia thành các đoạn 10 phút và gọi lần lượt.
- Gặp giới hạn lượt gọi (429) hoặc lỗi mạng thì app tự chờ và thử lại, tiếp tục từ câu cuối đã có.
- Tải phụ đề đang xem ra file `.srt` bằng nút **Tải phụ đề .srt**.
- Phụ đề và API key chỉ lưu trong `localStorage` của trình duyệt trên máy đó.

## Bảo mật API key

- Key **không** nằm trong code, repo hay bản build. Bạn tự nhập key trong phần Cài đặt của app. Mỗi lần gọi, key đi kèm request qua function của bạn trên Vercel rồi tới Google, không bị lưu lại.
- Tạo key trong một **project riêng, không bật thanh toán**. Như vậy dù key có bị lộ thì cũng không phát sinh tiền.

## Deploy (Vercel)

1. vercel.com → Add New → Project → import repo này.
2. Framework: Vite (Vercel tự nhận). Không cần biến môi trường. `vercel.json` đã cấu hình đường dẫn `/api/g/*` cho function.
3. Deploy → mở link trên Safari → Chia sẻ → **Thêm vào MH chính**.
4. Mở app → Cài đặt → dán API key → Lưu.

Theo dõi, tắt khẩn cấp và quay lại bản cũ: [docs/van-hanh.md](docs/van-hanh.md). Hướng dẫn cho người dùng: [docs/huong-dan.md](docs/huong-dan.md).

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
- [ ] Video dài (> 12 phút): chia đoạn, nếu dừng giữa chừng thì bấm "Tiếp tục" chạy tiếp được
- [ ] Video nhiều nhạc nền: phụ đề không hiện lời bài hát
- [ ] Đóng app, mở lại: video cũ nằm trong "Đã xem gần đây", phụ đề còn nguyên
- [ ] Nút Sớm hơn / Trễ hơn chỉnh được độ lệch, chạm một câu trong danh sách thì video tua tới câu đó
