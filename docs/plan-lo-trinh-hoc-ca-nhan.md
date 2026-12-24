# Kế hoạch cá nhân hóa lộ trình học

**Ưu tiên xây dựng bằng thuật toán.** Máy chủ lập lịch, điều chỉnh bài bù, nhắc học và tính biểu đồ từ giáo trình, quyền học và tiến độ đã lưu. Học viên biết hôm nay cần học gì và có thể đổi nhịp khi bận. Admin thấy những ai cần hỗ trợ và các ngày chưa đạt mục tiêu.

**Phase 2 bổ sung phân tích kinh doanh ngay trong Admin Portal.** Admin có thể chọn một khóa để xem bao nhiêu lượt truy cập, bao nhiêu người quay lại, bao nhiêu tài khoản đang yêu thích, bao nhiêu lượt quan tâm dẫn tới đăng ký và bao nhiêu học viên thực sự bắt đầu học. Phần nhắc học, học bù và biểu đồ Student vẫn thuộc Phase 2. Phase 3 tập trung vào tiến độ học tập và hỗ trợ từng học viên.

**Lưu lịch sử từ lần sử dụng đầu tiên.** Với mỗi thay đổi, hệ thống cần trả lời được học viên đã có kế hoạch gì, điều gì thực sự xảy ra, vì sao hệ thống đưa ra đề xuất, học viên phản hồi thế nào và kết quả sau đó ra sao. Dùng PostgreSQL hiện có để lưu trạng thái hiện tại và lịch sử. Hai phía dùng chung cách tính.

**Bản đầu chạy độc lập với AI.** Chưa cần huấn luyện mô hình, gọi dịch vụ AI hay xây kho dữ liệu riêng. Sau này AI có thể giải thích kết quả và gợi ý cách học. Máy chủ vẫn kiểm tra quyền, tính lịch và ghi nhận kết quả. Học viên quyết định việc đổi mục tiêu.

Đây là kế hoạch cho phần tự học trong Student Portal. Các số liệu minh họa, giờ nhắc và ngưỡng gợi ý dưới đây cần được kiểm chứng khi chạy thử.

**Cập nhật 22/12/2026:** đã bổ sung mã cho Phase 2A, 2B, báo cáo admin Phase 3 và quy tắc Phase 4, tiếp nối phần lập lịch/học hằng ngày đã có. Test API cục bộ khớp ví dụ kinh doanh và tiến độ; cổng nghiệm thu trực tiếp trong Portal vẫn mở vì cơ chế phê duyệt tự động chặn khởi động máy chủ Portal. Xem [kết quả, migration và các cổng còn mở](acceptance-lo-trinh-remaining.md). Chưa phát hành lên VPS; phần AI ở mục 8 vẫn là giai đoạn tương lai có điều kiện.

## 1. Một ngày học của An

An còn 20 bài, muốn học xong trong 4 ngày học và chọn tối đa 5 bài mỗi ngày. Hệ thống xếp 5 bài cho hôm nay. Sau khi An đánh dấu xong bài thứ tư, ngay dưới danh sách sẽ hiện lời nhắc nhỏ.

> **Bạn đã hoàn thành 4/5 bài hôm nay.** Còn bài “Đọc tệp CSV và tổng hợp dữ liệu”. Bạn có muốn học tiếp không?
>
> **Học tiếp** · Để buổi sau · Ẩn hôm nay

| An làm gì? | Hệ thống phản hồi thế nào? |
| --- | --- |
| Chọn **Học tiếp** | Mở đúng bài còn thiếu. Sau khi máy chủ ghi nhận 5/5, lời nhắc biến mất và hiện “Bạn đã hoàn thành mục tiêu hôm nay”. |
| Chọn **Để buổi sau** | Ngừng nhắc hôm nay. Cho An xem lịch dự kiến gồm **1 bài bù + 4 bài mới** ở ngày học kế tiếp. Ngày dự kiến hoàn tất lùi một buổi nếu An giữ mức 5 bài/ngày. |
| Chọn **Ẩn hôm nay** | Giữ nguyên danh sách để An tự quay lại. Không nhắc lại trên thiết bị khác. |
| Không phản hồi | Cuối ngày chốt 4/5. Nếu bài vẫn chưa xong, ưu tiên nó trong buổi kế tiếp. Bỏ qua ngày nghỉ. |

Nếu An học nốt trước khi hết ngày, kể cả sau khi chọn để buổi sau, hệ thống ghi 5/5 và bỏ bài đó khỏi lịch bù. Nếu An học bù ngày hôm sau, hôm trước vẫn là 4/5. Tiến độ toàn khóa chỉ tăng một lần cho bài này.

## 2. Cách tạo và điều chỉnh lộ trình

