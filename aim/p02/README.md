# P02 · Few-shot examples

Prompt phân loại báo lỗi của YT Sub: loại lỗi, mức ưu tiên, và một câu trích nguyên văn làm bằng chứng.

**Kết quả: thêm ví dụ không làm prompt tốt hơn.** Trên tập holdout, bản không có ví dụ đúng 65/72, bản có 5 ví dụ đúng 64/72. Cả hai đều đúng schema 72/72.

| Phiên bản | Ví dụ | Tập dev (3 lần × 24) | Tập holdout (3 lần × 24) |
| --- | --- | --- | --- |
| [v1](prompt.v1.md) | 0 | 68/72 | **65/72** |
| [v2](prompt.v2.md) | 5 | 65/72 | không chạy |
| [v3](prompt.v3.md) | 5, viết lại theo lỗi trên tập dev | không chạy | **64/72** |

Một câu chỉ tính đúng khi hợp lệ, đúng cả loại và mức ưu tiên. Ba phiên bản chỉ khác nhau ở phần `<examples>`. Xem chi tiết từng lần chạy: `node aim/p02/run.mjs`.

## Đã làm thế nào

1. Viết v1, v2 và 24 báo cáo có nhãn, commit trước khi chạy.
2. Chạy mỗi bản 3 lần. v2 kém hơn v1, và đã xem lỗi, nên 24 báo cáo này chuyển thành tập dev ([dev.json](dev.json)).
3. Viết v3 dựa trên lỗi của tập dev, rồi viết 24 báo cáo mới làm holdout ([holdout.json](holdout.json)), commit trước khi chạy. Hai báo cáo quá giống ví dụ trong v3 đã được thay trước khi chạy.
4. Chạy v1 và v3 trên holdout, mỗi bản 3 lần. Không sửa prompt hay nhãn sau đó.

## Vòng 3: sửa định nghĩa (viết trước khi chạy)

- [v4](prompt.v4.md) là v1 cộng định nghĩa rõ hơn: góp ý và câu hỏi được xếp theo phần của app mà chúng nói tới, và mức ưu tiên được chọn theo thứ tự. Không thêm ví dụ.
- v4 được viết sau khi xem lỗi trên hai tập cũ, nên hai tập đó chỉ còn dùng để dev.
- [holdout-2.json](holdout-2.json): một agent không thấy các prompt viết 60 báo cáo có nhãn, dựa trên cách gán nhãn của 48 báo cáo cũ. Agent thứ hai gán nhãn lại mà không thấy nhãn đầu. Chỉ giữ các báo cáo hai bên gán giống nhau.
- Coi là tốt hơn rõ khi lần chạy kém nhất của v4 vẫn đúng nhiều hơn lần tốt nhất của v1, mỗi bản 3 lần.

## Vì sao ví dụ không giúp

- v1 đã có định nghĩa rõ cho từng loại và từng mức, nên còn rất ít lỗi để ví dụ sửa.
- 6 trong 15 lỗi trên holdout nằm ở báo cáo 14 ("xin thêm phụ đề tiếng Pháp") và 6 ở báo cáo 18 ("nút Trễ hơn nhích 0,1"). Cả hai là góp ý mà định nghĩa loại không nói rõ. Nên sửa định nghĩa thay vì thêm ví dụ.
- Chênh lệch 1/72 nhỏ hơn mức dao động giữa các lần chạy, nên cũng không kết luận được là ví dụ làm kém đi.

Quyết định: giữ v1, vì ngắn hơn mà kết quả tương đương.

## Giới hạn

- Báo cáo và nhãn do Claude viết, chưa có người gán nhãn độc lập và không phải báo cáo thật.
- Output do Claude Haiku tạo trong phiên subagent của Claude Code ngày 27/12/2026, chưa chạy trên Gemini.
- Mỗi lần chạy gửi cả 24 báo cáo trong một prompt, nên các câu trong một lần chạy không hoàn toàn độc lập.
