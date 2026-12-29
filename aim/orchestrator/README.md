# O01–O03: Điều phối nhiều worker

App dùng dữ liệu này: https://yt-sub-two.vercel.app

Việc cần làm: soát bản dịch phụ đề, tìm câu dịch sai (số, nghĩa, thiếu ý, tên gọi, xưng hô) và đề xuất câu sửa.

## Kết luận trước

**Với file cỡ 12 dòng, không nên dùng điều phối.** Một lần gọi tìm được đúng bằng cách chia cho nhiều worker, mà rẻ hơn khoảng 5 lần. Phần điều phối được giữ lại làm bài tập và làm sẵn đường lùi, không đưa vào app.

| Cách làm | Bắt đúng lỗi cài sẵn | Báo nhầm | Lần gọi model | Token mỗi file (ước lượng) | Thời gian mỗi file |
| --- | --- | --- | --- | --- | --- |
| Một lần gọi | 26/28 | 0 | 1,0 | 989 | 5 giây |
| Chia cố định bằng code | 26/28 | 2 | 3,0 | 2.704 | 4 giây |
| Có người điều phối và vòng chấm | 26/28 | 2 | 5,1 | 4.879 | 10 giây |

5 file, 14 lỗi cài sẵn, mỗi cách chạy 2 lần. Chạy lại bảng: `node aim/orchestrator/run.mjs`.

## Chọn định tuyến hay điều phối

**Mình chọn định tuyến bằng luật trong code, không dùng người điều phối.** Luật hiện tại: file dưới 8 dòng và không có con số thì gọi một lần, còn lại chia cố định theo loại lỗi. Số đo cho thấy file cỡ 12 dòng cũng chỉ cần một lần gọi, nên mốc 8 dòng còn thấp và nên nâng lên khi đo thêm.

- Điều phối chỉ đáng khi chưa biết trước phải chia việc thế nào. Ở đây các loại lỗi đã biết sẵn (số, nghĩa, thiếu ý, tên, xưng hô), nên code chia được mà không cần hỏi model.
- Số đo cũng nói vậy: cùng bắt 26/28 lỗi, điều phối tốn 4.879 token, chia cố định 2.704, một lần gọi 989.
- Sẽ xem lại khi có file dài hàng trăm dòng hoặc loại lỗi không liệt kê trước được, và khi đo thấy điều phối bắt được nhiều lỗi hơn.

## Đã làm gì cho từng checkpoint

| Mục | Bằng chứng |
| --- | --- |
| O01 thử định tuyến đơn giản trước | `routed` trong [review.mjs](review.mjs): luật bằng code, không gọi model để chọn đường |
| O01 tách việc cho nhiều worker | log [runs/1/laptop-orchestrated.jsonl](runs/1/laptop-orchestrated.jsonl): người điều phối viết bản giao việc cho từng worker |
| O01 giới hạn cứng số worker | `LIMITS.workers = 3` và `pool()` trong [ask.mjs](ask.mjs), có test đo số worker chạy cùng lúc |
| O02 lỗi tạm thời | [logs/loi-tam-thoi.jsonl](logs/loi-tam-thoi.jsonl): HTTP 529, chờ rồi gọi lại, xong bình thường |
| O02 một worker treo | [logs/mot-worker-treo.jsonl](logs/mot-worker-treo.jsonl): quá giờ, trả `partial` và ghi tên phần chưa soát |
| O02 hỏng hết | [logs/hong-het.jsonl](logs/hong-het.jsonl): lỗi 401 không thử lại, lùi về một lần gọi |
| O03 bước gộp | `merge` trong review.mjs: chỉ giữ ý có câu trích đúng nguyên văn trong dòng đó |
| O03 trước và sau khi sửa | [runs/1/ramen-orchestrated.json](runs/1/ramen-orchestrated.json): vòng 1 được 0,85, vòng 2 được 1,0 |

Ba log lỗi là phát lại một lượt chạy thật rồi cố tình làm hỏng worker (`node aim/orchestrator/fault.mjs`), không phải lỗi gặp ngoài đời.