1. **Chọn đích đến.** Học viên chọn một khóa muốn hoàn thành hoặc kỹ năng muốn đạt và cho biết mình đã biết gì. Dựa vào [dữ liệu khóa học trong Catalog](../packages/contracts/src/catalog.ts), đề xuất các khóa đã có quyền học theo mục tiêu, kỹ năng còn thiếu và thứ tự tiên quyết. Giải thích ngắn vì sao mỗi khóa có mặt. Nếu thiếu dữ liệu, để học viên chọn thứ tự. Có thể bỏ qua thiết lập và tiếp tục tự học.
2. **Chọn nhịp học.** Học viên xác nhận các khóa, ngày bắt đầu, ngày muốn hoàn tất, những ngày rảnh trong tuần, số bài tối đa mỗi ngày và giờ nhắc. Hệ thống lấy bài đã xuất bản theo thứ tự giáo trình, bỏ qua bài đã hoàn thành trên máy chủ. Nếu thiếu khóa tiên quyết thì báo rõ trước khi xếp. Không tự mở quyền học hoặc coi kỹ năng tự khai là bài đã xong.
3. **Chia bài theo ngày.** Với số bài còn lại `R`, số ngày học còn lại đến hạn `D` và giới hạn chung mỗi ngày `C`, xếp `min(C, ceil(R / D))` bài rồi tính lại cho ngày kế tiếp. Chỉ nhận `C` là số nguyên dương. Khi hết bài thì dừng. Nếu hết ngày hoặc `R > C × D`, cần ít nhất `ceil(R / C)` buổi tính từ hiện tại. Hiện ngày hoàn tất sớm nhất theo lịch rảnh và cho chọn thêm buổi, tăng giới hạn hoặc dời mục tiêu. Nếu chưa chọn ngày rảnh, yêu cầu chọn trước khi tính ngày hoàn tất.
4. **Xem trước và xác nhận.** Hiện 7 ngày tới và ngày dự kiến hoàn tất. Lịch tự học nằm cạnh lịch lớp, có nhãn riêng. Đổi lịch tự học không làm thay đổi giờ học với giảng viên. Nếu ngày dự kiến vượt hạn quyền học, cảnh báo và chỉ xếp trong thời gian có quyền.
5. **Điều chỉnh theo thực tế.** Chốt danh sách khi bắt đầu ngày học, kể cả khi học viên không đăng nhập. Ưu tiên bài còn thiếu ở ngày học kế tiếp, dời bài mới khi cần. Nếu học trước, loại bài đã xong khỏi lịch tương lai. Giữ nguyên mục tiêu hôm nay để tránh tự tăng khối lượng giữa buổi.

**Ví dụ cùng một khóa có 20 bài**

| Học viên | Đã học | Số ngày có thể học | Giới hạn mỗi ngày | Gợi ý |
| --- | ---: | ---: | ---: | --- |
| An | 0 | 4 | 5 | 5 bài/ngày trong 4 ngày |
| Bình | 8 | 6 | 3 | Bắt đầu từ bài chưa xong đầu tiên, 2 bài/ngày trong 6 ngày |
| Chi | 0 | 4 | 3 | Học được 12 bài trong 4 ngày. Cần thêm 3 ngày học hoặc tăng lên 5 bài/ngày. |

### Quy tắc điều chỉnh theo tiến độ

**Mỗi ngày**, hệ thống tự xếp lại các bài chưa học trong giới hạn đã chọn. Việc này chỉ thay đổi danh sách tương lai và ngày hoàn tất dự kiến. Hạn mong muốn, số bài tối đa và ngày nghỉ chỉ đổi khi học viên xác nhận.

**Sau 2 ngày học liên tiếp chưa đạt**, nếu còn thiếu bài, hiển thị lựa chọn xem lại lịch và đưa học viên vào danh sách cần hỗ trợ. Ngày nghỉ và ngày tạm dừng không tính là ngày chưa đạt. Từ giai đoạn 4, hệ thống có thể gợi ý cụ thể “Hai buổi vừa rồi bạn học được 3/5 bài mỗi buổi. Bạn muốn thử lịch 3 bài/ngày trong tuần tới không?”. Nếu chưa xong bài nào, đề nghị chọn lại ngày rảnh hoặc tạm dừng.

**Mỗi tuần**, tính tỷ lệ bằng tổng lượt bài trong lịch hoàn thành đúng ngày chia cho tổng lượt bài đã xếp của tối đa 7 ngày học gần nhất đã chốt. Chỉ đánh giá khi có ít nhất 5 ngày hợp lệ trong cùng chế độ học. Loại ngày nghỉ, tạm dừng, ngày không có bài và ngày thiếu dữ liệu. Ngày có lịch nhưng học viên không đăng nhập vẫn tính nếu hệ thống xác nhận dữ liệu đầy đủ.

| Tỷ lệ chưa làm tròn | Phản hồi đề xuất |
| --- | --- |
| Từ 90% | Nếu không còn bài thiếu và còn đủ bài để học nhanh hơn, cho xem phương án tăng 1 bài/ngày. |
| Từ 70% đến dưới 90% | Giữ nhịp hiện tại. Ưu tiên hoàn thành bài còn thiếu. |
| Dưới 70% | Đề xuất mức gần với số bài đã hoàn thành trung bình mỗi ngày, làm tròn lên. Nếu cả kỳ chưa học, đề nghị chọn lại ngày rảnh. |

Ưu tiên yêu cầu hỗ trợ sau hai ngày chưa đạt. Mỗi lần chỉ hiện một đề xuất, kèm số liệu, lý do và ngày hoàn tất trước/sau. Bỏ qua phương án trùng với lịch hiện tại và không lặp lại đề xuất đã từ chối trong cùng kỳ. Khi học viên đổi nhịp, bắt đầu kỳ đánh giá mới.

**Ôn tập theo kỹ năng.** Nếu hai lần làm quiz gần nhất cùng có câu sai thuộc một kỹ năng đã được gắn nhãn, gợi ý bài ôn liên quan mà học viên còn quyền xem. Chỉ xếp bài ôn vào lịch khi học viên đồng ý, trong giới hạn ngày. Tách lượt ôn khỏi số bài mới hoàn thành. Khi câu hỏi chưa có nhãn, chỉ hiển thị kết quả quiz.

## 3. Nhắc nhẹ, đúng thời điểm

- **Trong lúc học**, luôn có danh sách và số bài đã xong. Khi còn đúng một bài, hiển thị tên bài và nút học tiếp ngay tại chỗ. Không bật cửa sổ che bài học, không phát âm thanh.
- **Đến giờ đã chọn**, nếu còn bài thì hiển thị một lời nhắc trong cổng học viên. Giờ gợi ý là 20h theo giờ Việt Nam. Nếu đang có lời nhắc dưới danh sách, cập nhật ngay tại đó. Gộp các khóa vào một lần nhắc chủ động mỗi tài khoản mỗi ngày. Nếu còn nhiều bài, dẫn đến danh sách theo thứ tự ưu tiên.
- **Khi đóng web**, bản đầu chỉ hiện nhắc khi học viên quay lại trong ngày sau giờ đã chọn. Không dồn thông báo cũ sang hôm sau. Có thể bổ sung email khi học viên chủ động bật và kênh gửi thật đã được kiểm chứng.
- **Trước khi nhắc**, kiểm tra lại quyền học, trạng thái tạm dừng, lựa chọn ẩn hoặc để buổi sau và số bài còn thiếu. Không nhắc khi đủ bài, ngày nghỉ, đang học chính bài cuối, hết quyền hoặc chưa đọc được tiến độ. Cho đổi giờ hoặc tắt nhắc trong cài đặt.

