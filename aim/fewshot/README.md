# P02 · Ví dụ cho sổ lỗi phụ đề

**Kết luận sau ba bài thử: ở việc ghi sổ lỗi, 5 ví dụ giúp thật, đã xác nhận trên holdout 65 mục.**

| Bài thử | Holdout | Không ví dụ | Có ví dụ | Đạt mức đặt trước? |
| --- | --- | --- | --- | --- |
| [Phân loại báo lỗi](../p02/README.md) | 24 | 65/72 | 64/72 | Không |
| Sổ lỗi, lượt đầu (trang này) | 24 | 41/72 | 49/72 | Không, sát mức |
| [Sổ lỗi, lượt xác nhận](confirm/README.md) | 65 | 43/195 | **98/195** | **Đạt**, tăng 28 điểm phần trăm |

Hai lượt sổ lỗi dùng cùng prompt, cùng 5 ví dụ. Mức đạt của lượt xác nhận khác lượt đầu và được chốt trước khi có dữ liệu. Ở lượt đầu, viết quy ước thành luật (62/72) còn tốt hơn thêm ví dụ.

## Lượt đầu

**Kết quả: 5 ví dụ giúp hơn một chút (49/72 so với 41/72) nhưng chưa đạt mức mình đặt trước. Viết quy ước thành luật giúp nhiều hơn hẳn (62/72).**

| Cách | Lần 1 | Lần 2 | Lần 3 | Tổng |
| --- | --- | --- | --- | --- |
| Không ví dụ | 15/24 | 14/24 | 12/24 | 41/72 |
| 5 ví dụ | 17/24 | 15/24 | 17/24 | 49/72 |
| Viết quy ước thành luật, không ví dụ | 21/24 | 20/24 | 21/24 | **62/72** |

- Mức đặt trước: lần kém nhất có ví dụ phải hơn lần tốt nhất không ví dụ. Thực tế 15 bằng 15, nên **không tính là đạt**, dù tổng cao hơn 8 mục.
- Ví dụ sửa được những chỗ giống ví dụ: xưng hô, con số trong lời kể. Các mục 4, 10, 11, 16, 17, 23 vẫn sai cả 3 lần, đều thuộc loại không có ví dụ (`nghia`) hoặc loại `thieu`, nơi ranh giới cụm từ khó suy ra từ một ví dụ.
- Bản viết luật có lần kém nhất là 20, hơn lần tốt nhất 15 của bản gốc. Vì vậy mình chọn viết luật. Phép so này không phải tiêu chí chính đã đặt, và luật viết ra cũng chính là luật dùng để gán nhãn.
- Cả 9 lần đều đúng định dạng 24/24.
- Dừng ở đây, không đổi ví dụ rồi chạy lại trên holdout đã xem.

Chấm lại: `node aim/fewshot/run.mjs`.

## Kế hoạch (commit 6e3317b, trước khi chạy)

Ở [bài đầu](../p02/README.md) ví dụ không giúp, vì prompt đã có định nghĩa rõ cho từng loại. Bài này chọn việc khác: đổi góp ý viết vội của người soát thành một dòng sổ lỗi. Quy ước của sổ (cắt cụm từ tới đâu, lỗi nào phải sửa trước khi đăng) khó đoán nếu chỉ đọc tên trường, nên ví dụ có thể có ích.

- Ba cách, cùng một [prompt.md](prompt.md): không ví dụ, thêm 5 ví dụ, và thay ví dụ bằng [luật viết ra chữ](rules.md). Cách thứ ba để biết ví dụ có hơn việc viết luật hay không.
- 5 ví dụ khác nhau về loại lỗi, có cả hai mức. Mỗi loại một ví dụ, trừ loại `nghia` cố ý không có, để xem model có áp dụng được cho loại chưa thấy.
- Holdout 24 mục trong [cases.mjs](cases.mjs), không trùng ví dụ. Không sửa ví dụ, nhãn hay cách chấm sau khi chạy.
- Một mục chỉ đúng khi đúng cả loại, đoạn từ, đoạn thay và mức.
- **Coi là tốt hơn rõ khi lần kém nhất của bản có ví dụ vẫn đúng nhiều hơn lần tốt nhất của bản không ví dụ**, mỗi bản chạy 3 lần.

## Giới hạn

- 24 mục, ví dụ và nhãn do AI soạn, chưa có người gán nhãn độc lập. Các lần chạy dùng Claude Haiku trong Claude Code ngày 29/12/2026.
- Cả 24 mục nằm trong một prompt. Đoạn từ phải khớp chữ, nên vài câu bị tính sai dù người đọc vẫn hiểu.
