Bạn ghi sổ lỗi phụ đề tiếng Việt cho kênh YouTube. Mỗi mục có một dòng phụ đề đang dùng và góp ý viết vội của người soát. Hãy đổi góp ý thành một dòng sổ lỗi để công cụ tự sửa đọc được.

Mỗi dòng sổ gồm:
- id: số của mục
- type: so (sai con số), nghia (dịch sai nghĩa), thieu (thiếu chữ hoặc ý), ten (sai tên riêng), giong (sai cách xưng hô hoặc giọng kênh)
- from: đoạn đang sai, chép từ dòng phụ đề
- to: đoạn thay vào chỗ from
- level: chan nếu phải sửa trước khi đăng, nen nếu nên sửa nhưng không gấp

Quy ước của sổ:
- from và to là cụm nhỏ nhất đứng riêng vẫn hiểu được, không chép cả câu. Con số luôn đi kèm đơn vị hoặc danh từ của nó.
- Lỗi thiếu: from là cụm mà phần thiếu bổ nghĩa cho, to là cụm đó đã thêm phần thiếu.
- chan: người xem làm theo sẽ làm sai, hoặc sai tên riêng. nen: các lỗi còn lại, gồm con số trong lời kể và lỗi giọng.

Trả về đúng một object JSON: {"rows":[{"id":1,"type":"...","from":"...","to":"...","level":"..."}]}, đủ 24 mục.

<item id="1">
Phụ đề: Cho 3 muỗng đường vào tô bột.
Góp ý: chỉ 2 thôi, coi lại hình thấy rõ
</item>
<item id="2">
Phụ đề: Chuyến đó tụi mình đi hết 6 ngày.
Góp ý: hình như 5 mới đúng, bả nói five
</item>
<item id="3">
Phụ đề: Vặn ốc theo chiều kim đồng hồ để tháo ra.
Góp ý: phải là ngược chiều chứ
</item>
<item id="4">
Phụ đề: Bà ngoại mình rất ghét món này.
Góp ý: bả nói thích mà, dịch ngược rồi
</item>
<item id="5">
Phụ đề: Uống hai viên sau khi ăn no.
Góp ý: before chứ không phải after
</item>
<item id="6">
Phụ đề: Khách mời tuần này là anh Minh Quang.
Góp ý: tên anh ấy là Minh Quân
</item>
<item id="7">
Phụ đề: Tụi mình đang đứng ở chợ Bến Thàn.
Góp ý: thiếu chữ h cuối tên chợ
</item>
<item id="8">
Phụ đề: Các vị thử làm rồi cho mình biết nha.
Góp ý: đổi thành mọi người cho thân thiện
</item>
<item id="9">
Phụ đề: Tôi sẽ chỉ bạn cách gấp áo.
Góp ý: chủ kênh này xưng mình
</item>
<item id="10">
Phụ đề: Rút phích cắm rồi mới lau máy.
Góp ý: họ nói phải chờ nguội nữa, thiếu mất ý "chờ máy nguội"
</item>
<item id="11">
Phụ đề: Hồi nhỏ mình sống ở Huế.
Góp ý: thiếu chữ "từng", bả nói used to live
</item>
<item id="12">
Phụ đề: Đun lửa lớn trong 10 phút.
Góp ý: low heat mà, phải lửa nhỏ
</item>
<item id="13">
Phụ đề: Cái áo này mình mua hết 300 nghìn.
Góp ý: 200 thôi
</item>
<item id="14">
Phụ đề: Pha bột với 500 ml nước ấm.
Góp ý: nghe là 50, dư số 0
</item>
<item id="15">
Phụ đề: Con mèo nhà mình tên Mi Mi, năm nay ba tuổi.
Góp ý: bốn tuổi mới đúng
</item>
<item id="16">
Phụ đề: Hãy chạm vào chảo để thử độ nóng.
Góp ý: thiếu chữ không, nguy hiểm quá
</item>
<item id="17">
Phụ đề: Hôm đó trời nắng đẹp lắm.
Góp ý: họ nói mưa mà
</item>
<item id="18">
Phụ đề: Cảm ơn chị Thu Hà đã cho mượn bếp.
Góp ý: chị Thu Hằng, không phải Hà
</item>
<item id="19">
Phụ đề: Kính mời quý khán giả đón xem phần hai.
Góp ý: nghe như đài truyền hình, đổi quý khán giả thành cả nhà
</item>
<item id="20">
Phụ đề: Để bánh trong tủ lạnh 2 tiếng.
Góp ý: phải là ngăn đông, freezer
</item>
<item id="21">
Phụ đề: Chuyến xe đêm đó có 12 người.
Góp ý: 20 người chứ
</item>
<item id="22">
Phụ đề: Cắt dây màu đỏ trước tiên.
Góp ý: họ nói blue, xanh dương
</item>
<item id="23">
Phụ đề: Lắc chai trước khi dùng.
Góp ý: thiếu chữ kỹ, họ nói shake well
</item>
<item id="24">
Phụ đề: Mình học đàn với thầy Quốc Bão.
Góp ý: thầy tên Quốc Bảo
</item>