## 4. Biểu đồ của học viên

Giữ mục tiêu hôm nay ở `/student`, lịch sắp tới ở `/student/lich-hoc` và phần phân tích ở `/student/tien-do`. Có bộ lọc 7 ngày, 30 ngày và theo khóa.

| Biểu đồ | Câu hỏi học viên cần trả lời | Khi chọn một điểm dữ liệu |
| --- | --- | --- |
| Thanh tiến độ hôm nay | Mình đã làm được bao nhiêu trong số bài cần học? Ví dụ 4/5, tương đương 80%. | Mở danh sách, đưa bài chưa xong lên đầu. |
| Cột ghép theo ngày | Mỗi ngày có bao nhiêu bài trong kế hoạch và bao nhiêu bài đã xong trong danh sách đó? | Xem bài đã xong, còn thiếu, được xếp học bù và bài học trước. |
| Đường tích lũy theo khóa | Mình đang ở đâu so với lịch đã xác nhận? | So sánh số bài riêng biệt đã hoàn thành với mục tiêu tích lũy, xem ngày dự kiến về đích. |
| Thanh ngang theo khóa | Khóa nào còn nhiều bài nhất? | Mở bài kế tiếp của khóa đã chọn. |

Giữ biểu đồ **Hoạt động tự học** hiện có để phản ánh cả bài ngoài kế hoạch. Ví dụ học xong 4 bài được giao và 1 bài của tuần sau thì hoạt động là 5 bài, mục tiêu hôm nay vẫn là 4/5. Chưa có dữ liệu thời lượng đáng tin cậy thì chỉ hiển thị số bài.

## 5. Biểu đồ của admin

### 5.1. Phase 2 · Hiệu quả kinh doanh theo khóa học

Thêm mục **Phân tích khóa học** trong Admin Portal, có đường dẫn từ trang Tổng quan. Mở đầu bằng các số liệu **Lượt xem**, **Người xem ước tính**, **Đang yêu thích**, **Đăng ký đã xác nhận** và **Tiền thu ròng**. Mỗi số có chênh lệch với kỳ trước cùng độ dài. Chọn một khóa trong bảng xếp hạng để lọc toàn bộ biểu đồ và xem các gói của khóa đó.

**Bộ lọc** gồm 7, 30, 90 ngày hoặc khoảng tùy chọn theo giờ Việt Nam, khóa, gói, nguồn truy cập và chi nhánh theo quyền. Mặc định 30 ngày. Hiện thời điểm cập nhật, số ngày đủ dữ liệu và đơn vị trên từng biểu đồ. Nếu chỉ số không hỗ trợ một bộ lọc, ghi rõ phạm vi hoặc ẩn chỉ số đó. Không gán số liệu toàn trung tâm cho một chi nhánh.

| Câu hỏi của admin | Biểu đồ và số liệu | Hành động có thể cân nhắc |
| --- | --- | --- |
| Khóa nào đang thu hút sự chú ý? | Đường theo ngày cho lượt xem và số người xem ước tính. Thanh ngang xếp hạng khóa theo một trong hai chỉ số. | So sánh độ phủ của khóa mới với khóa cùng chủ đề. |
| Một người thường xem khóa bao nhiêu lần? | Cột phân nhóm người xem 1 lần, 2–3 lần và từ 4 lần. Hiện số lượt trung bình và tỷ lệ quay lại ở phiên khác. | Kiểm tra thông tin học phí, đầu ra và lịch lớp ở khóa được xem lại nhiều nhưng ít đăng ký. |
| Có bao nhiêu người thích khóa? | Đường biểu diễn số tài khoản còn yêu thích cuối mỗi ngày. Cột riêng cho lượt thêm và bỏ yêu thích trong kỳ. | Ưu tiên khảo sát nhu cầu mở lớp cho khóa có nhiều người thích nhưng thường hết chỗ. |
| Học viên dừng ở đâu khi đăng ký? | Phễu từ xem gói có chỗ → xem lại thông tin đăng ký → tạo đơn → xác nhận đăng ký. Hiện số lượng, tỷ lệ qua từng bước và số rời đi. | Phân biệt ít người bắt đầu đăng ký với nhiều đơn chưa được xác nhận. |
| Nhu cầu nào chưa được đáp ứng? | Cột chồng theo khóa cho lượt xem khi còn chỗ, hết chỗ, chưa có lớp hoặc tạm ngừng bán. Hiện riêng trường hợp chưa tải được lịch. | Cân nhắc bổ sung lớp hoặc xử lý lỗi tải lịch. |
| Kênh nào mang lại đăng ký? | Thanh ngang so sánh trang chủ, danh mục, tìm kiếm, tư vấn, nguồn trực tiếp và chưa rõ nguồn. Hiện số lượt xem đủ điều kiện và tỷ lệ đăng ký theo cùng cách tính. | So sánh nguồn có nhiều lượt xem với nguồn có nhiều đăng ký đã xác nhận. |
| Khóa nào thực sự mang lại tiền thu? | Cột theo khóa cho tiền đã nhận và đã hoàn, kèm số thu ròng bằng tiền nhận trừ tiền hoàn trong kỳ. | Đối chiếu với số đơn xác nhận và kiểm tra khóa có số tiền hoàn tăng. |
| Sau khi đăng ký, học viên có vào học không? | Cột theo khóa cho tỷ lệ bắt đầu học trong 7 ngày sau khi quyền có hiệu lực và phân bố số phiên học mỗi học viên. | Xem lại hướng dẫn vào học ở khóa có nhiều đăng ký nhưng ít người bắt đầu. |

