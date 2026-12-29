# P02 · Few-shot examples

Prompt phân loại báo lỗi của YT Sub: loại lỗi, mức ưu tiên, và một câu trích nguyên văn làm bằng chứng.

Bài tập dựa trên app [YT Sub](https://yt-sub-two.vercel.app). Phần trong thư mục này nằm ở repo, chưa được đưa vào app đang chạy.

**Bài sau, với việc khác, ví dụ có giúp: xem [aim/fewshot](../fewshot/README.md).**

**Kết quả: chưa có phiên bản nào tốt hơn rõ so với v1.** Thêm ví dụ (v3) không giúp, viết lại định nghĩa (v4) cũng không giúp trên báo cáo mới.

| Phiên bản | Thay đổi so với v1 | Tập dev (24) | Tập holdout 1 (24) | Tập holdout 2 (57) |
| --- | --- | --- | --- | --- |
| [v1](prompt.v1.md) | | 68/72 | **65/72** | **157/171** |
| [v2](prompt.v2.md) | 5 ví dụ | 65/72 | không chạy | không chạy |
| [v3](prompt.v3.md) | 5 ví dụ, viết lại theo lỗi trên tập dev | không chạy | **64/72** | không chạy |
| [v4](prompt.v4.md) | Định nghĩa rõ hơn, không có ví dụ | 48/48 | 48/48 (đã xem lỗi, không tính là holdout) | **158/171** |

Mỗi ô là tổng 3 lần chạy, riêng v4 trên hai tập cũ là 2 lần. Số in đậm là số so sánh công bằng.

**Đối chiếu điều kiện qua module Prompting:**

| Điều kiện | Kết quả |
| --- | --- |
| Ít nhất 90% output đúng schema | Đạt: cả 6 output trên holdout 2 đúng schema. Tính cả luật kiểm trích dẫn thì v1 hợp lệ 170/171 dòng, v4 169/171 |
| Tốt hơn rõ so với phiên bản trước trên holdout | **Chưa đạt** |

Một câu chỉ tính đúng khi hợp lệ, đúng cả loại và mức ưu tiên. v1, v2, v3 chỉ khác nhau ở phần `<examples>`. Xem chi tiết từng lần chạy: `node aim/p02/run.mjs`.

## Vòng 1 và 2: thêm ví dụ

1. Viết v1, v2 và 24 báo cáo có nhãn, commit trước khi chạy.
2. Chạy mỗi bản 3 lần. v2 kém hơn v1, và đã xem lỗi, nên 24 báo cáo này chuyển thành tập dev ([dev.json](dev.json)).
3. Viết v3 dựa trên lỗi của tập dev, rồi viết 24 báo cáo mới làm holdout ([holdout.json](holdout.json)), commit trước khi chạy. Hai báo cáo quá giống ví dụ trong v3 đã được thay trước khi chạy.
4. Chạy v1 và v3 trên holdout, mỗi bản 3 lần. Không sửa prompt hay nhãn sau đó.

## Vòng 3: sửa định nghĩa (viết trước khi chạy)

- [v4](prompt.v4.md) là v1 cộng định nghĩa rõ hơn: góp ý và câu hỏi được xếp theo phần của app mà chúng nói tới, và mức ưu tiên được chọn theo thứ tự. Không thêm ví dụ.
- v4 được viết sau khi xem lỗi trên hai tập cũ, nên hai tập đó chỉ còn dùng để dev.
- [holdout-2.json](holdout-2.json): một agent không thấy các prompt viết 60 báo cáo có nhãn, dựa trên cách gán nhãn của 48 báo cáo cũ. Agent thứ hai gán nhãn lại mà không thấy nhãn đầu. Chỉ giữ các báo cáo hai bên gán giống nhau.
- Coi là tốt hơn rõ khi lần chạy kém nhất của v4 vẫn đúng nhiều hơn lần tốt nhất của v1, mỗi bản 3 lần.

Kết quả từng lần: v1 đúng 53, 54, 50 trên 57; v4 đúng 54, 53, 51. Không đạt mức đã đặt ra.

- v4 xếp loại góp ý và câu hỏi ổn hơn: v1 đưa nhầm 4 lần vào `cannot_classify`, v4 không lần nào.
- Đổi lại v4 có lỗi mới, lặp lại cả 3 lần: báo cáo 34 (xin ẩn bớt một cột) bị xếp vào `subtitle_text`, báo cáo 57 (danh sách không cuộn được) bị hạ xuống P2.
- v1 đã đúng khoảng 92%, nên chỉ còn ít chỗ để cải thiện. v4 đúng 96/96 trên báo cáo cũ nhưng không giữ được trên báo cáo mới, tức là đã khớp quá mức với các lỗi đã xem.
- Dừng ở đây, không viết thêm holdout cho tới khi ra số đẹp, vì làm vậy thì kết quả không còn đáng tin.

## Vì sao ví dụ không giúp

- v1 đã có định nghĩa rõ cho từng loại và từng mức, nên còn rất ít lỗi để ví dụ sửa.
- 6 trong 15 lỗi trên holdout nằm ở báo cáo 14 ("xin thêm phụ đề tiếng Pháp") và 6 ở báo cáo 18 ("nút Trễ hơn nhích 0,1"). Cả hai là góp ý mà định nghĩa loại không nói rõ. Nên sửa định nghĩa thay vì thêm ví dụ.
- Chênh lệch 1/72 nhỏ hơn mức dao động giữa các lần chạy, nên cũng không kết luận được là ví dụ làm kém đi.

Quyết định sau cả 3 vòng: giữ v1, vì ngắn hơn mà kết quả tương đương.

## Giới hạn

- Báo cáo và nhãn do Claude viết, chưa có người gán nhãn độc lập và không phải báo cáo thật.
- Output do Claude Haiku tạo trong phiên subagent của Claude Code ngày 27/12/2026, chưa chạy trên Gemini.
- Holdout 2 đã bỏ 3 trong 60 báo cáo vì hai agent gán nhãn khác nhau, nên có thể dễ hơn báo cáo thật.
- Mỗi lần chạy gửi cả tập báo cáo trong một prompt, nên các câu trong một lần chạy không hoàn toàn độc lập.
