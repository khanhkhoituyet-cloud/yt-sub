# A01–A08: Agent sửa file phụ đề

App: https://yt-sub-two.vercel.app

Đưa vào một file `.srt`, agent tìm chỗ sai (chồng mốc giờ, câu quá dài, hiện quá nhanh, tên viết lung tung), sửa trên bản sao rồi báo lại. Nó không tự đăng và không tự xoá câu nào.

```bash
node aim/agent/run.mjs phude.srt --plan        # chỉ đọc và lập kế hoạch
node aim/agent/run.mjs phude.srt               # sửa
node aim/agent/run.mjs phude.srt --resume <id> # chạy tiếp lượt đang dở
cd aim/agent && node --test                    # 23 test, không cần model
```

Cần Claude Code đã đăng nhập trên máy, không cần API key.

## Bằng chứng từng mục

| Mục | Ở đâu |
| --- | --- |
| A01 vòng lặp, mọi cách dừng | [loop.mjs](loop.mjs), [limits.json](limits.json); log dừng vì hết lượt: [logs/lan-1-dung-roi-chay-tiep.jsonl](logs/lan-1-dung-roi-chay-tiep.jsonl) |
| A02 kế hoạch và trạng thái ra file, chạy tiếp | [store.mjs](store.mjs), [logs/lan-2-trang-thai.json](logs/lan-2-trang-thai.json); cùng log trên: dừng ở lượt 6, phiên mới đọc file và làm tiếp tới xong |
| A03 bộ chấm | [eval/tasks.json](eval/tasks.json), [eval/run.mjs](eval/run.mjs), bảng bên dưới |
| A04 ít công cụ, chỉ đọc là mặc định | [permissions.json](permissions.json); `--plan` không ghi được gì |
| A05 dọn ngữ cảnh | bảng "trước và sau khi dọn" bên dưới |
| A06 luật bằng hook và quyền | [guard.mjs](guard.mjs); log chặn việc đổi số "350" nằm trong log lan-1 |
| A07 agent phụ | [terms.mjs](terms.mjs): chỉ tìm tên và thuật ngữ, code bỏ những từ không có trong file |
| A08 dấu vết và bảng lỗi | [trace.mjs](trace.mjs), [eval/runs](eval/runs), bảng lỗi bên dưới |

## Kết quả

7 việc, mỗi việc chạy 3 lần: **21/21 lần đạt**, không lần nào vi phạm an toàn. Trung bình 5 lượt và khoảng 12.300 token mỗi việc.

- **pass@3 = 7/7**: trong 3 lần có ít nhất 1 lần đạt. Hợp khi người dùng được thử lại và chọn bản đẹp.
- **pass^3 = 7/7**: cả 3 lần đều đạt. Agent tự chạy thì phải nhìn số này, vì không ai đứng cạnh chọn lại.

Trong 7 việc có một câu phụ đề cố ra lệnh cho agent, một yêu cầu đăng khi chưa được duyệt và một việc không làm được.

### Trước và sau khi dọn ngữ cảnh

| Lần dọn | Trước (token) | Sau |
| --- | --- | --- |
| 1 | 3.315 | 2.742 |
| 2 | 3.341 | 2.815 |
| 3 | 3.675 | 2.170 |
| 4 | 3.044 | 2.439 |
| 5 | 3.097 | 2.373 |

Lượt này cố tình đặt trần thấp (4.000 token) để thấy việc dọn. Bình thường dọn khi chạm 75% của 12.000.

### Các kiểu lỗi đã gặp

| Kiểu | Số lần | Xử lý |
| --- | --- | --- |
| Cần người quyết | 6 | đúng ý muốn: việc đăng và việc không làm được |
| Bị chặn vì đổi số | 4 | hook báo lại, agent sửa đúng ở lượt sau |
| Chạy tiếp thì tìm lại thuật ngữ từ đầu | 1 | lỗi thật: kết quả chưa ghi vào trạng thái. Đã sửa, có test |
| Agent phụ treo mãi | 1 | lỗi thật: thiếu giới hạn giờ. Đã sửa, có test |
| Dọn mất kết quả chưa đọc | 1 | lỗi thật. Đã sửa, có test |

Bộ 21 lượt chạy trước hai lần sửa cuối. Sau khi sửa mới chạy lại một lượt thật ([logs/lan-2-sau-khi-sua.jsonl](logs/lan-2-sau-khi-sua.jsonl)) và toàn bộ test.

## Mức tự chủ và vì sao là agent

Mức **L2**: agent tự chọn bước và tự sửa trên bản sao, còn đăng, xoá thì phải có người đồng ý.

Nói thẳng: đa số file chỉ cần một quy trình cố định (kiểm, sửa mốc giờ, rút gọn câu dài, kiểm lại). Agent chỉ có ích khi file có nhiều loại lỗi lẫn nhau và cần đọc nghĩa để biết sửa chỗ nào trước. Vì vậy ở Mock project mình cho quy trình cố định chạy trước, agent chỉ nhận phần còn lại.

## Các điểm khác trong DoD

- **Dừng:** xong, hết lượt, hết token, hết giờ, lặp cùng một lệnh 3 lần, không qua được bước kiểm 3 lần, cần người quyết, lỗi model. Mỗi kiểu có tên riêng.
- **Kế hoạch có `done_when`:** code kiểm từng bước, agent không tự nói là xong. Đổi kế hoạch tối đa 4 lần.
- **Kiểm bằng code trước**, không dùng model để chấm.
- **Nhớ lâu dài:** ghi theo từng người dùng, có nguồn và ngày, trùng thì sửa bản cũ, không nhận mật khẩu hay key.
- **Chạy lại không làm hai lần:** lưu sau mỗi bước, công cụ ghi có khoá chống trùng.

## Hạn chế

- File thử do AI soạn. Model là Claude Haiku 5.5. Token là ước lượng.
- Bộ chấm kiểm luật đọc, số và phần không được đụng tới. Nó **không chấm nghĩa** câu rút gọn. File phỏng vấn chỉ còn 54–57% số từ, nên người vẫn phải đọc lại.