**Cách đọc một khóa mẫu trong 30 ngày** · Dữ liệu minh họa, mọi hành trình trong ví dụ đã đủ thời gian theo dõi.

```text
1.200 lượt xem     800 người xem ước tính     1,5 lượt/người
  120 tài khoản đang yêu thích cuối kỳ (đầu kỳ 100, thêm 30, bỏ 10)

Tần suất xem                            Phễu đăng ký của gói còn chỗ
1 lần       ███████████  550            Xem gói đủ điều kiện   500
2–3 lần     ████         200            Xem lại thông tin      100   20% bước trước
Từ 4 lần    █             50            Tạo đơn                 60   60% bước trước
                                        Đăng ký xác nhận        45   75% bước trước
```

Trong ví dụ, 250/800 người xem từ hai lần trở lên, tương đương **31,25%**. Tỷ lệ đăng ký của nhóm đủ điều kiện là **45/500 = 9%**. Người dùng có thể đăng ký mà không bấm yêu thích. Nếu số lượt xem cao nhưng nhiều lượt rơi vào lúc hết chỗ, admin nên xem lại năng lực mở lớp trước khi đánh giá hiệu quả nội dung giới thiệu.

### 5.2. Quy tắc đo lường của Phase 2

1. **Lượt xem trang giới thiệu.** Ghi khi nội dung chi tiết gói đã tải thành công và thực sự hiển thị ở tab đang mở. Mỗi lần chủ động vào trang có một mã lượt xem. Không tính tải trước liên kết, gọi API nền, hiển thị thẻ ở danh mục, tải lại cùng lượt, mở lại tab hoặc gửi lại sự kiện. Rời trang rồi chủ động quay lại là một lượt mới. Loại truy cập kiểm thử, nhân viên nội bộ và bot nhận diện được.
2. **Người xem và tần suất.** Đếm tài khoản khác nhau trong cả kỳ. Với khách chưa đăng nhập, dùng mã trình duyệt ngẫu nhiên khi được phép. Hiện riêng hai nhóm và ghi rõ tổng là ước tính vì một người có thể dùng nhiều thiết bị. Không cộng số người riêng biệt của từng ngày hoặc từng gói. Lượt trung bình chỉ dùng các lượt có mã phân biệt người xem. Một phiên mới bắt đầu sau 30 phút không hoạt động. Tỷ lệ quay lại bằng số người có từ hai phiên xem khóa chia số người xem có mã trong kỳ.
3. **Yêu thích.** Thêm nút trái tim có nhãn “Yêu thích” trên thẻ khóa và trang chi tiết. Khách được mời đăng nhập rồi trở lại đúng khóa để xác nhận. Mỗi tài khoản học viên có tối đa một trạng thái yêu thích cho mỗi `courseId`, đồng bộ trên mọi gói và thiết bị. Chỉ ghi khi trạng thái thực sự đổi. Bỏ thích làm giảm số đang thích. Thích lại vẫn chỉ tính một tài khoản. Đây là lựa chọn chủ động, không suy từ lượt xem, đánh dấu bài học hay điểm quiz.
4. **Phễu có cùng mẫu số.** Mỗi cặp người xem có mã và gói học được tính một lần tại lần xem đủ điều kiện đầu tiên trong kỳ. Gói phải đang bán và có lớp còn chỗ ở thời điểm đó. Theo dõi các bước theo đúng thứ tự trong 7 ngày từ lượt xem này, mỗi bước chỉ tính một lần. Gắn nguồn theo lần xem đầu đó. Dùng bản xem trước đăng ký thành công, đơn do máy chủ tạo và sự kiện xác nhận từ Enrollment. Tổng theo khóa khử trùng theo người và khóa, giữ chuỗi bước hợp lệ trong cùng một gói. Tách hành trình chưa đủ 7 ngày, đơn không ghép được nguồn và khóa học mở không có bước mua. Không có mẫu số thì hiển thị “Chưa đủ dữ liệu”.
5. **Đơn và dòng tiền.** Thẻ số đơn đếm từng đăng ký theo ngày xác nhận. Phễu đếm người theo ngày bắt đầu hành trình nên hai con số có thể khác nhau. Dùng khoản nhận và hoàn do Payment ghi nhận theo ngày phát sinh, liên kết về đúng đăng ký và gói. Không lấy giá niêm yết nhân lượt mua. Khoản chưa phân bổ hiển thị riêng khi đối chiếu toàn trung tâm. Tách dữ liệu mô phỏng khỏi dữ liệu thật.
6. **Truy cập để học.** Đếm riêng phiên có hoạt động học hợp lệ trên máy chủ sau khi có quyền, gộp lần mở nhiều bài cùng khóa trong một phiên. Với tỷ lệ bắt đầu học, mẫu số là học viên được cấp quyền qua đăng ký đã xác nhận, có học liệu đo được và đã đủ 7 ngày quan sát. Tử số là số người trong nhóm có hoạt động học trong 7 ngày đầu. Chỉ thống kê theo nhóm, không công bố lịch sử duyệt web của từng cá nhân.

### 5.3. Phase 3 · Tiến độ học tập và hỗ trợ học viên

Thêm mục **Tiến độ học tập** trong Dashboard. Lọc theo khoảng ngày, chi nhánh, lớp và khóa. Cho chọn cột hoặc nhóm để mở danh sách học viên thuộc phạm vi quản lý, sau đó xem lịch từng ngày và bài còn thiếu.

| Biểu đồ | Cách tính và mục đích |
| --- | --- |
| Cột chồng theo ngày | Mỗi học viên có lịch trong phạm vi lọc thuộc đúng một nhóm gồm đạt đủ, hoàn thành một phần hoặc chưa xong bài nào. Xem riêng số người chưa lập lịch. |
| Đường tỷ lệ hoàn thành theo kế hoạch | Tổng lượt bài trong kế hoạch đã xong đúng ngày chia tổng lượt bài đã xếp trong các ngày đã chốt. Dùng để nhận ra thời điểm cả lớp gặp khó khăn. |
| Thanh ngang theo lớp hoặc khóa | Số học viên đạt đủ mục tiêu chia số học viên có lịch trong từng nhóm ở ngày đã chọn. Hiện cả tử số và mẫu số để đọc đúng các lớp ít người. |

