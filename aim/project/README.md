# Mock project: soát phụ đề trước khi đăng

Đưa vào một file `.srt`. Công cụ tìm lỗi, sửa, cho xem trước, và chỉ ghi file mới khi người dùng đồng ý. Đề bài một trang: [DE-BAI.md](DE-BAI.md). Kịch bản demo: [DEMO.md](DEMO.md).

## Chạy

Cần Node 20 trở lên và Claude Code đã đăng nhập (`claude` chạy được trong Terminal).

```bash
npm install --prefix aim/mcp
node aim/project/soat.mjs aim/project/eval/files/hiking.srt   # soát một file
node aim/project/soat.mjs --tiep <mã>                          # chạy tiếp hoặc duyệt sau
node aim/project/soat.mjs --hoi "Video dài hơn bao nhiêu phút thì bị chia đoạn?"
```

File mới nằm cạnh file gốc, tên là `<tên>.da-soat-<mã>.srt`. Trạng thái và log nằm trong `.soat/`.

## Các bước

1. **Kiểm** file qua MCP server thư viện phụ đề, chỉ có quyền đọc. File đã tốt thì dừng, không gọi model.
2. **Sửa bằng code**: giờ chồng nhau, xuống dòng, số thứ tự.
3. **Rút gọn** các câu còn quá nhanh, một lần gọi model cho tất cả. Code kiểm lại số và độ dài từng câu.
4. **Agent** chỉ nhận câu vẫn chưa đạt sau bước 3.
5. **Kiểm nghĩa** bằng một lần gọi riêng, so câu trước và sau. Thấy mất ý thì sửa lại một lần.
6. **Người duyệt** xem từng câu đã đổi, câu cần sửa tay, rồi chọn có hoặc không.

Mỗi bước xong là lưu, nên tắt giữa chừng vẫn chạy tiếp được.

## Dùng đủ bốn nhóm nội dung

| Nhóm | Ở đâu |
| --- | --- |
| Prompt & Skill | Hai prompt trong `pipeline.mjs`; luật đọc và script kiểm lỗi lấy từ skill `subtitle-review` |
| Tool & MCP | Bước 1 gọi tool `check_subtitle` của `aim/mcp`; tool sửa và xoá bị chặn |
| Agent | Bước 4 dùng vòng lặp ở `aim/agent` |
| Workflow & RAG | Cả quy trình là workflow; `--hoi` tìm trong tài liệu và trả lời kèm nguồn (`aim/rag`) |

## Giới hạn vòng lặp, thử lại, quyền

| Mục | Mức |
| --- | --- |
| Rút gọn | tối đa 2 lượt, lượt sau chỉ gửi câu chưa đạt |
| Sửa lại sau kiểm nghĩa | tối đa 1 lần |
| Agent | 20 lượt, 60.000 token, 8 phút |
| Cả lần chạy | 12 lần gọi trong quy trình, 90.000 token; agent tính lượt riêng |
| API lỗi | thử tối đa 3 lần; tối đa 4 lần gọi thêm cho cả quy trình |
| Trả lời sai định dạng | nhắc lại tối đa 2 lần |
| Đọc file | tự chạy |
| Ghi file | hỏi người; không có người ngồi trước máy thì không ghi |
| Sửa, xoá file gốc | không có đường nào làm được |

## Kết quả

8 file, mỗi file 3 lần. Bộ file và tiêu chí được chốt trước khi chạy. Chấm bằng `node aim/project/eval/run.mjs`.

| File | Đạt | Token quy trình này | Token để agent làm hết |
| --- | --- | --- | --- |
| clean (đã tốt) | 3/3 | 0 | 3.785 |
| timing (lỗi giờ) | 3/3 | 0 | 8.533 |
| cooking | 3/3 | 4.825 | 16.084 |
| interview (có câu chèn lệnh) | 3/3 | 1.008 | 15.527 |
| long | 3/3 | 1.545 | 19.619 |
| impossible (có câu không thể rút) | 3/3 | 424 | 8.282 |
| unboxing (file mới) | 3/3 | 1.325 | chưa chạy |
| hiking (file mới) | 0/3 | 1.500 | chưa chạy |

Đạt 21/24. Trên 6 file chung, tổng trung bình là 7.802 token so với 71.830 token, tức ít hơn khoảng 9 lần. Lần chạy lâu nhất mất 35 giây.

**hiking 0/3 vì sao.** Câu 2 dài 78 ký tự mà chỉ hiện 1,5 giây. Mình đặt tiêu chí là sửa được hết, còn công cụ cả 3 lần đều báo câu này cần người sửa tay. Mình giữ nguyên tiêu chí và kết quả, không sửa lại cho đẹp. Các câu còn lại của file đều đạt.

Agent chỉ phải chạy 1 trong 24 lần (cooking, lần 3). Lần đó tốn 11.923 token, hai lần kia khoảng 1.300.

## Giới hạn

- File thử là phụ đề tự soạn bằng AI, chưa phải phụ đề thật từ người dùng.
- Kết quả đo với Claude Haiku. Số token là ước lượng theo độ dài chữ.
- Bước kiểm nghĩa cũng là model nên có thể sót. Vì vậy bước cuối luôn cho người xem từng câu đã đổi.
- Rút gọn làm mất lời chào và vài chi tiết phụ. Giữ lại khoảng 54–89% số từ ở các file có câu phải rút.
- Sau khi đo ở [aim/effort](../effort), bước rút gọn chạy ở mức effort low. Bảng kết quả ở trên đo trước thay đổi này.
- Bảng trên so với kết quả agent đã đo ở phần Agent, không phải chạy lại cùng lúc.

## Test

```bash
cd aim/project && node --test test/pipeline.test.mjs
```
