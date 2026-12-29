# P02 (lần 2) · Ví dụ cho sổ lỗi phụ đề

Kế hoạch này được commit trước khi chạy.

Ở [bài đầu](../p02/README.md) ví dụ không giúp, vì prompt đã có định nghĩa rõ cho từng loại. Bài này chọn việc khác: đổi góp ý viết vội của người soát thành một dòng sổ lỗi. Quy ước của sổ (cắt cụm từ tới đâu, lỗi nào phải sửa trước khi đăng) khó đoán nếu chỉ đọc tên trường, nên ví dụ có thể có ích.

- Ba cách, cùng một [prompt.md](prompt.md): không ví dụ, thêm 5 ví dụ, và thay ví dụ bằng [luật viết ra chữ](rules.md). Cách thứ ba để biết ví dụ có hơn việc viết luật hay không.
- 5 ví dụ khác nhau về loại lỗi, có cả hai mức. Mỗi loại một ví dụ, trừ loại `nghia` cố ý không có, để xem model có áp dụng được cho loại chưa thấy.
- Holdout 24 mục trong [cases.mjs](cases.mjs), không trùng ví dụ. Không sửa ví dụ, nhãn hay cách chấm sau khi chạy.
- Một mục chỉ đúng khi đúng cả loại, đoạn từ, đoạn thay và mức.
- **Coi là tốt hơn rõ khi lần kém nhất của bản có ví dụ vẫn đúng nhiều hơn lần tốt nhất của bản không ví dụ**, mỗi bản chạy 3 lần.