**Ví dụ một lớp có 10 học viên, mỗi người được xếp 5 bài**

```text
Đạt đủ 5/5       ██████  6 người
Đạt 4/5          ███     3 người
Chưa xong bài    █       1 người
```

Có **6/10 học viên đạt đủ mục tiêu (60%)** và **42/50 lượt bài hoàn thành đúng ngày (84%)**. Hai tỷ lệ trả lời hai câu hỏi khác nhau. Admin có thể chọn nhóm chưa đạt để xem ai chỉ còn một bài và ai cần được hỗ trợ.

Danh sách **Cần hỗ trợ** ưu tiên người còn thiếu bài sau 2 ngày học liên tiếp chưa đạt. Hiện mục tiêu, kết quả từng ngày và lần hoàn thành gần nhất. Một lần học 4/5 chỉ tạo nhắc nhẹ cho học viên. Khi học viên bắt kịp, tự gỡ khỏi danh sách. Ở giai đoạn 4, admin có thể đề xuất lịch mới để học viên xác nhận.

## 6. Dữ liệu phải lưu từ đầu

### 6.1. Những phần có thể dùng lại

| Nền tảng đã có trong mã nguồn | Phần cần bổ sung |
| --- | --- |
| [Học liệu và quyền học](../apps/admin-portal/app/api/student-library/route.ts), [hợp đồng bài học](../packages/contracts/src/learning.ts) | Dùng chung kiểm tra phiên, tài khoản và quyền khi lập lịch, đọc bài, cập nhật và nhắc. Bắt đầu với các khóa có tiến độ máy chủ như `DEMO-PYTHON` và `OER-*` có bài hợp lệ. Khóa chỉ lưu trên thiết bị vẫn tự học được, tách khỏi báo cáo chung. |
| [Giáo trình và tiến độ trong Catalog](../services/catalog/src/learning.ts) và [lịch sử tự học](../services/catalog/drizzle/0006_study.sql) | Giữ `course_learning_progress` để đọc trạng thái mới nhất. Dùng hoạt động đã xác thực trong `study_events` để thống kê vào học. Bảng này yêu cầu tài khoản, nên lượt xem công khai cần được ghi riêng. |
| [Quiz tự luyện](../apps/admin-portal/app/student/StudentQuiz.tsx) được [chấm ở máy chủ](../apps/admin-portal/app/api/student-library/route.ts) | Mã nguồn có nhánh lưu lần nộp qua Catalog khi có cấu hình học tập. Kiểm chứng dữ liệu từng lần làm trước khi dùng để đề xuất ôn tập. |
| [Danh mục](../apps/admin-portal/app/khoa-hoc/DemoCatalog.tsx), [thẻ khóa ở trang chủ](../apps/admin-portal/app/landing/CourseCarouselCards.tsx) và [chi tiết gói](../apps/admin-portal/app/khoa-hoc/%5BpackageId%5D/page.tsx) | Bổ sung đo lượt xem, nguồn truy cập và nút yêu thích. Dùng `packageId` để xác định gói, tra `courseId` ở Catalog để gộp đúng khóa. |
| [Luồng đăng ký](../apps/admin-portal/app/khoa-hoc/%5BpackageId%5D/Checkout.tsx), [Enrollment](../services/enrollment/src/app.ts) và [Payment](../services/payment/src/app.ts) | Nối hành trình với bản xem trước, đơn, xác nhận và khoản thanh toán qua mã tham chiếu nội bộ. Máy chủ quyết định trạng thái từng bước. |
| [Trang tiến độ](../apps/admin-portal/app/student/StudentProgress.tsx) và [lịch](../apps/admin-portal/app/student/StudentCalendar.tsx) | Dùng chung số liệu do máy chủ tính. Gắn lịch vào ngày Việt Nam, cho mở đúng bài từ mục tiêu và cập nhật sau khi lưu thành công. |
| [Nhắc lịch lớp](../services/notification/src/app.ts) và [kênh gửi hiện tại](../services/notification/src/index.ts) | Tách nhắc tự học khỏi nhắc buổi học. Lưu trạng thái theo tài khoản và ngày, chống tạo trùng khi tải lại hoặc dùng hai thiết bị. Kênh thông báo khóa học hiện dùng bộ gửi mô phỏng. |
| [Reporting](../services/reporting/src/app.ts) và [Tổng quan admin](../apps/admin-portal/app/dashboard/overview/page.tsx) đang tổng hợp đăng ký và thanh toán theo chi nhánh | Bổ sung báo cáo theo khóa và gói cho Phase 2. Giữ nguyên báo cáo hiện có. Tính số người khác nhau trên toàn khoảng lọc tại nguồn. Phase 3 bổ sung báo cáo tiến độ theo lớp. |

### 6.2. Danh mục dữ liệu cần ghi nhận

Mỗi nhóm dưới đây mô tả dữ liệu cần có khi chức năng tương ứng được mở. Có thể lưu nhiều loại sự kiện trong cùng một bảng lịch sử ở Catalog. Dùng khóa liên kết tới dữ liệu gốc để tránh sao chép hồ sơ học viên.

