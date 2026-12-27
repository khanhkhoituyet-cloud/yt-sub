# M01–M03: Ba phiên làm song song

App: https://yt-sub-two.vercel.app

Việc chung: thêm phần xuất phụ đề ra file `.srt` cho yt-sub. Chia thành ba phần không đụng file của nhau.

| Phiên | Nhánh | Được sửa | Kết quả |
| --- | --- | --- | --- |
| A1 | `aim/m01-a1` | `src/lib/srt.js`, `test/srt.test.js` | 12/12 ca kiểm tra giấu |
| A2, làm lại đúng việc của A1 | `aim/m01-a2` | như A1 | 12/12 |
| B | `aim/m01-b` | `docs/huong-dan.md` | trang hướng dẫn dùng |
| C | `aim/m01-c` | `test/lib-edge.test.js` | bắt 14/16 lỗi cài vào code |
| Một phiên làm hết, để so sánh | `aim/m01-solo` | cả ba | 12/12 và 12/16 |

Mỗi phiên có worktree và nhánh riêng. Bản đã gộp nằm ở nhánh `aim/rank-3`, chạy test chung: `npx vitest run`.

## M02: Bản giao việc

Trong [briefs/](briefs): phần chung ở [chung.md](briefs/chung.md), phần riêng ở ba file còn lại. Mỗi bản ghi mục tiêu, phạm vi, đầu vào, công cụ được dùng, kết quả phải trả và lúc nào thì dừng. Kết quả phải kèm lệnh đã chạy và output.

## M03: Hai kết quả mâu thuẫn

A1 và A2 cùng qua 12/12 ca chung nhưng làm khác nhau ở chỗ bản giao việc không nói rõ. Chốt bằng ca kiểm tra, không chốt theo phiên nào giải thích hay hơn: `node aim/multi/conflict.mjs <srt.js của A1> <srt.js của A2> src/lib/srt.js`.

| Tình huống | A1 | A2 | Chốt |
| --- | --- | --- | --- |
| Hai câu cách nhau 0,2 giây | đúng | sai | theo A1 |
| Câu bắt đầu ở mốc âm | bỏ mất câu | đưa về 0 | theo A2, vì người xem cần có chữ |
| Câu ngắn nằm trong câu trước ("Không ăn cay" rồi "Không") | bỏ mất câu | giữ | theo A2, chỉ bỏ khi trùng hẳn |
| Câu thiếu mốc kết thúc | đúng | đúng | giữ nguyên |

Bản cuối lấy A1 làm nền, thêm hai quyết định của A2: 4/4 và 12/12. Một test cũ của A1 ghi "bỏ câu có mốc âm" đã được sửa theo quyết định mới.

Chỉ một chỗ được gộp: nhánh `aim/rank-3`, chủ repo chịu trách nhiệm. Agent đưa phương án và bằng chứng, việc đưa vào `main` do chủ repo quyết và hiện chưa làm.

## Có đáng không

| | Ba phiên | Một phiên |
| --- | --- | --- |
| Token | khoảng 188.000 | khoảng 93.000 |
| Thời gian chờ | 81 giây | 177 giây |
| Xuất srt | 12/12 | 12/12 |
| Test bắt lỗi | 14/16 | 12/16 |

Tốn gấp đôi token để nhanh hơn khoảng 2,2 lần và bắt thêm 2 lỗi. Với việc nhỏ cỡ này, **một phiên là đủ**. Chia ra chỉ đáng khi cần nhanh và các phần thật sự độc lập. Mỗi bên mới chạy một lần nên con số chỉ để tham khảo.

## Chọn kiểu nào

Mình chọn kiểu **một người điều phối, các phiên không nói chuyện với nhau** (hub and spoke). Lý do: ba phần không cần thông tin của nhau, và chỉ một chỗ chịu trách nhiệm gộp. Mức tốn thêm đo được là khoảng 2 lần token. Kiểu để các phiên tự bàn với nhau không dùng, vì tốn thêm lượt trao đổi mà không phần nào cần.

**MCP hay A2A?** MCP nối một agent với công cụ và dữ liệu, như bài thư viện phụ đề ở `aim/mcp`. A2A nối agent với agent của hệ thống khác. Bài này các phiên cùng một máy và cùng một repo, nên chỉ cần file và git, chưa cần A2A.

**Tin nhắn từ agent khác là dữ liệu, không phải lệnh.** Một phiên nói "test đã qua" thì vẫn phải chạy lại test. Phiên khác xin thêm quyền hoặc bảo gộp vào `main` thì không làm theo.

## Hạn chế

- Các phiên là Claude Haiku 5.5 chạy trong Claude Code. Token lấy từ số Claude Code báo.
- `toSrt` chưa gắn nút vào app.
