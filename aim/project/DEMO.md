# Kịch bản demo (khoảng 3 phút)

**Chuẩn bị trước, không quay**

```bash
git checkout aim/rank-5
npm install --prefix aim/mcp
claude --version
cp aim/project/eval/files/hiking.srt aim/project/eval/files/clean.srt ~/Desktop/
```

Phóng chữ Terminal to lên. Chạy thử cả kịch bản một lần, vì kết quả rút gọn mỗi lần có thể khác vài chữ. Quay màn hình bằng Cmd + Shift + 5.

| Lúc | Gõ | Nói |
| --- | --- | --- |
| 0:00 | Mở `DE-BAI.md` | "Phụ đề máy tạo hay hiện quá nhanh và dài dòng. Công cụ này soát file trước khi mình đăng video." |
| 0:20 | `node aim/project/soat.mjs ~/Desktop/clean.srt` | "File này đã tốt, nên công cụ dừng luôn, không tốn token nào." |
| 0:35 | `node aim/project/soat.mjs ~/Desktop/hiking.srt` | "File này có lỗi. Code sửa giờ trước, model chỉ rút gọn những câu còn quá nhanh, rồi một lần gọi khác kiểm lại nghĩa." |
| 1:15 | Chỉ vào phần trước và sau | "Câu 8 vẫn giữ ý không được qua suối. Mất chữ không là nguy hiểm, nên có bước kiểm nghĩa và mình tự đọc lại." |
| 1:35 | Chỉ vào dòng CẦN BẠN SỬA TAY | "Câu 2 quá dài cho 1,5 giây. Công cụ nói thẳng là không rút được, không đoán bừa." |
| 1:50 | Gõ `k` | "Mình chưa đồng ý thì chưa có gì được ghi." |
| 2:00 | Gõ lệnh `--tiep <mã>` vừa hiện, rồi gõ `c` | "Chạy tiếp từ chỗ đã lưu, không gọi lại model. Giờ có file mới, file gốc còn nguyên." |
| 2:20 | `node aim/project/soat.mjs --hoi "Video dài hơn bao nhiêu phút thì bị chia đoạn?"` | "Phần hỏi đáp tìm trong tài liệu và trả lời kèm nguồn." |
| 2:40 | `node aim/project/soat.mjs --hoi "App có bản trả phí không?"` | "Tài liệu không có thì nói không tìm thấy." |
| 2:55 | Mở bảng kết quả trong `README.md` | "Đạt 21 trên 24 lần thử, tốn ít hơn khoảng 9 lần so với để agent làm hết. Ba lần chưa đạt là câu 2 vừa rồi." |

**Nếu có sự cố khi demo trực tiếp**

- Báo lỗi đăng nhập: mở `claude`, đăng nhập, rồi chạy lại bằng `--tiep <mã>`.
- Mạng chậm hoặc đứt: công cụ tự thử lại, hết lượt thì lưu và dừng. Chạy tiếp bằng `--tiep <mã>`.
- Báo chưa cài MCP: chạy `npm install --prefix aim/mcp`.
- Không chạy được: mở video đã quay.