| Nhóm | Ghi lại khi nào và gồm những gì? | Dùng để làm gì? |
| --- | --- | --- |
| Mục tiêu và sở thích | Khi tạo hoặc sửa, lưu mục tiêu kỹ năng, trình độ tự khai, khóa ưu tiên, ngày rảnh, hạn mong muốn, giới hạn bài, giờ nhắc, múi giờ, tùy chọn nhận nhắc và thời điểm có hiệu lực. | Khôi phục đúng điều kiện khi hệ thống lập lịch. |
| Giáo trình và kỹ năng | Khi xuất bản, giữ phiên bản, mã khóa, chương, bài, thứ tự, quan hệ tiên quyết, nhãn kỹ năng của bài và câu hỏi. Ghi nguồn thời lượng dự kiến nếu có. | Biết học viên học theo phiên bản nào khi nội dung về sau thay đổi. |
| Lịch và từng lần sửa | Lưu mã lộ trình, phiên bản, người hoặc tác vụ thay đổi, lý do, thông số trước/sau, ngày dự kiến hoàn tất, ngày áp dụng. Mỗi lượt bài có mã riêng, ngày xếp, loại học mới, học bù hoặc ôn, và liên kết tới lượt gốc nếu có. | Phân biệt kế hoạch ban đầu, lịch đã chấp nhận và những bài được dời nhiều lần. |
| Hoạt động từng bài | Ghi mở, đánh dấu xong, bỏ dấu, nhập tiến độ cũ và thời điểm tương ứng. Lưu mã bài, phiên học, nguồn dữ liệu và lượt bài liên quan nếu có. | Phân biệt hoàn thành đúng ngày, học trước, học bù và tự học ngoài lịch. |
| Thời lượng và khung giờ | Lưu từng khoảng hoạt động có điểm bắt đầu, kết thúc, số giây ước tính và mức đầy đủ của dữ liệu. Tính khung giờ từ các mốc này theo giờ địa phương. | Nhận biết giờ thường học và ước tính tải học theo bài. |
| Quiz và kiến thức cần ôn | Mỗi lần nộp có mã lần làm, mã đề và phiên bản, thời điểm, số câu đúng/tổng số câu. Lưu mã câu, kỹ năng và đúng/sai từng câu do máy chủ chấm. | Tính số lần thử, kỹ năng thường sai và thay đổi qua các lần làm. |
| Nhắc học và phản hồi | Lưu mã nhắc, giờ dự kiến, thời điểm thực sự hiển thị, số bài còn lại, lý do bỏ qua nếu có, lựa chọn học tiếp, để buổi sau, ẩn hoặc không phản hồi khi hết ngày. | Biết nhắc có đến được học viên và bài có được tiếp tục sau đó hay không. |
| Đề xuất và quyết định | Ghi mã đề xuất, nguồn quy tắc hoặc admin, phiên bản thuật toán, khoảng ngày và số liệu đầu vào, phương án, lý do, thời điểm hiển thị, chấp nhận, từ chối hoặc hết hạn. Liên kết phiên bản lịch sau khi áp dụng. | Giải thích từng đề xuất và so sánh kết quả trong 7 ngày học tiếp theo. |
| Kết quả ngày | Chốt danh sách lượt bài hợp lệ, đã xong, còn thiếu, được miễn do mất quyền, lượt ôn, bài ngoài lịch, số bài riêng biệt đã xong và trạng thái đầy đủ của dữ liệu. | Dựng biểu đồ hai phía, kiểm tra lại tỷ lệ và đối chiếu với lịch sử gốc. |
| Truy cập công khai | Ghi mã lượt xem, mã phiên phân tích, mã người xem nếu được phép, thời điểm, khóa, gói, nguồn chuẩn hóa, trạng thái mở bán và chỗ trống tại lúc xem. | Đếm lượt xem, tần suất, nhu cầu chưa đáp ứng và hiệu quả từng nguồn. |
| Yêu thích khóa | Lưu trạng thái theo cặp tài khoản và khóa, thời điểm cùng lịch sử thêm hoặc bỏ. Lưu số dư đầu kỳ để đối chiếu số cuối kỳ. | Dựng lại xu hướng và kiểm tra số người đang thích ở từng mốc. |
| Hành trình đăng ký | Liên kết mã hành trình với lượt xem, mã bản xem trước, đơn, đăng ký, gói và thời điểm từng bước được máy chủ xác nhận. Chỉ gắn chi nhánh khi có căn cứ từ lớp hoặc đăng ký. | Đo chuyển đổi. Đối chiếu khoản thu và hoàn theo khóa, kể cả khi thanh toán đến sau ngày xem. |

**Ví dụ truy vết 4/5.** Đầu ngày có 5 lượt bài. Lúc 20h hệ thống hiện nhắc còn một bài. An chọn “Để buổi sau” lúc 20h05. Ngày đó chốt 4/5. Buổi kế tiếp có một lượt học bù liên kết với lượt chưa xong và bốn lượt mới. Khi An hoàn thành bài bù, hệ thống xác định được bài đã học muộn một buổi, giữ nguyên kết quả hôm trước và chỉ cộng một bài vào tiến độ khóa.

### 6.3. Cách ghi để dữ liệu dùng lại được

