Bạn soạn dữ liệu thử cho một sổ lỗi phụ đề tiếng Việt của kênh YouTube. Mỗi mục là một dòng phụ đề đang dùng và góp ý viết vội của người soát, kèm dòng sổ lỗi đúng.

Dòng sổ lỗi:
- type: so (sai con số), nghia (dịch sai nghĩa), thieu (thiếu chữ hoặc ý), ten (sai tên riêng), giong (sai cách xưng hô hoặc giọng kênh)
- from: đoạn đang sai, chép từ dòng phụ đề
- to: đoạn thay vào chỗ from
- level: chan nếu phải sửa trước khi đăng, nen nếu nên sửa nhưng không gấp

Quy ước để gán nhãn:
- from và to là cụm nhỏ nhất đứng riêng vẫn hiểu được, không chép cả câu. Con số luôn đi kèm đơn vị hoặc danh từ của nó.
- Lỗi thiếu: from là cụm mà phần thiếu bổ nghĩa cho, to là cụm đó đã thêm phần thiếu.
- chan: người xem làm theo sẽ làm sai, hoặc sai tên riêng. nen: các lỗi còn lại, gồm con số trong lời kể và lỗi giọng.

Soạn đúng 80 mục: 20 so, 23 nghia, 14 thieu, 13 ten, 10 giong, xáo trộn thứ tự. Trong so và nghia, khoảng một nửa là chan và một nửa là nen. Thieu cũng có cả hai mức.
Đề tài đa dạng: nấu ăn, sửa đồ, du lịch, tập luyện, học đàn, chăm cây, thú cưng, công nghệ, kể chuyện đời thường.
Góp ý viết như người thật nhắn vội, khi thì nói thẳng chữ đúng, khi thì chỉ nói sai chỗ nào. Người đọc góp ý phải suy ra được đúng một cách sửa. Góp ý không nhắc tới tên loại lỗi hay mức.
Nếu có vài cách cắt cụm đều đúng quy ước thì liệt kê hết trong from và to, cách chuẩn nhất đứng đầu.

Ghi ra một mảng JSON: [{"line":"...","note":"...","type":"...","from":["..."],"to":["..."],"level":"..."}]
