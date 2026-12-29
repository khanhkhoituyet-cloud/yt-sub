# R01–R02: Hỏi đáp trên tài liệu dự án

App: https://yt-sub-two.vercel.app

Hỏi một câu về YT Sub, nhận câu trả lời kèm trích dẫn đúng nguyên văn và số dòng. Tài liệu không có thì nói "Không tìm thấy trong tài liệu."

```bash
node aim/rag/ask.mjs "Video dài hơn bao nhiêu phút thì bị chia đoạn?"  # cần Claude Code đã đăng nhập
node aim/rag/ask.mjs --search "chia đoạn"                              # chỉ tìm, không gọi model
node aim/rag/eval/run.mjs retrieval                                    # đo recall@k
node aim/rag/eval/run.mjs                                              # bảng kết quả
node --test aim/rag/test/rag.test.mjs                                  # 14 test
```

## Cách làm

**Lấy** (retrieve) → **đưa vào prompt** (augment) → **viết câu trả lời** (generate).

- 12 tài liệu cắt thành 78 đoạn theo tiêu đề. Mỗi đoạn giữ tên file, số dòng, tên mục và ngày sửa cuối.
- Tìm bằng BM25 (so khớp từ), bỏ dấu nên gõ không dấu vẫn ra. Chỉ 5 đoạn hợp nhất được đưa vào prompt.
- Model phải chép câu trích trước rồi mới trả lời. Code kiểm câu trích có thật và số trong câu trả lời có trong câu trích. Sai hai lần thì trả "không tìm thấy".
- Chưa thấy thì được tìm lại bằng từ khác, tối đa 3 lần tìm.

## Ba câu trả lời có nguồn

**Phụ đề được lưu ở đâu?**

Phụ đề được lưu trên máy. Khi mở lại video, phụ đề không tốn thêm lượt.

> "Phụ đề được lưu trên máy, mở lại không tốn thêm lượt." ([docs/huong-dan.md:11](../../docs/huong-dan.md))

**Chủ video tắt nhúng thì xem bằng cách nào?**

Khi chủ video tắt phát trên trang khác, app không xem được video. Bạn bấm Mở trên YouTube để xem trên YouTube.

> "Chủ video đã tắt phát trên trang khác, nên không xem được trong app. Bạn vẫn có thể mở trên YouTube." ([docs/huong-dan.md:23](../../docs/huong-dan.md))

> "Bấm **Mở trên YouTube** để xem trên YouTube." ([docs/huong-dan.md:23](../../docs/huong-dan.md))

**Hai kết quả mâu thuẫn thì chốt dựa vào đâu?**

Khi hai kết quả mâu thuẫn, người ta chốt bằng ca kiểm tra, không chọn theo phiên nào giải thích hay hơn. Có thể chạy node aim/multi/conflict.mjs để so sánh.

> "Chốt bằng ca kiểm tra, không chốt theo phiên nào giải thích hay hơn: `node aim/multi/conflict.mjs <srt.js của A1> <srt.js của A2> src/lib/srt.js`." ([aim/multi/README.md:21](../../aim/multi/README.md))

Toàn bộ 30 câu: [eval/runs/v2](eval/runs/v2).

## Kết quả

| Tìm kiếm | recall@1 | recall@3 | recall@5 |
| --- | --- | --- | --- |
| 22 câu có đáp án | 13/22 | 19/22 | 20/22 |

| Câu trả lời | Prompt v1 | Prompt v2 |
| --- | --- | --- |
| Đúng, trong 22 câu có đáp án | 22/22 | 22/22 |
| Nói không tìm thấy, trong 8 câu không có đáp án | 8/8 | 8/8 |
| Mọi ý đều có trong câu trích (model khác kiểm) | 13/22 | 17/22 |
| Token mỗi câu (ước lượng) | 2.735 | 2.524 |

Hai câu bị tính là sót ở bước tìm vẫn được trả lời đúng, vì một README khác cũng có thông tin đó mà đáp án của mình chưa ghi. Vậy recall thật cao hơn bảng một chút.

Ở v1, model hay thêm ý đúng nhưng không trích. v2 thêm luật "ý nào cũng phải có câu trích". Luật này được sửa sau khi xem kết quả trên chính 22 câu đó, nên con số 17/22 có thể hơi đẹp hơn thực tế.

## Khi nào dùng cách nào

- **Đưa hết tài liệu vào prompt:** bộ này chỉ cỡ 12.000 token nên làm vậy cũng được và đơn giản hơn. RAG có lợi khi tài liệu lớn hơn nhiều, hay đổi, hoặc cần chỉ ra nguồn từng câu. Ở đây RAG tốn khoảng 2.500 token mỗi câu.
- **RAG thường:** tìm một lần rồi trả lời. Hợp với câu hỏi một ý.
- **Agentic RAG:** model tự tìm tiếp khi chưa đủ. Hợp với câu hỏi nhiều ý, xem mục dưới.

