# W01–W04: Quy trình trả lời tin nhắn hỗ trợ

App: https://yt-sub-two.vercel.app

Người dùng YT Sub nhắn lỗi. Quy trình phân loại, tìm tài liệu, viết bản nháp và soát lại. Người thật đọc rồi mới gửi.

```bash
node aim/workflow/run.mjs "Phụ đề chạy trước tiếng, chỉnh sao?"   # cần Claude Code đã đăng nhập
node aim/workflow/run.mjs                                         # bảng kết quả
node --test aim/workflow/test/flow.test.mjs                       # 9 test, không cần model
```

## Các bước

1. Nhận tin: che API key, tin trống hoặc quá dài thì không chạy tiếp.
2. Phân loại, kèm mấy chữ trích từ tin nhắn làm bằng chứng.
3. **Cổng 1** (code): bằng chứng không có trong tin thì dừng.
4. Chọn đường (code): không chắc, đòi hoàn tiền, có lộ key thì giao cho người.
5. Tìm tài liệu bằng phần tìm kiếm ở [aim/rag](../rag), viết nháp.
6. **Cổng 2** (code): câu trích phải có thật, đủ ngắn, không link lạ, không xin key. Sai hai lần thì dừng.
7. Ba nhánh soát cùng lúc: đúng tài liệu, đúng câu hỏi, giọng văn. Mỗi nhánh tối đa 60 giây.
8. Gộp (code), sửa tối đa một lần, qua lại cổng 2.

## Bằng chứng

| Mục | Ở đâu |
| --- | --- |
| W01 dừng giữa chừng | [logs/dung-giua-chung.json](logs/dung-giua-chung.json): bản nháp bịa câu trích hai lần nên dừng ở bước viết nháp, ba nhánh soát không chạy. Model trong log này viết sẵn để thử |
| W01 đường lùi khi không chắc | [runs/m09.json](runs/m09.json): "nó bị lỗi á" được giao cho người |
| W02 quy trình song song và rubric | `BRANCHES` và `reconcile` trong [flow.mjs](flow.mjs) |
| W02 kết quả gộp | [logs/sai-hua-hen.json](logs/sai-hua-hen.json): ba nhánh góp ba ý, ra một bản sửa |
| W03 bản chạy thật | [PR 2](https://github.com/khanhkhoituyet-cloud/yt-sub/pull/2) của app, [tài liệu vận hành](https://github.com/khanhkhoituyet-cloud/yt-sub/blob/app/van-hanh/docs/van-hanh.md) |

## Kết quả

14 tin nhắn, chạy một lần: **13/14 đi đúng đường**. Tin sai là "khong ket noi duoc toi Gemini hoai luon": model nói không chắc nên giao cho người. Sai theo hướng an toàn.

| | Nháp có đủ ý cần có | Token mỗi tin (ước lượng) |
| --- | --- | --- |
| Không soát | 6/6 | 2.117 |
| Có ba nhánh soát | 6/6 | 5.657 |

Với tin nhắn bình thường, ba nhánh soát **không giúp thêm gì** mà tốn gấp 2,7 lần. Nên mình thử tiếp ba bản nháp cố tình viết sai:

| Lỗi cài vào | Kết quả |
| --- | --- |
| Hứa hẹn và trách người dùng | cả ba nhánh bắt được, bản sửa ổn |
| Chỉ ngược nút | nhánh "đúng câu hỏi" bắt được. Nhưng nhánh "đúng tài liệu" được ưu tiên lại đòi chép nguyên câu mơ hồ trong tài liệu, nên bản sửa vẫn không nói rõ bấm nút nào |
| Lạc đề | chưa thử được, tin bị giao cho người từ bước chọn đường |

Lỗi thứ hai là do tài liệu viết mơ hồ, nên cách sửa đúng là sửa tài liệu. PR 2 đã ghi rõ: chạy trước tiếng thì bấm Trễ hơn.

**Quyết định:** nếu dùng thật thì bỏ ba nhánh soát cho tin thường, chỉ bật cho loại tin hay sai.

## W04: chạy có kiểm soát

- **Key:** không có key nào trong repo. Tin nhắn có key thì che trước khi gửi cho model và trước khi ghi log.
- **Dấu vết:** mỗi tin có mã, từng bước, token, thời gian và lý do dừng, xem [runs/](runs).
- **Chi phí:** mỗi tin tối đa 12 lần gọi, 0,5 USD. Bảng trên là token đo được theo ước lượng.
- **Công tắc tắt:** `SUPPORT_FLOW_OFF=1`, mọi tin được giao cho người, không gọi model.
- **Nền tảng được duyệt:** đang chạy bằng Claude Code trên máy. Nếu team có nền tảng riêng thì phải hỏi và chuyển sang.

## Hạn chế

- 14 tin nhắn do AI soạn, chạy một lần, Claude Haiku 5.5. Phần đủ ý được chấm bằng từ khoá.
- Quy trình này chưa nối với app. Thứ đang chạy thật là app YT Sub, và PR 2 chưa được gộp.
