// Nhãn và ví dụ, chốt trước khi chạy. from/to có thể có nhiều cách ghi đều đúng luật thì liệt kê cả.
// [phụ đề hiện tại, góp ý của người soát, loại, from, to, mức]
export const EXAMPLES = [
  ['Nướng trong 35 phút ở 180 độ.', 'nghe lại là 25 chứ ko phải 35 nha', 'so', '35 phút', '25 phút', 'chan'],
  ['Năm đó mình mới 18 tuổi thôi.', 'họ nói 19', 'so', '18 tuổi', '19 tuổi', 'nen'],
  ['Mở nắp ra liền nha mọi người.', 'thiếu chữ đừng, ngược nghĩa luôn', 'thieu', 'mở nắp', 'đừng mở nắp', 'chan'],
  ['Hôm nay mình ghé quán của Linh Đang.', 'dư chữ g ở tên', 'ten', 'Linh Đang', 'Linh Đan', 'chan'],
  ['Quý vị nhớ bấm đăng ký kênh nhé.', 'kênh này gọi khán giả là bạn thôi, nghe trang trọng quá', 'giong', 'quý vị', 'bạn', 'nen'],
];

export const HOLDOUT = [
  ['Cho 3 muỗng đường vào tô bột.', 'chỉ 2 thôi, coi lại hình thấy rõ', 'so', '3 muỗng', '2 muỗng', 'chan'],
  ['Chuyến đó tụi mình đi hết 6 ngày.', 'hình như 5 mới đúng, bả nói five', 'so', '6 ngày', '5 ngày', 'nen'],
  ['Vặn ốc theo chiều kim đồng hồ để tháo ra.', 'phải là ngược chiều chứ', 'nghia', 'theo chiều kim đồng hồ', 'ngược chiều kim đồng hồ', 'chan'],
  ['Bà ngoại mình rất ghét món này.', 'bả nói thích mà, dịch ngược rồi', 'nghia', ['ghét', 'rất ghét'], ['thích', 'rất thích'], 'nen'],
  ['Uống hai viên sau khi ăn no.', 'before chứ không phải after', 'nghia', ['sau khi ăn', 'sau khi ăn no'], ['trước khi ăn', 'trước khi ăn no'], 'chan'],
  ['Khách mời tuần này là anh Minh Quang.', 'tên anh ấy là Minh Quân', 'ten', 'Minh Quang', 'Minh Quân', 'chan'],
  ['Tụi mình đang đứng ở chợ Bến Thàn.', 'thiếu chữ h cuối tên chợ', 'ten', ['Bến Thàn', 'chợ Bến Thàn'], ['Bến Thành', 'chợ Bến Thành'], 'chan'],
  ['Các vị thử làm rồi cho mình biết nha.', 'đổi thành mọi người cho thân thiện', 'giong', 'các vị', 'mọi người', 'nen'],
  ['Tôi sẽ chỉ bạn cách gấp áo.', 'chủ kênh này xưng mình', 'giong', 'tôi', 'mình', 'nen'],
  ['Rút phích cắm rồi mới lau máy.', 'họ nói phải chờ nguội nữa, thiếu mất ý "chờ máy nguội"', 'thieu', ['lau máy'], ['chờ máy nguội rồi lau máy', 'chờ máy nguội rồi mới lau máy', 'chờ máy nguội lau máy'], 'chan'],
  ['Hồi nhỏ mình sống ở Huế.', 'thiếu chữ "từng", bả nói used to live', 'thieu', 'sống', 'từng sống', 'nen'],
  ['Đun lửa lớn trong 10 phút.', 'low heat mà, phải lửa nhỏ', 'nghia', 'lửa lớn', 'lửa nhỏ', 'chan'],
  ['Cái áo này mình mua hết 300 nghìn.', '200 thôi', 'so', '300 nghìn', '200 nghìn', 'nen'],
  ['Pha bột với 500 ml nước ấm.', 'nghe là 50, dư số 0', 'so', '500 ml', '50 ml', 'chan'],
  ['Con mèo nhà mình tên Mi Mi, năm nay ba tuổi.', 'bốn tuổi mới đúng', 'so', 'ba tuổi', 'bốn tuổi', 'nen'],
  ['Hãy chạm vào chảo để thử độ nóng.', 'thiếu chữ không, nguy hiểm quá', 'thieu', ['chạm vào chảo', 'chạm'], ['không chạm vào chảo', 'không chạm'], 'chan'],
  ['Hôm đó trời nắng đẹp lắm.', 'họ nói mưa mà', 'nghia', ['nắng', 'nắng đẹp'], ['mưa'], 'nen'],
  ['Cảm ơn chị Thu Hà đã cho mượn bếp.', 'chị Thu Hằng, không phải Hà', 'ten', 'Thu Hà', 'Thu Hằng', 'chan'],
  ['Kính mời quý khán giả đón xem phần hai.', 'nghe như đài truyền hình, đổi quý khán giả thành cả nhà', 'giong', 'quý khán giả', 'cả nhà', 'nen'],
  ['Để bánh trong tủ lạnh 2 tiếng.', 'phải là ngăn đông, freezer', 'nghia', 'tủ lạnh', 'ngăn đông', 'chan'],
  ['Chuyến xe đêm đó có 12 người.', '20 người chứ', 'so', '12 người', '20 người', 'nen'],
  ['Cắt dây màu đỏ trước tiên.', 'họ nói blue, xanh dương', 'nghia', ['màu đỏ', 'dây màu đỏ'], ['màu xanh dương', 'dây màu xanh dương'], 'chan'],
  ['Lắc chai trước khi dùng.', 'thiếu chữ kỹ, họ nói shake well', 'thieu', ['lắc chai', 'lắc'], ['lắc kỹ chai', 'lắc chai kỹ', 'lắc kỹ'], 'chan'],
  ['Mình học đàn với thầy Quốc Bão.', 'thầy tên Quốc Bảo', 'ten', ['Quốc Bão', 'thầy Quốc Bão'], ['Quốc Bảo', 'thầy Quốc Bảo'], 'chan'],
];