| Xét gì | Đưa hết vào prompt | Tìm rồi mới đưa |
| --- | --- | --- |
| Cỡ tài liệu | bộ này khoảng 12.000 token, vẫn vừa | cần khi tài liệu lớn hơn nhiều |
| Tốc độ, chi phí | đọc lại cả bộ cho mỗi câu | khoảng 2.500 token mỗi câu |
| Câu ra lệnh giấu trong tài liệu | model đọc hết nên dễ gặp hơn | chỉ gặp nếu nằm trong đoạn được chọn |
| Rủi ro | khó chỉ ra nguồn từng câu | có thể tìm sót đoạn đúng |

**Mình chọn tìm rồi mới đưa** vì cần câu trích kiểm được. Nếu chỉ cần hỏi nhanh trên bộ nhỏ này thì đưa hết vào prompt đơn giản hơn.

## Câu hỏi nhiều ý và luật dừng

[deep.mjs](deep.mjs) tách câu hỏi thành tối đa 3 ý, tìm nhiều lần, và dừng theo luật trong code:

- Một ý đủ khi có câu trích thật từ **ít nhất 2 tài liệu khác nhau**.
- Cả lượt dừng khi mọi ý đều đủ, khi **hết 6 lượt tìm**, hoặc khi model không còn từ khoá mới.
- Ý chỉ có một nguồn thì câu trả lời ghi rõ. Không có nguồn thì nói không tìm thấy.

Thử 3 câu, chạy một lần trên Claude Haiku ngày 29/12/2026 ([câu hỏi](eval/deep.json), [kết quả](eval/runs/deep)):

| Câu | Dừng vì | Kết quả |
| --- | --- | --- |
| Key và phụ đề được lưu ở đâu? | đủ 2 tài liệu mỗi ý, sau 2 lượt tìm | đúng |
| Hai bài điều phối và nhiều phiên kết luận gì, tốn thêm bao nhiêu? | hết từ khoá mới, sau 5 lượt tìm | đúng, ghi rõ hai ý mới có một nguồn |
| Bao nhiêu người dùng, doanh thu bao nhiêu? | hết từ khoá mới, sau 4 lượt tìm | không tìm thấy |

Trường hợp hết 6 lượt tìm mới được kiểm bằng test, chưa gặp trong ba câu này.

## Tài liệu mâu thuẫn

README ghi video trên 25 phút mới chia đoạn, chỗ khác ghi 12 phút. Model trả lời 12 phút, đúng với code. Lỗi trong README được sửa ở [PR 2](https://github.com/khanhkhoituyet-cloud/yt-sub/pull/2).

## Khái niệm, nói ngắn gọn

- **R01, trả lời có căn cứ.** RAG là một quy trình ba bước: tìm đoạn liên quan, thêm vào prompt, rồi viết câu trả lời từ các đoạn đó. Kho tài liệu chỉ là đầu vào. Cất PDF vào một chỗ thì chưa phải là RAG.
- **R02, chấm RAG.** Chấm riêng hai phần. Phần tìm: đoạn đúng có nằm trong k kết quả đầu không (recall@k). Phần trả lời: có bám câu trích không, trích có đúng không, và biết nói không tìm thấy không. Chấm riêng thì mới biết sai ở chỗ nào.
- **Khi nào cần RAG:** khi câu trả lời nằm trong tài liệu riêng hoặc hay đổi mà model không biết, và người đọc cần kiểm được nguồn. Skill có ít tài liệu thì để trong `references/` là đủ. Luật bắt buộc thì để trong prompt hoặc code, vì bước tìm có thể sót.

## Hai tình huống mẫu

**R01: trợ lý cho người mới vào dự án.** Người mới hỏi "xin quyền vào repo thế nào". Bước tìm lấy ra mục đó trong tài liệu nội bộ. Model chỉ trả lời từ đoạn đó và kèm trích dẫn, để người mới bấm vào đọc bản gốc. Không có bước tìm thì model trả lời theo thói quen chung, dễ sai với dự án này. Không có trích dẫn thì người mới không biết câu nào tin được.

**R02: hỏi một chính sách không có trong tài liệu.** Ví dụ "được nghỉ phép mấy ngày khi chuyển nhà" mà không tài liệu nào ghi. Bước tìm vẫn trả về vài đoạn gần giống về nghỉ phép. Hệ thống tốt phải thấy không có câu nào trả lời được, và nói không tìm thấy, không suy ra từ đoạn gần giống. Vì vậy bộ thử phải có câu không có đáp án, bài này có 8 câu.

## Hạn chế

- BM25 chỉ so từ. Tài liệu viết tiếng Anh mà hỏi tiếng Việt thì dễ trượt: câu q18 không tìm ra bảng luật đọc bằng tiếng Anh. Muốn khá hơn cần tìm theo nghĩa (embedding), bài này chưa có vì cần thêm API.
- Câu hỏi do AI soạn. Trước khi chạy model có sửa ba đáp án sai: hai câu tưởng có đáp án nhưng tài liệu không ghi, một câu chỉ nhầm nguồn.
- Trả lời đúng được chấm bằng từ khoá. Model là Claude Haiku 5.5.