- **Định danh và thời gian.** Mỗi sự kiện có mã duy nhất, loại, phiên bản cấu trúc, nguồn, thời điểm xảy ra và thời điểm máy chủ nhận theo UTC. Lấy mã tài khoản từ phiên đăng nhập cho các thao tác học tập và yêu thích. Khách xem công khai có thể không có tài khoản. Gắn mã khóa, bài, phiên bản lịch, ngày học địa phương và liên kết đăng ký khi có. Chốt kết quả theo thời điểm máy chủ xác nhận, tách riêng dữ liệu nhập từ máy học viên.
- **Ghi một lần cho mỗi thao tác.** Lưu thay đổi tiến độ và sự kiện tương ứng trong cùng giao dịch. Tận dụng kiểm tra phiên bản hiện có. Gửi lại cùng một thao tác hoặc cùng mã nộp quiz trả kết quả cũ. Làm lại quiz có mã mới. Hai thiết bị ghi xung đột phải tải trạng thái mới trước khi ghi tiếp.
- **Đo thời lượng có giới hạn.** Chỉ cộng các khoảng có tín hiệu hoạt động khi bài đang hiển thị. Dừng khi ẩn trang, mất tín hiệu quá ngưỡng hoặc kết thúc phiên. Hợp nhất khoảng trùng giữa các tab và thiết bị. Tua video không cộng thêm phút. Video ngoài không đo được thì để trống. Khi hiển thị, ghi rõ “Thời gian học ước tính”.
- **Khởi tạo và phục hồi.** Khi bật tính năng, ghi mốc ban đầu từ tiến độ hiện có và nguồn nhập. Không dựng lại lịch, lượt nhắc, thời lượng hay lần làm quiz chưa từng được lưu. Nếu tác vụ chốt ngày bị trễ, dựng lại kết quả từ lịch có hiệu lực và lịch sử đến cuối ngày đó. Chạy lại không tạo thêm lượt bù.
- **Kiểm tra chất lượng.** Đối chiếu số lượt hợp lệ với tổng đã xong và chưa xong. Theo dõi ngày chưa đồng bộ, lần nộp trùng, câu hỏi thiếu nhãn và phiên thiếu thời lượng. Dữ liệu thiếu phải phân biệt được với giá trị 0.
- **Độ tin cậy của báo cáo kinh doanh.** Kiểm tra mã gói và giới hạn tần suất ghi lượt xem. Khử trùng theo mã sự kiện và xử lý cập nhật yêu thích bằng trạng thái mong muốn. Nếu dịch vụ phân tích lỗi, học viên vẫn xem khóa, đăng ký và học được. Ghi ngày bắt đầu đo, không suy lại lượt xem và yêu thích từ đơn cũ. Khi dữ liệu đến trễ, tính lại kỳ liên quan và hiển thị độ phủ của các lượt có mã theo dõi.

### 6.4. Quy tắc dùng chung cho hai phía

- Chỉ tính bài được đánh dấu hoàn thành thành công trên máy chủ. Mở bài hoặc tua video không tính. Đây là tiến độ tự học do học viên xác nhận, chưa chứng minh mức độ nắm kiến thức.
- Mỗi bài chỉ xuất hiện một lần trong một ngày cho một học viên. Mỗi lần xếp bù là một lượt của ngày mới. Lượt ôn chỉ hoàn thành khi học viên xác nhận đã ôn trong buổi đó. Tỷ lệ theo lịch tính các lượt đã xếp, gồm cả lượt ôn đã đồng ý. Tiến độ khóa và đường mục tiêu tích lũy đếm mỗi bài một lần. Khi đổi mục tiêu, lưu phiên bản mới cho tương lai.
- Chốt ngày theo `Asia/Ho_Chi_Minh`. Cho bỏ dấu hoàn thành trong ngày và tính lại. Bỏ dấu sau ngày đã chốt chỉ cập nhật tiến độ hiện tại và lịch tiếp theo. Không suy ngược mục tiêu các ngày trước khi có lộ trình.
- Khi bài bị gỡ hoặc mất quyền giữa ngày, loại khỏi phần phải làm còn mở, ghi lý do và hủy nhắc liên quan. Nếu không còn bài hợp lệ, hiển thị “Không có lịch”. Ngày đang diễn ra gắn nhãn “Tạm tính”. Dữ liệu chưa đồng bộ hiện “Đang cập nhật”, không quy thành 0%.
- Học viên chỉ xem dữ liệu của mình. Giám đốc chi nhánh chỉ xem lớp được phân quyền. Giám đốc trung tâm có thể xem toàn trung tâm. Không tự gán học viên được cấp quyền trực tiếp vào một lớp khi thiếu liên kết đăng ký. Khi lọc theo lớp, chỉ tính các bài của lớp đó.
- Mọi biểu đồ có nhãn số, chú giải và bảng dữ liệu tương đương, dùng được bằng bàn phím và trên điện thoại.

### 6.5. Giới hạn sử dụng dữ liệu

- Báo cáo kinh doanh chỉ trả số liệu tổng hợp. Giám đốc trung tâm xem toàn hệ thống. Giám đốc chi nhánh chỉ xem dữ liệu gắn được với chi nhánh đã cấp quyền. Lượt xem và yêu thích chưa xác định chi nhánh chỉ hiện ở cấp trung tâm. Nếu không có mẫu số cùng phạm vi, ẩn tỷ lệ và chỉ hiện số lượng ở các bước có đủ dữ liệu.
- Không dùng mã phiên đăng nhập, khóa xác minh trình duyệt khi thanh toán, OTP, địa chỉ IP hoặc dấu vân tay thiết bị làm mã phân tích. Không lưu URL đầy đủ, nội dung từ khóa tự do hoặc thông tin từ biểu mẫu đăng ký. Khi chưa được phép nhận diện lượt quay lại, chỉ tính lượt tổng hợp được phép và loại khỏi chỉ số cần ghép người xem.
- Lưu dữ liệu phục vụ học tập theo đúng quyền truy cập. Không đưa tên, email, số điện thoại, nội dung ghi chú, lịch sử chat, đáp án mẫu, nội dung bài hay URL học liệu vào lịch sử phân tích. Chỉ ghi khoảng hoạt động tổng hợp, tránh lưu từng thao tác chuột hoặc phím.
- Đặt thời hạn lưu cho từng nhóm dữ liệu trước khi thu thập thực tế. Đưa lịch sử học tập, bản tổng hợp có thể nhận diện cá nhân và bản trích xuất vào quy trình [xóa dữ liệu của dự án](product-plan-v3.md). Kiểm tra dữ liệu đã xóa không xuất hiện lại sau khi tạo lại báo cáo.
- Phân biệt quyền sử dụng dữ liệu để vận hành lộ trình, tư vấn bằng AI và huấn luyện mô hình. Bản đầu không gửi dữ liệu học tập cho nhà cung cấp AI. Khi mở tính năng sau này, chỉ dùng dữ liệu được phép cho đúng mục đích và cho học viên tắt tư vấn AI mà vẫn giữ lịch học.

## 7. Thứ tự triển khai và nghiệm thu