## Giới hạn đặt trong code

| Giới hạn | Mức | Khi chạm mức |
| --- | --- | --- |
| Worker chạy cùng lúc | 3 | việc còn lại xếp hàng |
| Thời gian mỗi worker | 120 giây | worker đó tính là hỏng, phần khác vẫn trả |
| Lần gọi model cả lượt | 30 | trả bản tốt nhất đang có, trạng thái `partial` |
| Token, tiền, thời gian cả lượt | 60.000 token, 0,5 USD, 10 phút | như trên |
| Gọi lại vì lỗi tạm thời | 3 lần mỗi bước, 4 lần cả lượt | dừng thử lại |
| Vòng chấm và sửa | 3 | lấy bản điểm cao nhất, không lấy bản cuối |
| Worker hỏng liên tiếp | 3 | cầu dao ngắt, lùi về một lần gọi |

Worker chỉ đọc và trả kết quả, không ghi gì ra ngoài, nên gọi lại không làm một việc hai lần.

## Người chấm cũng sai

Ở file ramen, dòng 8 là lỗi cài sẵn: tên món bị gọi khác với phần còn lại. Lần 1, worker tìm ra lỗi này. Người chấm (cũng là model) lại nói đó là chuyện văn phong nên bỏ đi. Điểm tăng từ 0,85 lên 1,0 nhưng kết quả thật ra kém hơn. Vì vậy điểm của model chấm chưa đủ tin cho tới khi so với người.

### So với điểm của người

[calibration/dk.csv](calibration/dk.csv) có 30 câu, mỗi câu hai cột cho người chấm. Model chấm riêng trong `calibration/judge.json`. So hai bên: `node aim/orchestrator/calibration/agree.mjs`.

| Câu hỏi | Người chấm "có" | Model chấm "có" | Trùng nhau | Kappa |
| --- | --- | --- | --- | --- |
| Lỗi có thật? | 25/30 | 17/30 | 73% (22/30) | 0,41 |
| Câu đề xuất đúng? | 27/30 | 24/30 | 90% (27/30) | 0,62 |

**Đọc kết quả thế nào**

- **Câu đề xuất đúng hay không: tạm tin được model.** Hai bên khá khớp.
- **Lỗi có thật hay không: chưa để model tự quyết.** Cả 8 câu lệch đều cùng một kiểu: người nói có lỗi, model nói không. Model gạt đi quá tay, giống lỗi đã thấy ở file ramen.
- **Đã sửa theo kết quả này:** ý nào bị model gạt thì đưa vào danh sách `for_human` cho người xem, không bỏ im lặng nữa. Có test.

**Điểm của người được ghi thế nào**

- Một người chấm từng câu ngày 29/12/2026. Lượt này thay cho một câu trả lời chung cho cả 30 câu trước đó.
- Trước khi chấm, người chấm đã được chỉ ra câu 6 có vấn đề và được nhắc rằng có câu dịch đã đúng sẵn. Không được cho xem điểm của model.
- Câu 2, 13, 18, 21 người chấm ghi "dịch đúng rồi, đề xuất không cần". Mình hiểu là không có lỗi, còn câu đề xuất không sai. Nếu tính các đề xuất đó là sai thì cột sau còn 83%, kappa 0,51.

## Còn hạn chế

- File ngắn và do AI soạn, lỗi cài sẵn khá rõ. Chia việc có thể có ích với file dài hàng trăm dòng, nhưng mình chưa đo nên chưa nói được.
- Model là Claude Haiku 5.5, các vai chạy qua Claude Code. Người chấm có prompt riêng và phiên riêng, nhưng cùng loại model với worker.
- Token là ước lượng theo độ dài chữ.
- "Báo nhầm" 2 lần đều là góp ý có lý về câu mình không cài lỗi (dòng 2 của bank và hike).

Chạy test: `node --test aim/orchestrator/test/orchestrator.test.mjs` (14 test).
