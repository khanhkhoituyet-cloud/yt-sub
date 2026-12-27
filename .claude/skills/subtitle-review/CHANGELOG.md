# Changelog

Người phụ trách: khanhkhoituyet-cloud. Phiên bản nằm ở `metadata.version` trong SKILL.md.

- **Tăng số cuối** khi sửa lỗi, **số giữa** khi đổi cách làm hoặc mô tả, **số đầu** khi đổi giới hạn đọc hoặc file kết quả.
- Mỗi thay đổi đi qua pull request, kèm kết quả chạy lại `node aim/skill/score-outcome.mjs`. Đổi mô tả thì chạy lại thêm phần đánh giá kích hoạt.
- Ngừng dùng: ghi lý do và skill thay thế ở đây, giữ lại một phiên bản rồi mới xoá thư mục.

## 1.1.0 (27/12/2026)

- Rút gọn câu theo thứ tự: bỏ từ đệm, dùng từ ngắn hơn, cuối cùng mới bỏ ý. Dùng hết số ký tự script cho phép.
- Phải liệt kê mọi ý đã bỏ trong báo cáo.

| | 1.0.0 | 1.1.0 |
| --- | --- | --- |
| File hết lỗi | 6/6 | 6/6 |
| Câu cuối bị lệch giờ | 0 giây | 0 giây |
| Giữ nguyên chữ, trung bình 6 file | 66% | 68% |
| Câu 3 của `interview.srt` giữ đủ 4 ý (hai bàn, máy cà phê, bạn bè, cuối tuần) | 1/3 lần | 3/3 lần |

Mỗi phiên bản chỉ chạy 3 lần trên 2 file, nên đây là dấu hiệu tốt chứ chưa phải kết luận chắc chắn.

## 1.0.0 (27/12/2026)

- Bản đầu: kiểm và sửa file `.srt` bằng script, rút gọn câu bằng tay, tối đa 3 vòng.