**Ghi dữ liệu ngay khi mở từng chức năng.** Mỗi giai đoạn phải chạy được khi tắt toàn bộ kết nối AI.

| Giai đoạn | Công việc | Điều kiện nghiệm thu |
| --- | --- | --- |
| 1. Dữ liệu và thuật toán lập lịch | Lưu mốc ban đầu, phiên bản giáo trình, lịch sử tiến độ, phiên học, thời lượng và lần làm quiz. Xây thuật toán chia bài, xem trước, xác nhận, đổi lịch và tạm dừng. | An, Bình, Chi có lịch như mục 2. Hai khóa dùng chung giới hạn. Kiểm tra hết ngày, chưa có ngày rảnh, gửi lặp, hai tab trùng giờ, tua video và nộp lại quiz. |
| 2A. Đo mức quan tâm | Ghi lượt xem, nguồn, trạng thái lớp, thêm và bỏ yêu thích. Đưa biểu đồ lượt xem, người xem, tần suất và yêu thích lên Admin Portal. | Một tài khoản xem 3 lần qua 2 gói cùng khóa cho 3 lượt và 1 người xem. Gửi lặp không tăng số. Thích hai lần vẫn là 1, bỏ còn 0, thích lại là 1. |
| 2B. Phân tích kinh doanh | Hoàn tất phễu đăng ký, so sánh nguồn, nhu cầu chưa có lớp, dòng tiền và mức bắt đầu học theo mục 5.1. | Khớp ví dụ 1.200 lượt, 800 người, 120 tài khoản yêu thích và 9% chuyển đổi. Kiểm tra gói hết chỗ, khóa mở, thiếu nguồn, hết thời gian theo dõi, hoàn tiền khác kỳ và truy cập chéo chi nhánh. |
| 2C. Học hằng ngày | Giữ danh sách hôm nay, nhắc nhẹ, lưu phản hồi, chốt ngày, học bù và biểu đồ học viên. | Thử 4/5 → 5/5 và 4/5 → hôm sau 1 bài bù + 4 bài mới. Kiểm tra ngày nghỉ, học trước, gỡ bài, hết quyền, hai thiết bị và tác vụ chốt chạy lại sau nửa đêm. |
| 3. Tiến độ học tập của admin | Tổng hợp theo ngày, biểu đồ, bộ lọc, danh sách hỗ trợ và xem chi tiết theo quyền. | Lớp mẫu trả đúng 60% và 84%. Tạo lại báo cáo từ lịch sử cho cùng kết quả. Tài khoản khác và chi nhánh khác không đọc được chi tiết. Kiểm tra xóa dữ liệu. |
| 4. Điều chỉnh bằng quy tắc | Áp dụng ngưỡng theo tuần, gợi ý ôn theo kỹ năng, ghi lý do, quyết định và kết quả sau điều chỉnh. Admin có thể đề xuất lịch mới. | Kiểm tra đúng tại và hai bên mốc 70% và 90%, khi thiếu ngày, thiếu nhãn kỹ năng và khi hai quy tắc cùng áp dụng. Nếu học viên từ chối, giữ nguyên lịch. Nếu đồng ý, chỉ thay đổi phần tương lai. |

**Nghiệm thu Phase 2 ngay trong Admin Portal.** Mở một khóa có hai gói, đổi bộ lọc, đối chiếu từng biểu đồ với sự kiện mẫu và số liệu máy chủ. Kiểm tra cả khoảng chưa ghi nhận dữ liệu, trường hợp trang phân tích tạm lỗi và quyền của hai cấp quản lý. Giữ mốc phát hành đầy đủ sau giai đoạn 3. Giai đoạn 4 vẫn dùng thuật toán.

## 8. Khi nào nên tích hợp AI?

Chỉ thử AI khi có thể dựng lại các quyết định cũ từ lịch sử, đối chiếu hai bảng thống kê và đo được kết quả của quy tắc hiện tại. Ưu tiên thử **giải thích lộ trình và gợi ý cách ôn tập** trước khi xem xét mô hình dự đoán.

1. **Chuẩn bị dữ liệu tối thiểu.** Tạo bản tổng hợp tại thời điểm đề xuất, dùng mã thay thế cho tài khoản. Chỉ lấy các trường cần thiết như tỷ lệ đúng lịch, số lượt bù, kỹ năng có câu sai lặp lại và các phương án hợp lệ do thuật toán tính sẵn. Tách kết quả các ngày sau để đánh giá, tránh dùng dữ liệu tương lai làm đầu vào.
2. **So sánh với thuật toán.** Dùng cùng tình huống cho câu nhắc theo mẫu và lời tư vấn AI. Kiểm tra sai số liệu, gợi ý bài ngoài quyền, kết luận khi thiếu dữ liệu và chi phí. Khi thử với nhóm tự nguyện, so sánh tỷ lệ hoàn thành đúng lịch trong 7 ngày học tiếp theo, số bài riêng biệt hoàn thành và tỷ lệ ẩn nhắc. Ghi rõ số người đủ dữ liệu theo dõi. Tránh đánh giá cao phương án chỉ vì đã giảm số bài phải học.
3. **Giới hạn quyền AI.** AI chỉ được diễn giải dữ liệu và đề xuất trong các phương án hợp lệ. Máy chủ đối chiếu lại quyền và phiên bản lịch trước khi học viên xác nhận. Khi AI lỗi, chậm hoặc bị tắt, dùng ngay lời nhắc theo mẫu. Không cho mô hình ghi điểm, đánh dấu hoàn thành hay tự đổi lịch.
4. **Chỉ mở rộng khi có lợi ích đo được.** Nếu lời tư vấn không giúp cải thiện kết quả học tập hoặc làm tăng nhắc phiền, giữ bản thuật toán. Chỉ cân nhắc huấn luyện mô hình dự đoán khi đã định nghĩa rõ kết quả cần dự đoán, có dữ liệu được phép sử dụng và kiểm chứng trên giai đoạn thời gian khác.
