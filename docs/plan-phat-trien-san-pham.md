# Kế hoạch phát triển SpaceX Agent Hub theo mục tiêu nghề nghiệp

**Trạng thái · Đề xuất triển khai sau hai kế hoạch nền.** Tài liệu mô tả công việc sẽ làm, điều kiện phát hành và cách đánh giá. Chưa có kết quả triển khai, thử nghiệm kinh doanh hay cam kết doanh thu trong tài liệu này.

**Mục tiêu trong 12 tháng đầu** là giúp một người từ chỗ muốn học phân tích dữ liệu có thể tự làm báo cáo, giải thích được số liệu, đưa sản phẩm đã được đánh giá vào hồ sơ và tự chọn bước học tiếp. Trung tâm cần biết bao nhiêu người đạt kết quả đó, chi phí phục vụ mỗi người và giá trị của lần mua tiếp theo.

**Chỉ số trung tâm** là số học viên duy nhất trong tháng đạt ít nhất một cột mốc năng lực được kiểm chứng. Mục 10 quy định cách đếm, kiểm tra dữ liệu và đánh giá tác động kinh doanh.

| Đọc theo nhu cầu | Nội dung |
|---|---|
| [Thu hút và chuyển đổi](#career) | 1. Career Path, đánh giá miễn phí, học thử, lưu kết quả và đăng ký |
| [Đồng hành](#companion) · [Thực hành](#lab) · [Hồ sơ](#profile) | 2–4. Hỗ trợ trong bài, dự án xuyên khóa, bảo vệ và chia sẻ minh chứng |
| [Trải nghiệm thường ngày](#experience) · [Kinh doanh](#business) | 5–6. Portal, cộng đồng, dịch vụ, giữ chân, bán tiếp và giới thiệu |
| [Điều hành](#admin) · [Doanh nghiệp](#b2b) | 7–8. Báo cáo, hành động của quản lý và điều kiện mở B2B |
| [Lịch thực hiện](#roadmap) · [Đo hiệu quả](#metrics) · [Nghiệm thu](#checks) | 9–11. Thứ tự công việc, người phụ trách, chỉ số và ca kiểm thử |

## Phạm vi và nguyên tắc ra quyết định

- **Đã chọn** một lộ trình thử nghiệm Excel → SQL → Power BI → Python phân tích dữ liệu. Ưu tiên ba nhóm gồm Career Path và học thử, Practice Lab và Portfolio, Learning Companion và chăm sóc chủ động. Thử trọn hành trình này trước khi nhân rộng.
- **Giả định đầu vào** là [kế hoạch tư vấn, bài tập và lộ trình](plan-testsprite-lo-trinh-bai-tap.md) và [kế hoạch bốn mô hình ML](plan-ml-4-models.md) đã hoàn tất. Khi bắt đầu, xác nhận phiên bản và bằng chứng nghiệm thu của từng phần sẽ dùng. Việc hoàn thành nền tảng ML vẫn cho phép từng mô hình ở chế độ tắt hoặc chạy đối chiếu.
- **Các đề xuất cần kiểm chứng** gồm cách lưu kết quả của khách mới, bộ dữ liệu dự án, thang chấm, quyền lợi gói, cửa sổ đo và cách chia việc theo tuần. Tháng 1 tính từ lúc bắt đầu kế hoạch này. Thời điểm mở rộng phụ thuộc nhân sự, chất lượng nội dung và kết quả đo.
- **Quyền quyết định** thuộc về học viên khi lưu lịch, chia sẻ hoặc mua hàng. Giảng viên quyết định phần đánh giá chuyên môn. Quản lý duyệt thay đổi chương trình, giá, chính sách và hành động vận hành. Mọi phương án tự động phải có đường quay lại thao tác thủ công.

### Việc cần đối chiếu ngay tuần đầu

| Nền tảng để dùng lại | Kiểm tra trước khi triển khai |
|---|---|
| [Thông tin nghề](../services/catalog/src/career-guides.ts), [dữ liệu tư vấn](../services/catalog/scripts/backfill-advisor.mjs) và [khóa thực hành](../services/catalog/scripts/practice-courses.json) | Dữ liệu mẫu đang có Data Analyst theo SQL, R, thống kê và Báo cáo dữ liệu theo Excel, Power BI, pandas. Tạo phiên bản lộ trình thử nghiệm có chủ đích, so sánh với Catalog đích và giữ nguyên lựa chọn cũ của học viên. |
| [Xem trước khóa](../services/catalog/src/course-preview.ts), [đăng nhập học viên](../services/identity/src/learner.ts), [thư viện học viên](../apps/admin-portal/app/api/student-library/route.ts) | Kiểm tra nội dung được phép công khai, danh tính nào có thể đăng nhập, cách kích hoạt sau mua và phạm vi học liệu được cấp. Thiết kế riêng hành vi lưu kết quả cho người chưa từng mua. |
| [Lịch cá nhân](plan-lo-trinh-hoc-ca-nhan.md), [lệnh xem trước và lưu](../packages/contracts/src/study.ts), [màn hình học](../apps/admin-portal/app/student/StudentLearning.tsx) | Dùng lại lịch có phiên bản, bài bù, nhắc nhẹ, ghi nhận tiến độ và đề xuất sau bài tập. Đối chiếu quyền học, hạn nộp và lịch sử khi học nhiều khóa. |
| [Biên bản phát hành Portal và giỏ hàng](deploy-study-brand-2026-12-22.md) | Bản phát hành đã từng ghép giỏ hàng và khóa tự học trả phí riêng. Đối chiếu đúng nguồn Portal, Enrollment, Payment, Identity và Catalog của bản đích trước khi sửa luồng mua. |
| [Báo cáo hiện có](acceptance-lo-trinh-remaining.md), [cách tổng hợp](../services/reporting/src/course-insights.ts) và [quy trình nghiệp vụ](n8n-workflows.md) | Giữ cách tách dữ liệu thật và mô phỏng, giới hạn chi nhánh, phân bổ tiền, lịch sử xóa dữ liệu. Xác định khoảng thời gian có thể dùng làm mốc so sánh. |

**Vai trò của bốn mô hình.** Mô hình 1 hiểu nhu cầu tiếng Việt và hỏi lại khi mơ hồ. Mô hình 2 chọn câu chẩn đoán và gợi ý kỹ năng cần ôn. Mô hình 3 ước lượng thời gian và đề xuất nhịp học. Mô hình 4 xếp hạng các lựa chọn đã qua bộ lọc. Khi thiếu dữ liệu hoặc mô hình tắt, dùng câu hỏi, thứ tự, lịch và gợi ý theo quy tắc đã duyệt. Hệ thống vẫn cho phép học, nộp bài và đăng ký. Điểm, quyền, giá, chỗ học và chứng nhận luôn lấy từ nghiệp vụ tương ứng.

<a id="career"></a>

## 1. Career Path và học thử trước khi mua

**Kết quả mong muốn.** Khách trả lời được bốn câu hỏi ngay trong một phiên truy cập. Tôi sẽ làm được gì? Tôi nên bắt đầu từ đâu? Tôi cần bao nhiêu thời gian và tiền? Tôi có thể thử trước khi quyết định không?

**Ba ví dụ khách có thể chọn khi danh mục đã sẵn sàng**

| Mục tiêu của khách | Sản phẩm mẫu để xem trước | Phạm vi |
|---|---|---|
| “Tôi muốn trở thành Data Analyst” | Báo cáo bán hàng có thể cập nhật và đối chiếu số liệu | Thử nghiệm đầu tiên theo mục 3. |
| “Tôi muốn trở thành Backend Developer” | API quản lý đơn hàng có dữ liệu mẫu và bộ kiểm thử | Ứng viên mở rộng sau khi thử xong tuyến đầu. |
| “Tôi muốn tự động hóa công việc văn phòng” | Tổng hợp nhiều bảng đơn hàng thành báo cáo theo kỳ | Ứng viên theo nhu cầu công việc, có thể dùng lại một số kỹ năng của tuyến đầu. |

Nếu chưa đủ khóa cho một mục tiêu, cho biết phần nào trung tâm hỗ trợ được và cho phép khách quay lại tìm khóa riêng. Không quảng bá một lộ trình hoàn chỉnh khi còn thiếu chặng bắt buộc.

### 1.1. Hành trình từ mục tiêu đến buổi học đầu tiên

| Bước | Trải nghiệm và thao tác chính | Quy tắc và trường hợp cần xử lý |
|---|---|---|
| CP01 · Khám phá | Vào từ trang chủ, danh mục hoặc tư vấn. Chọn mục tiêu, xem sản phẩm mẫu cuối lộ trình, nhập kỹ năng đã biết, giờ rảnh và ngân sách nếu muốn. | Tận dụng thông tin đã trả lời trong phiên tư vấn, cho sửa từng mục. Khách có thể xem lộ trình mẫu ngay. Chỉ hiển thị mục tiêu có dữ liệu đã duyệt. |
| CP02 · Chọn điểm xuất phát | Xem bốn chặng, đầu ra, kiến thức cần có, công cụ cần cài, thời gian, học phí và nút đăng ký từng chặng. Chọn “Tôi đã biết phần này” để xem phương án khác. | Tách ba trạng thái tự khai, đã có minh chứng và đã có quyền học. Tự khai chỉ thay đổi gợi ý. Giữ yêu cầu tiên quyết bắt buộc và cho xem lý do. |
| CP03 · Đánh giá miễn phí | Chọn “Kiểm tra trình độ” hoặc bỏ qua. Làm 5–10 câu, thấy tiến độ và có thể quay lại câu trước khi nộp. | Dùng bộ đề chẩn đoán đã duyệt, tách kết quả trải nghiệm khỏi điểm chính thức. Khi đủ điều kiện có thể chọn 5–7 câu thích ứng. Thiếu bằng chứng thì hiện “Chưa đủ dữ liệu”. |
| CP04 · Đọc kết quả | Nhìn thấy kỹ năng đã thể hiện, nội dung cần luyện và lý do đề xuất chặng đầu. Mở lại câu đã được phép giải thích. | Ví dụ “Bạn tính đúng tổng doanh thu, nhưng chưa đối chiếu được doanh thu từng kênh. Hãy thử bài SUMIF.” Có thể đổi chặng hoặc xem toàn tuyến. |
| CP05 · Học thử | Mở một bài mẫu, thực hành một tác vụ và nhận phản hồi ngay. Có nút làm lại, xem hướng dẫn và xem bước tiếp theo. | Dùng riêng nội dung và câu hỏi đã duyệt cho khách. Tách tài nguyên trả phí, đáp án đề thật và các thao tác tạo điểm, chứng nhận, quyền học. |
| CP06 · Xem trước lịch | Chọn ngày rảnh và thời lượng dự kiến. Xem tuần đầu, tổng thời gian, phần có thể học ngay và các chặng chưa đăng ký. | Hiện rõ giả định và phần thiếu thời lượng. Tách giờ tự học với lịch lớp đã xác nhận. Cho đổi nhịp để xem lại trước khi lưu. |
| CP07 · Quyết định | Các lựa chọn “Đăng ký chặng này”, “Lưu kết quả” và “Xem lại lộ trình” luôn tách biệt. Cho phép mua riêng dù bỏ qua đánh giá. | Không yêu cầu email, điện thoại hoặc đồng ý quảng cáo để xem kết quả, bài mẫu hay lịch thử. Chỉ thu thông tin cần thiết cho hành động khách chọn. |
| CP08 · Vào học | Sau khi đăng ký được xác nhận, có quyền phù hợp và phiên đăng nhập hợp lệ, mở lại mục tiêu tại lịch cá nhân. Học viên xem, sửa, xác nhận rồi vào bài đầu. | Chỉ đưa chặng có quyền vào lịch thật. Các chặng khác ở phần dự kiến. Kết quả thử không tự hoàn tất bài hoặc bỏ qua bài bắt buộc. Nếu chưa muốn xếp lịch, cho vào học ngay. |

### 1.2. Danh mục và học phí đáng tin cậy

1. Nhân sự học thuật cấu hình từng phiên bản đường học trong Catalog. Mỗi chặng có thứ tự, kỹ năng, sản phẩm đầu ra, khóa và gói phù hợp, điều kiện tiên quyết, loại nội dung được thử, thời lượng có căn cứ và đơn vị phụ trách. Quản lý xem trước rồi mới công bố. Tránh gắn cứng danh sách khóa vào giao diện hoặc chatbot.
2. Hiện riêng **toàn bộ lộ trình**, **phần đã có quyền** và **số tiền cho lựa chọn hiện tại**. Mỗi chặng chỉ tính một phương án được chọn. Khử trùng gói trùng nhau, giải thích phần đã sở hữu và nêu rõ ngày hết quyền nếu có. Học liệu mở chưa có gói thương mại được ghi đúng trạng thái. Thiếu giá thì chỉ cộng phần đã xác định và ghi rõ số chặng còn thiếu.
3. Ví dụ kiểm thử với dữ liệu giả định, bốn chặng có giá 400.000, 600.000, 800.000 và 700.000 đồng. Tổng tham khảo là 2.500.000 đồng. Người đã có Excel chọn SQL và Power BI sẽ thấy số tiền dự kiến 1.400.000 đồng. Nếu Power BI hết chỗ, dừng xác nhận lựa chọn đó và cho đổi lớp. Chỉ chuyển sang đơn SQL riêng khi khách đồng ý.
4. Kiểm tra lại giá, điều kiện mua, chi nhánh, chỗ và xung đột lịch trên máy chủ trước khi xác nhận. Nếu có thay đổi, hiển thị chênh lệch và đợi khách chọn lại. Giữ trải nghiệm một lần nhập thông tin, một VietQR và một lần xác minh email cho giỏ trực tuyến đủ điều kiện. Lớp trực tiếp tiếp tục đăng ký từng lớp.
5. Hết phiên, đóng tab hoặc chuyển tiền đang đối soát phải cho khách quay về đúng đơn qua phương thức khôi phục đã xác thực. Tránh tạo lại đơn hoặc yêu cầu trả thêm khi chưa rõ trạng thái. Hiển thị rõ mốc chờ thanh toán, chờ đối soát, đã xác nhận, cần xác minh và có thể học.

### 1.3. Lưu kết quả mà vẫn cho khách học thử ngay

| Tình huống | Phương án triển khai đề xuất |
|---|---|
| Khách chỉ muốn thử | Dùng phiên tạm có hạn và phạm vi nội dung mẫu. Hiện thời điểm hết hạn, cho xóa phiên. Từ chối phân tích hành vi vẫn làm bài được. |
| Muốn lưu hoặc học thử tiếp trên thiết bị khác | Mời đăng nhập. Học viên có tài khoản dùng phiên hiện có. Với khách mới, bổ sung luồng xác minh email dành riêng cho hồ sơ Free, có đồng ý tạo hồ sơ. Chỉ lưu sau xác minh thành công. |
| Chưa hỗ trợ hồ sơ Free trên bản đích | Cho xem, thử và mua trực tiếp trong phiên. Nêu giới hạn lưu trước khi khách rời trang. Chỉ công bố khả năng lưu đa thiết bị sau khi nghiệm thu luồng Free. |
| Khách đăng nhập sau khi làm bài | Cho xem tóm tắt phần sẽ lưu và chọn nhập hoặc bỏ. Liên kết phiên thử một lần với đúng người xác nhận, không ghép theo email nhập tay hoặc trình duyệt dùng chung. Giữ lịch thật và kết quả cũ. |
| Khách mua ngay | Đi thẳng tới đăng ký. Tận dụng xác minh của giao dịch để gắn đúng danh tính, tránh buộc tạo Free và xác minh hai lần. Mã đăng nhập thông thường không tạo tài khoản hoặc tự cấp quyền. |

**Điều kiện mở thử.** Một khách mới trên điện thoại hoàn thành CP01–CP06 mà chưa để lại liên hệ. Khách cũ lưu và mở lại đúng kết quả trên máy tính. Cả hai có thể mua riêng một chặng. Phải kiểm tra được hành trình hủy, hết phiên, chưa có gói phù hợp và chờ đối soát. Đo nơi khách rời đi để phân biệt vấn đề nội dung, giá, lớp và kích hoạt.

<a id="companion"></a>

## 2. Learning Companion trong bài học

**Mục tiêu** là giúp học viên vượt qua một khó khăn cụ thể và quay lại bài ngay tại vị trí dừng. Trợ lý mở cạnh bài trên máy tính và trong bảng có thể thu gọn trên điện thoại. Khi đóng, trả lại vị trí đọc, thời điểm video và các câu đang làm.

| Nhu cầu | Hành vi cần làm | Dấu hiệu hoàn thành |
|---|---|---|
| LC01 · “Giải thích dễ hơn” | Hiện ý chính bằng tiếng Việt, một ví dụ sát mục tiêu và liên kết đến đoạn học liệu có quyền. Có thể chọn “Ví dụ khác”. | Quay về đúng phần bài. Khi thiếu nguồn, nêu phần chưa xác định và cho hỏi giảng viên. |
| LC02 · “Vì sao mình sai?” | Dựa trên lượt đã chấm và được phép xem. Chỉ ra bước dễ nhầm, minh họa với số liệu khác và đưa bài luyện đúng kỹ năng. | Học viên thử câu tương đương mới. Ghi nhận kết quả lần sau riêng với lần cũ. |
| LC03 · “Gợi ý thôi” | Tăng dần từ câu hỏi dẫn dắt, khái niệm đến bước làm với ví dụ khác. Nếu quy chế cấm hỗ trợ khi đang thi, ẩn và chặn yêu cầu đó tại máy chủ. | Không tiết lộ đáp án hoặc lời giải của câu đang chấm, kể cả hỏi lại nhiều cách. |
| LC04 · “Mình còn 15 phút” | Đưa một hoạt động vừa quỹ giờ, nêu thời lượng dự kiến và lý do. Nếu không có hoạt động phù hợp, gợi ý một điểm dừng hoặc chọn lại thời gian. | Chọn xong có thể học ngay. Đồng hồ hết giờ không làm nộp sớm hoặc đánh dấu hoàn thành. |
| LC05 · “Tuần này mình bận” | Đọc lịch hiện tại, đề xuất ngày rảnh và nhịp mới. Hiện số bài, thời điểm hoàn tất trước và sau, các hạn lớp giữ nguyên. | Có ba lựa chọn đồng ý, giữ lịch hoặc nhờ hỗ trợ. Lịch đã đổi ở thiết bị khác thì tải bản mới và xem lại. |
| LC06 · “Nhờ giảng viên” | Học viên xem trước câu hỏi, bài, đoạn video và phần kết quả muốn gửi. Chọn gửi cho người phụ trách hoặc quay lại. | Nhận mã yêu cầu, trạng thái và phản hồi tại bài. Không có người đủ quyền thì báo rõ kênh hỗ trợ thay thế. |

**Dữ liệu được dùng.** Máy chủ xác minh người học và quyền của từng yêu cầu, chỉ lấy đoạn bài cần thiết, mục tiêu đã chọn, kỹ năng liên quan và kết quả được phép công bố. Tách hội thoại học tập khỏi lịch sử bán hàng. Không tự gửi cả hồ sơ, ghi chú riêng, tệp bài nộp, thông tin liên hệ hay đáp án sang nhà cung cấp AI.

**Thứ tự xử lý.** Dùng quy tắc về quyền và loại bài, lấy gợi ý từ Catalog và lịch, sau đó mới cho AI diễn đạt nội dung được phép. Nếu mô hình lỗi, hết ngân sách hoặc thiếu nguồn, dùng hướng dẫn đã duyệt và đường chuyển người thật. Việc gửi hỗ trợ cần thao tác rõ ràng. Hệ thống ghi nhận loại yêu cầu, kết quả giải quyết, chi phí và thời gian chờ, tránh ghi nguyên văn câu hỏi vào báo cáo.

**Ví dụ kiểm tra.** Học viên dùng COUNT thay vì SUM để tính doanh thu. Trợ lý hỏi “Bạn đang cần số đơn hay tổng số tiền?”, chỉ tới phần kiểu tổng hợp trong PivotTable và mời thử dữ liệu mới. Nếu học viên vẫn vướng, gửi câu hỏi kèm phần tính đã chọn. Đo tỷ lệ làm đúng câu tương đương và số phút giảng viên đã dùng, đồng thời kiểm tra tỷ lệ bỏ bài sau khi hỏi.

<a id="lab"></a>

## 3. Practice Lab và dự án xuyên bốn khóa

**Đề bài thử nghiệm · Bàn giao báo cáo bán hàng cho quản lý cửa hàng.** Quản lý muốn biết mỗi kênh mang lại bao nhiêu doanh thu, số đơn và giá trị trung bình, đồng thời cần một cách cập nhật báo cáo khi có đơn mới. Học viên đi qua bốn chặng với cùng câu hỏi kinh doanh và một hồ sơ dự án.

### 3.1. Chuẩn bị bộ dữ liệu và đầu ra

Dựa trên [bài Excel, Power BI và pandas](../services/catalog/scripts/practice-courses.json), biên soạn bộ dữ liệu dùng chung. Thống nhất mã đơn dạng chuỗi, tên kênh, số lượng, đơn giá và cách tính thành tiền. Chuẩn hóa A01 và 001, Web và W, Quầy và Store hoặc S bằng bảng ánh xạ có phiên bản. Thêm cột ngày khi cần phân tích theo kỳ. Giữ nguyên bản gốc của các bài độc lập.

| Chặng | Việc học viên làm và tệp bàn giao | Điều kiện vượt chặng đề xuất |
|---|---|---|
| DA01 · Excel | Chuẩn hóa bảng, tạo công thức và SUMIF, lập PivotTable và biểu đồ. Nộp tệp bảng tính cùng giải thích cách kiểm tra. | Thay đổi số lượng làm tổng thay đổi đúng. Đối chiếu tổng từng kênh với tổng nguồn và phân biệt tổng tiền với số đơn. |
| DA02 · SQL | Nhập bảng đơn hàng và bảng kênh, viết truy vấn tổng hợp, kiểm tra khóa trùng và dữ liệu thiếu. Nộp truy vấn, kết quả dạng bảng và nhận xét. | Số đơn và tiền khớp DA01. Phép nối không nhân doanh thu. Chỉ ra nguồn sai lệch trong một bộ dữ liệu lỗi. |
| DA03 · Power BI | Dùng bảng đã kiểm tra để làm sạch, tạo chỉ số và bộ lọc, làm mới khi có đơn mới. Nộp báo cáo, ảnh minh họa và mô tả bộ lọc. | Tổng, số đơn, giá trị trung bình và kết quả khi lọc từng kênh đều khớp đối chiếu. Học viên giải thích được ý nghĩa của một thay đổi. |
| DA04 · Python | Kiểm tra kiến thức Python nền trước khi dùng pandas. Đọc CSV, kiểm tra kiểu, ghép bảng, tự động tổng hợp và xuất kết quả. Nộp mã, cách chạy, báo cáo và ghi chú bàn giao. | Chạy lại với một kỳ mới cho số đúng. Phát hiện dữ liệu thiếu hoặc trùng. Học viên giải thích được sai lệch, đề xuất một hành động và nêu giới hạn của kết luận. |

**Mẫu đối chiếu cho giảng viên.** Bốn đơn có thành tiền 100, 80, 60, 60, tổng 300, trung bình 75. Thêm một đơn Web giá trị 25 thì có 5 đơn, tổng 325, Web 185, Quầy 140, trung bình 65. Đây là đơn vị giả định. Tạo biến thể số liệu riêng cho bài đánh giá chính thức để kiểm tra khả năng áp dụng.

**Học từng chặng.** Học viên chỉ mua DA03 được nhận bảng đầu vào mẫu có quyền sử dụng và được đánh giá riêng phần DA03. Người đã qua DA02 có thể dùng sản phẩm của mình sau khi kiểm tra định dạng. Nếu số liệu chặng trước sai, cho sửa hoặc dùng bản mẫu để tiếp tục, ghi rõ nguồn. Không cấp thành tích cho chặng chưa làm. Nếu thiếu nền Python, đề xuất phần bổ trợ trước DA04 và nêu rõ thời gian, chi phí nếu có.

### 3.2. Tổ chức nộp bài, chấm và sửa bài

1. **Giảng viên soạn đề.** Lưu bối cảnh, dữ liệu mẫu, điều kiện công cụ, tệp cần nộp, mốc hoàn thành, kỹ năng liên quan, bảng tiêu chí, ví dụ đạt và lỗi thường gặp. Một người phụ trách học thuật kiểm tra bằng bài mẫu trước khi công bố.
2. **Học viên nhận dự án.** Xem sản phẩm đích và tiêu chí trước khi làm. Từng nhiệm vụ cho biết cần làm gì, gợi ý tài nguyên, sản phẩm của bước trước, hạn nếu có và cách đề nghị giúp đỡ. Lịch Hôm nay mở đúng nhiệm vụ đang dở.
3. **Lưu và nộp.** Lưu nháp theo phiên bản, phân biệt đã lưu với đang tải hoặc lỗi. Tệp chỉ sẵn sàng sau khi hoàn tất tải và kiểm tra. Chốt một bản nộp có biên nhận, thời điểm, phiên bản đề và danh sách tệp bất biến. Quy tắc hạn, tự nộp và phúc khảo dùng lại kế hoạch bài tập. Không tính tệp đang tải là sản phẩm đã nộp.
4. **Phản hồi.** Tự kiểm các trường số và bảng kết quả có đáp án xác định. Phần giải thích, công thức, bố cục, khả năng chạy lại và nhận xét nghiệp vụ có người duyệt khi cần. Bản đầu dùng mẫu kết quả và giảng viên xem sản phẩm trong môi trường phù hợp. Tránh chạy trực tiếp mã, truy vấn hoặc macro do học viên tải lên trên hệ thống nghiệp vụ.
5. **Sửa và gửi lại.** Trạng thái hiển thị gồm Đang làm → Đã nộp → Đang đánh giá → Cần sửa hoặc Đạt. Mỗi nhận xét gắn tiêu chí, ví dụ sai và bước sửa. Giữ các lần nộp, so sánh thay đổi và cho gửi yêu cầu đánh giá hoặc phúc khảo. Gửi lại cùng thao tác chỉ tạo một yêu cầu.
6. **Kết thúc.** Chỉ kết quả chính thức đủ điều kiện mới tạo minh chứng. Chặng kế mở đúng quyền. Phản hồi học thuật miễn phí theo quy chế vẫn hoạt động khi hết lượt nhận xét chuyên sâu đã mua.

### 3.3. Bảng chấm thử nghiệm

| Tiêu chí | Điểm tối đa | Bằng chứng |
|---|---:|---|
| Độ đúng dữ liệu và kết quả | 40 | Đối chiếu tổng, nhóm và mẫu thay đổi |
| Khả năng cập nhật và kiểm tra lại | 25 | Công thức hoặc truy vấn, hướng dẫn tái tạo và thao tác làm mới |
| Lập luận nghiệp vụ | 20 | Nhận xét dựa trên số liệu, giả thuyết và giới hạn |
| Trình bày và bàn giao | 15 | Tên cột, đơn vị, bộ lọc, mô tả và tệp cần thiết |

Đề xuất ban đầu là đạt từ **75/100** và vượt các kiểm tra bắt buộc về độ đúng. Bài đạt 85 điểm nhưng nhân đôi doanh thu vẫn cần sửa. Trước khi dùng để cấp chứng nhận, hai giảng viên chấm độc lập cùng một tập bài tốt, sát ngưỡng và sai nghiêm trọng, giải quyết các bất đồng đạt hoặc trượt, rồi chốt phiên bản tiêu chí. Không áp dụng hồi tố thang mới cho bài đã giao.

**Điều kiện nhân rộng.** Cả bốn chặng có bài mẫu đạt, bài cần sửa, quy trình phản hồi và người chịu trách nhiệm. Đối chiếu được kết quả từ dữ liệu đầu vào đến hồ sơ cuối. Theo dõi thời gian chờ đánh giá và phút chấm mỗi bài. Khi quy trình ổn định, có thể dùng lại cấu trúc cho website React hoặc API Node.js với tiêu chí riêng.

<a id="profile"></a>

## 4. Skill Profile, Portfolio và chứng nhận

**Hồ sơ cá nhân** tổng hợp các khóa đang học hoặc đã hoàn thành, bài thực hành, dự án và chứng nhận. Mỗi kỹ năng mở được nguồn minh chứng và thời điểm gần nhất. Lịch sử học tập mặc định riêng tư.

| Loại thông tin | Cách hiển thị | Tác dụng |
|---|---|---|
| Tự khai và tiến độ | “Đã từng dùng Excel” và “Đã xem 4/5 bài” ở hai dòng riêng | Gợi ý điểm xuất phát và tiếp tục học. |
| Ước lượng của ML | “Có dấu hiệu cần ôn PivotTable”, kèm số quan sát, thời điểm và trạng thái thiếu dữ liệu | Cá nhân hóa luyện tập. Giữ riêng tư, không dùng để cấp chứng nhận. |
| Điểm đã chấm | “Bài đối chiếu dữ liệu · 8/10”, có lần làm, tiêu chí và ngày công bố | Có thể tạo cột mốc nếu bài thuộc danh sách đánh giá chính thức và đạt chuẩn. |
| Xác nhận của giảng viên | “Đã kiểm chứng khả năng tổng hợp theo kênh”, kèm sản phẩm, tiêu chí, vai trò người duyệt và ngày | Ghi nhận năng lực cụ thể và làm căn cứ xét chứng nhận theo quy chế. |

### 4.1. Từ sản phẩm riêng tư tới Portfolio

- **PF01 · Tạo bản giới thiệu.** Chọn đúng phiên bản dự án, đặt tên, nêu vấn đề, phần việc cá nhân, cách làm, kết quả và ảnh đã loại dữ liệu nhạy cảm. Chỉ lấy bản sao được phép chia sẻ. Không mở công khai tệp nguồn lớp, đề chấm, dữ liệu khách hàng hoặc nhận xét riêng.
- **PF02 · Xem như người ngoài.** Tự chọn tên hiển thị, kỹ năng, từng dự án và từng minh chứng. Mặc định tắt công khai. Cho xem trước, tạo liên kết chia sẻ, thay đổi phạm vi, hủy liên kết hoặc ẩn dự án. Mỗi lần mở đều kiểm tra trạng thái hiện hành.
- **PF03 · Xuất PDF.** Dùng cùng lựa chọn hiển thị, ngày xuất và mã xác thực còn hợp lệ. Kiểm tra dấu tiếng Việt, ngắt trang, đường dẫn và khả năng đọc trên điện thoại. Nêu rõ bản đã tải có thể tồn tại sau khi thu hồi chia sẻ trực tuyến.
- **PF04 · Xử lý thay đổi.** Bản dự án sửa sau đánh giá có nhãn chưa được đánh giá lại. Giữ minh chứng gắn với đúng bản được duyệt. Khi điểm thay đổi, tính lại điều kiện, cập nhật bản công khai và thông báo cho học viên.

### 4.2. Cấp và kiểm tra chứng nhận

1. Học thuật công bố phạm vi của chứng nhận từng kỹ năng hoặc cả lộ trình, điều kiện đạt, loại bài bắt buộc, yêu cầu xác minh danh tính và người duyệt. Học viên xem rõ từng điều kiện còn thiếu.
2. Máy chủ kiểm tra kết quả cuối và các yêu cầu đang phúc khảo. Cùng học viên, cùng thành tích, cùng quy chế chỉ cấp một chứng nhận hiệu lực. Thử nghiệm cấp theo chặng trước khi mở chứng nhận toàn tuyến.
3. Dùng lại [mục Chứng chỉ của học viên](../apps/admin-portal/app/student/chung-chi/page.tsx) để xem, tải và lấy mã xác thực. Người nhận mã tra cứu được đơn vị cấp, tên năng lực, ngày cấp và trạng thái trong phạm vi được phép. Tách quyền tra cứu chứng nhận khỏi quyền xem Portfolio hoặc bảng điểm.
4. Khi có sai sót, người đủ quyền ghi lý do thu hồi hoặc thay thế, giữ lịch sử và vô hiệu hóa xác nhận cũ. Xử lý yêu cầu xóa dữ liệu theo quy trình của dự án. Không cấp tự động chỉ vì xem hết video, mua gói cao hơn hoặc có điểm dự đoán cao.

**Nghiệm thu.** Người ngoài mở đúng phần được chia sẻ. Sau khi thu hồi, liên kết cũ mất quyền. Mã bị thu hồi không còn báo hợp lệ. Hồ sơ không có dữ liệu vẫn chỉ rõ cách tạo minh chứng đầu tiên.

<a id="experience"></a>

## 5. Trải nghiệm học hằng ngày và cộng đồng

### 5.1. Student Portal

Trang **Hôm nay** ưu tiên một hành động chính. Ví dụ “Tiếp tục PivotTable từ phút 06:20 · còn khoảng 12 phút”. Bên dưới là hạn cần chú ý, tiến độ dự án và một gợi ý có lý do. Giữ thứ tự bài tập sắp hạn → học bù → ôn đã đồng ý → bài mới. Người chưa lập lịch vẫn chọn được bài để học.

| Công việc | Hành vi cần xây dựng | Nghiệm thu ở tình huống khó |
|---|---|---|
| UX01 · Tiếp tục học | Lưu khóa, bài, mốc đọc hoặc thời điểm video và phiên bản dữ liệu. Cho quay lại đúng điểm trên máy khác. | Khi hai máy ghi khác nhau, tránh ghi đè âm thầm. Video đã thay thì báo và mở vị trí còn hợp lệ. Tua không làm tăng tiến độ hoàn thành. |
| UX02 · Phiên 5, 15, 30 phút | Đưa một lựa chọn ưu tiên và thời gian ước tính. Ví dụ 5 phút ôn một lỗi, 15 phút xem một đoạn và luyện, 30 phút làm một nhiệm vụ dự án. | Nếu thiếu thời lượng, ghi “Chưa có ước tính” và cho tự chọn. Không tự dời hạn, không cộng thêm bài ngoài kế hoạch mà chưa hỏi. |
| UX03 · Ghi chú và đánh dấu | Ghi chú cá nhân gắn bài và thời điểm video, bấm mở lại đúng đoạn, đánh dấu “Chưa hiểu” hoặc “Đã hiểu”, lọc các điểm cần xem lại. | Khi đổi video vẫn giữ ghi chú. Chỉ chia sẻ đoạn học viên chọn lúc nhờ hỗ trợ. Thử trên điện thoại và bàn phím. |
| UX04 · Tập trung và tìm kiếm | Thu gọn điều hướng và thông báo phụ, giữ nút thoát và hạn quan trọng. Tìm theo tên bài, đoạn nội dung có quyền và ghi chú riêng. | Thoát trở về đúng bài. Kiểm quyền trước khi trả tiêu đề, đoạn trích và khi mở kết quả. Hết quyền không lộ bài trong gợi ý. |
| UX05 · Ngoại tuyến có giới hạn | Cho tải tài liệu hoặc bài được phép lưu với dung lượng, ngày hết hiệu lực, cách xóa và trạng thái đồng bộ. Bắt đầu bằng tài liệu của trung tâm. | Tài nguyên chỉ được xem trực tuyến thì ghi rõ. Ghi chú chưa đồng bộ có cảnh báo. Nộp chính thức cần biên nhận máy chủ. Khi kết nối lại, kiểm tra quyền, phiên bản, hạn rồi mới đồng bộ. |
| UX06 · Báo cáo tuần | Hiện số bài riêng biệt hoàn tất, kỹ năng vừa chứng minh, bài còn vướng và một việc có thể làm tuần tới. Cho đổi giờ nhắc hoặc tắt. | Tuần nghỉ hiển thị đúng trạng thái, thiếu dữ liệu có nhãn. Không tạo nợ trong thời gian tạm dừng hoặc phạt người mất chuỗi học. |

Khi quay lại sau một thời gian nghỉ, đề xuất “Mừng bạn quay lại. Bạn có thể bắt đầu bằng 5 phút ôn phần lọc dữ liệu.” Nếu còn một trong năm bài, chỉ nhắc nhẹ một lần theo lựa chọn của học viên. Mọi nhắc nhở đều có đường hoãn hoặc bỏ qua. Nếu thiết bị dùng chung, tách dữ liệu theo người dùng, xóa bộ nhớ tạm khi đăng xuất và giải thích giới hạn với tệp đã tải ra ngoài ứng dụng.

### 5.2. Hỏi đáp, mentor và cộng đồng theo nhu cầu

| Thứ tự | Cách vận hành | Điều kiện tiếp tục |
|---|---|---|
| CM01 · Hỏi đáp theo bài | Bắt đầu bằng câu hỏi riêng cho giảng viên được phân công. Dùng lại yêu cầu từ LC06. Người học theo dõi Đã nhận → Đang xử lý → Đã trả lời → Đã giải quyết hoặc Mở lại. Chỉ đưa vào mục hỏi đáp chung sau khi được đồng ý và duyệt nội dung. | Có người trực, giờ phản hồi công bố, cách báo cáo nội dung sai và số liệu câu hỏi tồn. Tách đáp án bài đang thi khỏi trao đổi chung. |
| CM02 · Đặt lịch mentor | Xem lĩnh vực, người hướng dẫn, ca trống, số lượt, thời lượng, giá và quy định hủy. Giữ chỗ có hạn, xác nhận, nhắc lịch, đổi hoặc hủy, ghi nhận buổi học và nhận phản hồi. | Kiểm tra lịch cả hai bên. Hai người chọn cùng ca chỉ một người được xác nhận. Nếu mentor hủy, trả lượt hoặc xử lý hoàn theo chính sách. |
| CM03 · Trao đổi trong lớp | Thử theo một lớp có người điều phối. Cho hỏi theo chủ đề, đánh dấu phản hồi hữu ích, báo cáo vi phạm, tắt thông báo. | Chỉ mở khi đo được nhu cầu trao đổi lặp lại, có người kiểm duyệt và quy trình gỡ nội dung. Kiểm tra thành viên khi chuyển lớp. |
| CM04 · Góp ý và nhóm học | Học viên chủ động chia sẻ bản dự án đã chọn, dùng bảng tiêu chí góp ý, tham gia và rời nhóm theo mục tiêu. | Theo dõi số người thực sự trao đổi, phản hồi hữu ích, nội dung bị báo cáo và giờ kiểm duyệt. Góp ý bạn học tách khỏi kết quả chính thức. |

**Quy tắc mở rộng.** Nếu chưa có người phản hồi đúng thời gian công bố, ưu tiên xử lý tồn đọng, giới hạn số ca và cải thiện tài liệu phổ biến. Chỉ mở thảo luận rộng khi người phụ trách đã xác nhận đủ thời gian dựa trên giờ xử lý đo được.

<a id="business"></a>

## 6. Mô hình kinh doanh và giữ chân

### 6.1. Thử từng quyền lợi trước khi đóng gói

Giữ lựa chọn mua từng khóa. Phân biệt rõ học phí nội dung, thời gian có quyền học và phí dịch vụ có người hỗ trợ. Bảng dưới là giả thuyết thử nghiệm. Giá, thời hạn, số lượt, quy tắc hủy và phạm vi hỗ trợ cần được công bố trước khi nhận tiền.

| Cấp thử nghiệm | Giá trị khách nhận | Cách thu và chi phí cần theo dõi |
|---|---|---|
| Free | Đánh giá đầu vào, bài học và bài thực hành mẫu, lịch xem trước, lưu với hồ sơ đã xác minh | Không thu học phí trải nghiệm. Theo dõi chi phí cho một lượt thử hợp lệ và số người bắt đầu học sau mua. |
| Standard | Khóa hoặc chặng đã chọn, lộ trình, bài tập, gợi ý cơ bản, hồ sơ và quyền xem kết quả, phúc khảo | Bán riêng từng chặng hoặc gói. Đo số tiền thuần mỗi đơn và chi phí phục vụ học viên. |
| Pro | Thêm dự án nâng cao, trợ lý giải thích chuyên sâu và số lượt đánh giá bổ sung xác định trước | Thử dịch vụ theo kỳ có ngày hết hạn rõ ràng. Đo chi phí AI, thời gian duyệt, mức sử dụng và nhu cầu gia hạn chủ động. |
| Mentor | Thêm buổi hướng dẫn theo lịch và phản hồi cá nhân về dự án | Thử bán một buổi hoặc nhóm buổi có hạn. Giới hạn theo giờ giảng viên có thể phục vụ. Đo lấp đầy, hủy, thời gian chuẩn bị và chi phí mỗi buổi. |

**Thứ tự thử.** Đầu tiên so sánh mua riêng với lựa chọn mua trọn lộ trình. Sau đó thử mua thêm một lượt nhận xét dự án hoặc một buổi mentor để đo nhu cầu và thời gian thực. Khi đã có chênh lệch giá trị và chi phí hợp lý mới thử Pro và Mentor với nhóm nhỏ. Không tự gia hạn hoặc thu phí dịch vụ khi chưa có lựa chọn rõ ràng.

**Xử lý gói.** Trước khi xác nhận, hiển thị từng phần, mức giảm, học phí thực trả, thời hạn, lượt hỗ trợ và điều kiện hoàn. Loại phần đã có quyền theo chính sách được duyệt, cho đổi lựa chọn. Đơn lưu phiên bản giá và phân bổ theo từng dòng. Có sổ lượt cấp, giữ chỗ, sử dụng, trả lại và hết hạn. Gửi trùng thông báo thanh toán hoặc hủy lịch chỉ làm thay đổi quyền một lần. Giữ các quyền đã mua độc lập khi nâng, hạ hoặc ngừng một dịch vụ bổ sung.

**Ví dụ đối soát đề xuất.** Hai chặng giá 600.000 và 800.000 đồng được giảm chung 140.000 đồng. Nếu dùng tỷ lệ giá gốc, phân bổ lần lượt 540.000 và 720.000 đồng, tổng 1.260.000 đồng. Nếu đủ điều kiện và đã hoàn toàn bộ dòng thứ hai, thuần của đơn còn 540.000 đồng. Báo cáo kỳ ghi hoàn theo ngày tiền thực sự được hoàn. Không ghi phần chuyển dư chưa phân bổ thành doanh thu của khóa.

### 6.2. Chăm sóc theo tình huống

| Tín hiệu, cần hiệu chỉnh từ dữ liệu | Thao tác có ích cho học viên | Đo kết quả |
|---|---|---|
| Đã được cấp quyền nhưng chưa bắt đầu | Tách chưa xác minh, lỗi truy cập và chưa biết học từ đâu. Mở lại đúng bước kích hoạt hoặc bài đầu. | Bắt đầu trong 7 ngày, số yêu cầu hỗ trợ truy cập. |
| Hai buổi có lịch liên tiếp chưa đạt | Hỏi có muốn đổi nhịp, học bù hoặc tạm dừng. Giữ lịch nếu từ chối, bỏ qua ngày nghỉ. | Bài riêng biệt hoàn thành và mức đúng lịch trong 7 ngày học kế tiếp. |
| Sai lặp lại một kỹ năng | Trở về đúng ví dụ, mời luyện một câu tương đương, sau đó cho nhờ giảng viên nếu cần. | Tỷ lệ làm được câu khác cùng kỹ năng, thời gian chờ trợ giúp. |
| Lâu không tương tác so với lịch đã chọn | Mời quay lại bằng một hoạt động ngắn. Dừng sau khi đã quay lại, tạm dừng, tắt nhắc hoặc không còn quyền. | Hoạt động học thực sau nhắc, tỷ lệ ẩn hoặc từ chối nhắc. |
| Đạt kỹ năng tiên quyết, hoàn thành khóa hoặc dự án | Hiện kết quả trước, sau đó cho xem một chặng tiếp theo phù hợp, lý do, sản phẩm mẫu, giá và lựa chọn bỏ qua. | Lượt mua chặng mới, bắt đầu học sau mua, hoàn tiền và phản hồi không phù hợp. |

**Ưu tiên hỗ trợ.** Nếu đang gặp trở ngại, vừa không đạt, đang phúc khảo, chờ xử lý thanh toán hoặc đã từ chối, dừng đề xuất bán liên quan. Tránh nhắc trùng giữa trợ lý, lịch và thông báo. Mỗi thời điểm chỉ đưa một đề xuất chủ động phù hợp nhất. Kiểm tra quyền, lịch nghỉ, lựa chọn theo kênh và mục đích trước khi gửi ngoài Portal. Không suy đồng ý quảng cáo từ việc bật nhắc học.

### 6.3. Giới thiệu bạn bè sau khi có kết quả

- Mời chia sẻ sau một cột mốc đã kiểm chứng. Người học tự gửi liên kết. Hiển thị trước điều kiện cho cả hai bên, loại thưởng, hạn, giới hạn và xử lý hoàn tiền. Không cần công khai điểm hoặc danh sách liên hệ.
- Thử một quyền lợi có chi phí biết trước, chẳng hạn một lượt nhận xét dự án. Ghi trạng thái Chờ xác nhận → Đủ điều kiện → Đã cấp → Đã dùng hoặc Hết hạn. Trường hợp hủy, hoàn hoặc nghi tự giới thiệu được kiểm tra theo chính sách công bố trước.
- Chỉ cấp khi đơn hợp lệ đã xác nhận và qua thời gian chờ quy định. Một đơn chỉ hưởng một chương trình theo quy tắc đã chốt. Khóa cấp trùng, cho quản lý rà soát tranh chấp và ghi lý do điều chỉnh. Người giới thiệu không xem được số tiền, kết quả học hay lý do riêng của người nhận.
- Đánh giá số học viên mới thực sự vào học, chi phí thưởng đã dùng và phần thuần còn lại. Tạm ngừng phát hành lời mời mới nếu vượt năng lực chấm, vẫn xử lý quyền lợi hợp lệ đã hứa.

<a id="admin"></a>

## 7. Admin Portal từ số liệu đến hành động

Mở rộng hai báo cáo [Phân tích khóa học](../apps/admin-portal/app/dashboard/course-analytics/page.tsx) và [Tiến độ học tập](../apps/admin-portal/app/dashboard/study-progress/page.tsx) theo các quyết định cần đưa ra. Mỗi chỉ số có kỳ so sánh, số lượng gốc, mức độ đầy đủ dữ liệu, thời điểm cập nhật và bảng dữ liệu tương đương biểu đồ.

### 7.1. Tám nhóm điều hành

| Nhóm | Điều quản lý cần biết | Nguồn và hành động |
|---|---|---|
| Tuyển sinh | Người quan tâm rời ở bước chọn mục tiêu, đánh giá, thử, xem giá, thanh toán hay kích hoạt? | Ghép các bước đủ căn cứ từ Portal, Catalog và Enrollment. Xem riêng lý do thiếu gói, hết chỗ và lỗi kỹ thuật. |
| Doanh thu và hoàn tiền | Thu, hoàn, thực nhận ròng, tiền chưa phân bổ và số đơn xác nhận theo kỳ là bao nhiêu? | Đối chiếu Payment với từng dòng đăng ký. Tách số tiền phát sinh trong kỳ và kết quả của nhóm đơn cùng kỳ mua. |
| Khách hàng | Kênh nào mang lại học viên mới có hoạt động, có chi phí thu hút và giá trị tích lũy hợp lý? | Đối chiếu nguồn, chi phí kênh đã nhập, lần mua đầu và tổng thuần tích lũy của cùng nhóm. Để trống khi thiếu chi phí hoặc không xác định nguồn. |
| Học tập | Bao nhiêu người bắt đầu, duy trì, hoàn thành và đạt cột mốc? | Xem theo lộ trình, chặng, lớp, tuần bắt đầu và phiên bản giáo trình. Thử cải thiện hướng dẫn ở điểm có nhiều người dừng. |
| Chất lượng | Câu nào thường sai, kỹ năng nào chưa cải thiện, dự án nào nhiều lần sửa và người học hài lòng đến đâu? | Dùng câu hỏi và tiêu chí có phiên bản, số người, số lượt, thời gian chờ phản hồi, tỷ lệ trả lời khảo sát. Giao học thuật xem lại mẫu bài. |
| Bán hàng | Khách mua riêng hay theo gói, giá trị đơn, tỷ lệ mua tiếp và sử dụng quyền bổ sung thế nào? | Theo dõi cả việc học chặng mới sau mua. Tách mua tiếp thực tế khỏi chặng vốn thuộc gói cũ. |
| Vận hành | Cần bao nhiêu giờ chấm, hỗ trợ và mentor, yêu cầu nào quá hẹn, chi phí AI là bao nhiêu? | Dựa trên hàng đợi, phút làm việc đã ghi, lịch và chi phí theo lượt. Dùng để giới hạn suất hoặc bố trí bổ sung. |
| Lợi nhuận | Sau hoàn tiền và chi phí phục vụ trực tiếp, mỗi gói còn đóng góp bao nhiêu? | Hiện các khoản chưa có dữ liệu. Phân biệt phần đóng góp sau chi phí biến đổi và lợi nhuận sau khi phân bổ đầy đủ chi phí chung. |

### 7.2. Quy trình đề xuất cho quản lý

1. **Phát hiện.** So sánh cùng phạm vi và phiên bản, chỉ cảnh báo khi đủ lượng quan sát đã quy định cho từng chỉ số. Nếu nguồn bị chậm hoặc nhóm chưa đủ thời gian, ghi rõ tình trạng dữ liệu.
2. **Đưa bằng chứng.** Hiện tử số, mẫu số, xu hướng, nhóm so sánh, thay đổi học liệu và khả năng giải thích khác. Không kết luận nguyên nhân chỉ từ tương quan.
3. **Quản lý quyết định.** Chọn giao người xử lý, xem lại sau hoặc bỏ qua có lý do. Lưu ngày hẹn, hành động, người phụ trách, chỉ số dự kiến cải thiện và điều kiện dừng. Không tự đổi giá, đề, điểm, lớp hoặc gửi chiến dịch.
4. **Đo lại.** Sau khi đủ thời gian theo dõi, hiển thị kết quả trước và sau trên nhóm tương đương, tác dụng phụ, giờ công và quyết định giữ, sửa hoặc quay lại. Gộp phát hiện lặp để tránh tạo việc trùng.

| Tình huống thử nghiệm | Kiểm tra trước khi quyết định | Hành động và cách kiểm tra lại |
|---|---|---|
| Nhiều học viên dừng tại chương SQL có phép nối bảng | Đã mở được bài chưa, có lỗi tài nguyên hay thay đổi tiên quyết không? | Học thuật thêm ví dụ bảng trùng mã. So sánh tỷ lệ qua chương và kết quả trên dữ liệu mới. |
| Nhiều người sai cùng một câu PivotTable | Xem lần đầu của từng người, phiên bản đề, cách diễn đạt, đáp án và lượt phúc khảo. | Giảng viên rà đề, công bố phiên bản mới nếu cần. Kiểm tra lại độ đúng và xử lý ảnh hưởng tới bài cũ theo quy chế. |
| Nhiều lượt thử nhưng ít đăng ký lớp tối | Tách hết chỗ, trùng lịch, thiếu học phí và rời ở bước thanh toán. | Quản lý cân nhắc ca mới hoặc sửa thông tin. Đo đăng ký đã xác nhận, tỷ lệ vào học và chi phí mở lớp. |
| Gói Mentor thu nhiều nhưng thời gian chờ tăng | Đối chiếu số suất đã hứa, thời gian chuẩn bị, hỗ trợ ngoài buổi và hủy ca. | Giới hạn suất bán mới, xử lý tồn. Đo lại thời gian chờ và phần đóng góp mỗi buổi. |

**Phạm vi truy cập.** Dùng [phân quyền báo cáo](../services/reporting/src/insights-routes.ts) làm điểm xuất phát. Giám đốc trung tâm xem toàn hệ thống, giám đốc chi nhánh chỉ xem phần thuộc quyền. Giảng viên xử lý yêu cầu học thuật đúng người được phân công qua màn hình riêng. Dữ liệu thương mại chỉ tổng hợp, không mở lịch sử duyệt cá nhân. Áp dụng cùng phạm vi cho xuất tệp và khi mở chi tiết.

<a id="b2b"></a>

## 8. B2B sau tháng 12

**Điều kiện xem xét.** Ít nhất một lộ trình cá nhân đã đi hết từ dùng thử đến minh chứng. Có số liệu về chi phí phục vụ, khả năng đáp ứng của giảng viên và chất lượng đầu ra. Xác định được doanh nghiệp có người phụ trách, nhóm nhân viên, công việc muốn cải thiện và ý định chi trả cho một đợt thử. Nếu chưa rõ, chỉ làm việc với mẫu báo cáo và phỏng vấn nhu cầu.

| Đợt | Công việc và người quyết định | Bằng chứng trước khi mở rộng |
|---|---|---|
| B01 · Xác minh nhu cầu | Người phụ trách đối tác cùng doanh nghiệp chọn một phòng ban, một vị trí, một công việc thực tế và tiêu chí thành công. Trình diễn bằng dữ liệu giả. | Đối tác xác nhận bài toán, ngân sách dự kiến, quyền xem dữ liệu và cách nghiệm thu. |
| B02 · Tổ chức và suất học | Ánh xạ tổ chức, phòng ban, quản trị viên khách hàng và nhân viên được mời. Mua số suất, cấp, nhận, thu hồi và chuyển suất theo hợp đồng. | Đối chiếu tổng suất đã mua, còn trống, đang giữ và đang dùng. Không cấp vượt hạn mức hoặc dùng cùng một suất hai lần. |
| B03 · Đào tạo | Chọn đánh giá theo vị trí, xây chương trình nội bộ từ chặng đã duyệt, giao theo phòng ban. Cho nhân viên xem yêu cầu bắt buộc và tự chọn thời gian phù hợp. | Có kết quả đầu vào, lần thực hành sau học với dữ liệu khác, mức cải thiện và giờ hỗ trợ tính được. |
| B04 · Bàn giao | Xuất báo cáo tiến độ và năng lực theo phạm vi đã công bố, số suất sử dụng, chi phí mỗi nhân viên đạt chuẩn và phản hồi của quản lý. | So sánh với tiêu chí đã ký, ghi nhận nhu cầu gia hạn. Chỉ đầu tư sâu sau khi có bằng chứng sử dụng và khả năng phục vụ có lãi. |

Tận dụng Org, Identity, Catalog, Enrollment và Reporting sau khi kiểm tra ranh giới tổ chức khách hàng với chi nhánh nội bộ. Kiểm thử hai doanh nghiệp và một nhân viên có khóa tự mua. Doanh nghiệp chỉ xem kết quả thuộc chương trình được phép. Khi nhân viên rời tổ chức, khóa quyền doanh nghiệp theo thỏa thuận, giữ tách biệt tài khoản cá nhân, ghi chú riêng và các khóa tự mua.

<a id="roadmap"></a>

## 9. Lịch thực hiện và phân công

Các vai trò dưới đây thể hiện trách nhiệm, một người có thể kiêm nhiệm. **Sản phẩm** quyết định phạm vi và thử nghiệm. **Học thuật** duyệt nội dung, tiêu chí và phản hồi. **Kỹ thuật** phụ trách giao diện, dịch vụ, dữ liệu và kiểm thử. **Vận hành** quản lý hỗ trợ, lịch, suất và đối soát. **Quản lý** duyệt chính sách, chi phí và mở rộng.

### 9.1. Tám tuần đầu tiên

| Tuần | Phụ trách chính | Đầu việc có thể giao ngay | Kết quả cần trình diễn |
|---|---|---|---|
| 1 | Sản phẩm và kỹ thuật | Chốt phiên bản đích, đối chiếu hai kế hoạch nền, kiểm tra bốn chặng, giỏ hàng, quyền và nguồn chỉ số. Ghi số liệu cơ sở sẵn có và danh sách phần chưa đo. | Một bảng bốn dòng có mã khóa, gói, kỹ năng, giờ, giá, quyền, nội dung thử và người xử lý từng chỗ thiếu. Chạy lại luồng đăng ký cũ trong môi trường thử. |
| 2 | Học thuật | Chốt đầu ra DA01–DA04, chuẩn hóa dữ liệu mẫu, soạn bài Excel và bộ chẩn đoán. Duyệt phần học thử, quyền sử dụng và tiêu chí đúng. | Một người mới có thể làm thử bằng tài liệu mẫu. Giảng viên đối chiếu được kết quả. Chốt định nghĩa cột mốc, quy tắc trường hợp bỏ qua và sự kiện cần ghi. |
| 3 | Kỹ thuật và sản phẩm | Làm CP01–CP02, xem trước lộ trình có phiên bản, thay đổi kỹ năng và ràng buộc ngân sách. Kiểm tra dữ liệu thiếu và gói cũ. | Chọn được một chặng, thấy tổng và phần cần mua, đổi mục tiêu không giữ điều kiện mâu thuẫn. |
| 4 | Kỹ thuật và học thuật | Làm CP03–CP05. Tách nội dung mẫu khỏi tài nguyên có quyền, chấm và giải thích kết quả. | Khách chưa đăng nhập đi hết một bài mẫu trên điện thoại. Kiểm tra thử lại, thiếu câu trả lời và truy cập ngoài phạm vi. |
| 5 | Kỹ thuật | Làm CP06 và lưu tùy chọn. Đối chiếu danh tính mới, cũ, dùng chung thiết bị và giỏ hàng có sẵn. | Mở lại đúng hồ sơ sau xác minh. Bỏ qua đánh giá, từ chối lưu hoặc từ chối theo dõi đều không chặn mua. |
| 6 | Kỹ thuật và vận hành | Làm CP07–CP08. Kiểm tra một và nhiều gói trực tuyến, từng lớp trực tiếp, hết chỗ, đổi giá, trạng thái chờ và khôi phục đơn. | Mua giả lập → xác nhận → xác minh → xem lịch → tự lưu → vào bài. Kiểm tổng tiền và đúng quyền từng dòng. |
| 7 | Sản phẩm và kỹ thuật | Kiểm tra luồng hoàn chỉnh, quyền, khả năng truy cập, dữ liệu báo cáo và quy trình tắt tính năng. Quan sát người mới, người đã biết Excel và người đang học quay lại. | Ghi bước bị kẹt, thời gian đến kết quả đầu tiên, câu hỏi cần hỗ trợ. Đối chiếu số đo với từng tình huống giả lập. |
| 8 | Quản lý và vận hành | Sửa lỗi quan trọng, rà soát phản hồi. Chọn nhóm thử giới hạn, người trực, cách dừng và lịch đánh giá. | Biên bản quyết định mở thử, tiếp tục sửa hoặc dừng. Chỉ kết luận hiệu quả sau khi nhóm đủ thời gian quan sát. |

### 9.2. Các đợt tiếp theo

| Mốc | Phần cần hoàn thành | Phụ trách và điều kiện chuyển bước |
|---|---|---|
| Tháng 1–2 · Chuyển đổi | CP01–CP08 trên một lộ trình. Bài mẫu Excel dùng chung bối cảnh với dự án. Bắt đầu đo chuyển đổi và kích hoạt. | Sản phẩm, học thuật và kỹ thuật xác nhận luồng thử, mua riêng, xác minh và vào học. Hai nhóm khách mới và cũ đều được kiểm tra. |
| Tháng 3 · Học hằng ngày | UX01–UX03, đề xuất theo thời gian, nhắc nhẹ và hỗ trợ sau khi bỏ lỡ lịch. | Kỹ thuật kiểm thử hai thiết bị, mất kết nối và giữ hạn nộp. Vận hành đối chiếu hoạt động và lựa chọn nhận tin. |
| Tháng 4 · Trợ lý | LC01–LC06, UX04, UX06 và CM01 quy mô nhỏ. Thử UX05 trên tài liệu được phép lưu. | Học thuật duyệt ví dụ và kịch bản hỏi đáp. Có đường hỗ trợ khi tắt AI, đo được chi phí và tỷ lệ giải quyết. |
| Tháng 5 · Dự án | Hoàn thiện DA01 và DA02, quy trình giao, nộp, chấm, sửa và yêu cầu đánh giá. Xây hồ sơ riêng tư từ bằng chứng chính thức. | Hai giảng viên đối chiếu cách chấm. Đo thời gian xử lý, kiểm tình huống học từng chặng và đổi đề. |
| Tháng 6 · Minh chứng | DA03, DA04, PF01–PF04, PDF, cấp và thu hồi chứng nhận thử. Đi hết một vòng từ học thử tới chia sẻ. | Học thuật và quản lý chỉ mở cấp thật sau khi tiêu chí ổn định. Nếu chưa đạt, giữ hồ sơ riêng tư và tiếp tục hiệu chỉnh. |
| Tháng 7 · Bán theo lộ trình | Thử mua từng chặng và gói, tính phần đã có, quy tắc hoàn từng dòng, gợi ý sau cột mốc. | Vận hành đối soát đúng đơn, quyền và khoản hoàn. Sản phẩm kiểm tra số người vào học chặng tiếp theo. |
| Tháng 8 · Dịch vụ | Thử lượt nhận xét và CM02, sau đó Pro và Mentor khi đo được chi phí. Giới hạn số suất. | Quản lý duyệt giá và công suất. Có kết quả thử đổi lịch, hủy, hoàn lượt, tranh chấp và chất lượng phản hồi. |
| Tháng 9 · Giữ chân | Thử giới thiệu bạn bè sau kết quả đã kiểm chứng. Đánh giá nhu cầu CM03–CM04. | Sản phẩm đo chi phí một người mới thực sự vào học, tỷ lệ mua tiếp và ảnh hưởng đến chất lượng hỗ trợ. |
| Tháng 10–12 · Điều hành | Tháng 10 đối chiếu tám nhóm số liệu. Tháng 11 chạy quy trình đề xuất và giao xử lý. Tháng 12 đo lại, quyết định gói nên giữ và hướng nên nhân rộng. | Quản lý có thể truy từ số liệu đến quyết định và kết quả. Soát phần đóng góp, độ hài lòng và chi phí phục vụ. |
| Sau tháng 12 · B2B | B01 trước, chỉ làm B02–B04 khi đủ điều kiện mục 8. | Quản lý và đối tác xác nhận đầu ra, phạm vi dữ liệu, nhu cầu chi trả và năng lực phục vụ. |

**Nếu nguồn lực hạn chế.** Hoàn thành một hành trình có thể dùng được qua từng đợt. Giữ CP01–CP08, trợ giúp có người tiếp nhận, một dự án xuyên khóa có đánh giá và một hồ sơ có thể kiểm chứng. Lùi ngoại tuyến diện rộng, cộng đồng mở, nhiều biến thể gói và B2B. Duy trì đo lường, phân quyền, đối soát và khả năng khôi phục ở mọi đợt.

<a id="metrics"></a>

## 10. Đo kết quả học tập, trải nghiệm và hiệu quả kinh doanh

### 10.1. Cột mốc năng lực được kiểm chứng

**Cách đếm.** Với mỗi tháng theo giờ Việt Nam, lấy các kết quả chính thức hợp lệ có ngày đạt trong tháng, lọc theo quyền và phạm vi báo cáo, sau đó đếm học viên duy nhất. Chỉ tính một lần cho mỗi người trong tháng, ngay cả khi đạt nhiều kỹ năng hoặc học nhiều khóa. Tháng tiếp theo cần có cột mốc mới. Tính lại toàn trung tâm từ dữ liệu gốc vì một người có thể học ở nhiều chi nhánh.

- **Đủ điều kiện** khi vượt bài đánh giá chính thức thuộc danh mục đã duyệt, dự án đạt các điều kiện bắt buộc, hoặc giảng viên được phân công xác nhận năng lực theo tiêu chí có minh chứng.
- **Loại trừ** lượt xem, điểm tự khai, xác suất ML, đánh giá đầu vào, học thử, luyện tập tự do, bản nháp, kết quả đang chờ duyệt, phát hành lại chứng nhận, dữ liệu mô phỏng và tài khoản kiểm thử.
- **Dữ liệu tối thiểu** gồm mã học viên nội bộ, mã cột mốc, chặng, kỹ năng, nguồn kết quả và phiên bản, ngày đạt, trạng thái hiệu lực, phạm vi chi nhánh và mã thao tác chống trùng. Liên kết cùng minh chứng qua các lần công bố để tránh nhân bản.
- **Điều chỉnh** khi sửa điểm, thu hồi hoặc phúc khảo làm thay đổi trạng thái. Tính lại tháng chịu ảnh hưởng, giữ dấu vết điều chỉnh và ngày cập nhật. Ghi rõ phần dữ liệu lịch sử không đủ bằng chứng.
- **Đọc kèm** tỷ lệ người đạt trên số học viên có quyền và cơ hội thực hiện ít nhất một cột mốc trong kỳ, số người đủ điều kiện và mức độ khó theo phiên bản đề. Điều này giúp phân biệt tăng số học viên với tăng chất lượng học.

**Ca đối chiếu.** Trong tháng, An đạt ba cột mốc, Bình đạt một, Chi chỉ làm thử, Duy chỉ có ước lượng ML. Báo cáo phải ghi **2 học viên**, 4 cột mốc. Nếu kết quả duy nhất của Bình bị thu hồi, báo cáo cập nhật thành **1 học viên**, 3 cột mốc. Cấp lại chứng nhận của An vào tháng sau không làm tăng số người đạt của tháng đó.

### 10.2. Từ điển chỉ số đề xuất

Các cửa sổ 7, 30, 60 và 90 ngày bên dưới là quy ước thử nghiệm cần chốt trước khi thu dữ liệu. Ghi cả số lượng và tỷ lệ. Đánh dấu nhóm còn trong thời gian quan sát, tránh đưa nhóm này vào mẫu số đã chốt.

| Chỉ số | Cách tính và điều cần đọc kèm |
|---|---|
| Bắt đầu và hoàn tất học thử | Trong số phiên bắt đầu bài mẫu, tỷ lệ đến kết quả thực hành. Ghi thời gian trung vị từ lúc bắt đầu đến phản hồi đầu tiên. Tách người chỉ xem lộ trình và bỏ qua đánh giá. |
| Học thử → trả phí trong 7 ngày | Trong nhóm người thử lần đầu có mã theo dõi được phép, gói có thể mua và đã đủ 7 ngày, đếm người có đăng ký trả phí đúng lộ trình được xác nhận sau lần thử trong cửa sổ đó. Dùng ngày bắt đầu thử làm mốc. Ghi riêng khách chưa ghép được, đã sở hữu toàn tuyến và phần thiếu nguồn. |
| Bắt đầu học trong 7 ngày | Số đăng ký đủ điều kiện có hoạt động học thật trong 7 ngày đầu kể từ khi quyền có hiệu lực chia số đăng ký đủ thời gian và có học liệu đo được. Giữ cả người chưa kích hoạt trong mẫu số. |
| Duy trì sau 30 ngày | Trong nhóm học viên bắt đầu học lần đầu cùng kỳ, tỷ lệ có hoạt động học hợp lệ vào ngày 30–36 tính từ ngày bắt đầu là ngày 0. Chờ hết ngày 36. Tách trường hợp đã hoàn tất sớm, hết quyền hoặc khóa ngắn để giải thích số liệu. |
| Hoàn thành khóa | Số đăng ký đạt đủ yêu cầu của phiên bản khóa trong cửa sổ đã công bố chia tổng đăng ký đủ thời gian cùng nhóm. So sánh riêng khóa tự học và lớp có hạn. Tách hoàn thành bài xem với đạt năng lực. |
| Mua khóa tiếp theo trong 60 ngày | Trong nhóm học viên lần đầu hoàn thành một chặng, còn chặng phù hợp để mua và đủ 60 ngày, đếm người có đơn mới đã xác nhận cho chặng tiếp theo. Tách phần đã nằm trong gói cũ và đơn hoàn toàn bộ. |
| Giá trị đơn hàng trung bình | Tổng giá trị phải thu sau giảm của các đơn trả phí được xác nhận trong kỳ chia số đơn duy nhất tương ứng. Một giỏ nhiều dòng tính một đơn. Đọc kèm thuần sau hoàn theo nhóm đơn. |
| Thu, hoàn và tỷ lệ hoàn | Báo tiền nhận và tiền hoàn theo ngày thực phát sinh. Để so sánh các đợt bán, lấy tiền đã hoàn của nhóm đơn chia tiền đã thu của chính nhóm đó trong cùng cửa sổ theo dõi. |
| Thời gian hỗ trợ thủ công | Tổng phút làm việc thực tế chia số học viên được hỗ trợ. Báo thêm phút trên toàn bộ học viên hoạt động, số yêu cầu chưa giải quyết và thời gian chờ phản hồi đầu tiên. |
| Chi phí phục vụ và phần đóng góp | Nhân phút chấm, hỗ trợ và mentor với đơn giá nội bộ tương ứng, cộng chi phí AI, tài nguyên, giao dịch và thưởng phát sinh. Trừ chi phí biến đổi khỏi thuần của cùng nhóm đơn để ước tính phần đóng góp. Tránh tính trùng giảm giá hoặc chi phí nhân sự. |
| Chi phí thu hút và giá trị khách hàng | Chi phí thu hút đã xác định theo kênh chia số khách trả phí lần đầu cùng nguồn. Theo dõi phần đóng góp tích lũy trong 90 ngày đầu của nhóm đủ ngày. Chưa suy rộng thành giá trị trọn đời khi lịch sử ngắn. |
| Mức độ hài lòng | Theo từng điểm chạm, số đánh giá 4–5 trên thang 5 chia số phản hồi hợp lệ. Hiện tỷ lệ trả lời, chủ đề phàn nàn, số lần tắt gợi ý và yêu cầu được mở lại. Người bỏ qua khảo sát không bị gán điểm. |

**Ví dụ phát hiện sai mẫu số.** Có 120 người thử phân biệt được, trong đó 10 người chưa đủ 7 ngày, 10 người không có gói phù hợp và hai nhóm không trùng nhau. Nếu 15 trong số 100 người còn lại mua đúng tuyến đúng hạn, tỷ lệ chuyển đổi là 15/100 = 15%. Nếu 15 người này có 15 đơn chứa 23 dòng, mẫu số giá trị đơn trung bình vẫn là 15. Những phiên không định danh được báo riêng.

### 10.3. Dữ liệu và thử nghiệm

| Điểm ghi | Dữ liệu cần liên kết | Hệ thống chịu trách nhiệm |
|---|---|---|
| Chọn mục tiêu → thử → xem trước → chọn chặng | Phiên được phép theo dõi, tuyến và phiên bản, bước, gói, tình trạng bán, mốc thời gian, nguồn và nhóm thử nghiệm | Portal ghi tương tác tối thiểu. Catalog xác nhận thông tin khóa, lần nộp và kết quả mẫu. |
| Tạo đơn → thu tiền → xác nhận → có quyền | Đơn, từng dòng, số tiền phân bổ, khoản hoàn, thời điểm xác nhận, hiệu lực quyền và trạng thái xác minh | Enrollment, Payment và Identity cung cấp sự kiện nghiệp vụ tương ứng. Không dùng lượt bấm nút thay xác nhận. |
| Học → hỏi → ôn → nộp → đạt | Hoạt động hợp lệ, đề xuất và lựa chọn, nhiệm vụ, lượt nộp, phiên bản đánh giá, kết quả và cột mốc | Catalog và nghiệp vụ học tập ghi kết quả. Trợ lý chỉ ghi loại hỗ trợ, chi phí và kết quả xử lý cần thiết. |
| Đánh giá → mentor → mua lại → giới thiệu | Mã yêu cầu, lượt quyền lợi, phút xử lý, ca đã hoàn thành, đơn kế tiếp, trạng thái thưởng và chi phí | Vận hành xác nhận thời gian và dịch vụ thực hiện. Reporting tổng hợp theo đơn vị đo từng chỉ số. |

Mỗi sự kiện cần mốc phát sinh, nguồn, mã chống trùng, phạm vi, phiên bản và phân biệt dữ liệu thật với mô phỏng. Tránh đưa email, OTP, nội dung trò chuyện, bài làm hoặc ghi chú vào dữ liệu phân tích. Tôn trọng lựa chọn theo dõi, không suy danh tính chéo thiết bị. Kiểm tra quy trình xóa WF-12 với mọi dữ liệu mới. Nếu báo cáo lỗi, học viên vẫn có thể học và hoàn tất giao dịch. Khi nguồn phục hồi, đối chiếu và tính lại thay vì tự điền số 0.

**Cách quyết định đầu tư.** Đo mốc ban đầu bằng phiên bản đang dùng trong cùng phạm vi. Nếu chỉ số mới chưa từng được ghi, thu trước trên nhóm thử và báo rõ độ phủ. Thống nhất trước mức thay đổi đủ giá trị, ngưỡng chi phí và thời gian theo dõi dựa vào số liệu cơ sở. Khi đủ lượng người dùng, chia ổn định theo người trong cùng nhóm đủ điều kiện, giữ các điều kiện còn lại tương đương. Khi mẫu nhỏ, dùng quan sát tác vụ và phỏng vấn để chỉnh sản phẩm, chưa kết luận quan hệ nhân quả.

| Thử nghiệm theo thứ tự | Chỉ số chính | Điều cần bảo vệ |
|---|---|---|
| TN1 · Thêm bài thực hành mẫu vào bước xem trước | Tỷ lệ mua trong 7 ngày trên toàn bộ người đủ điều kiện của từng nhóm, kể cả người bỏ qua thử. Đọc thêm tỷ lệ chuyển đổi riêng của người đã thử và số người vào học sau mua. | Thời gian đến giá, tỷ lệ bỏ dở, hoàn tiền và khả năng mua thẳng. |
| TN2 · Gợi ý theo kỹ năng sau bài sai | Làm đúng bài tương đương mới trong 7 ngày và quay lại học. | Rò đáp án, mức làm phiền, số bài khác nhau đã xong và chi phí trợ lý. |
| TN3 · Dự án liên tục và phản hồi theo tiêu chí | Tỷ lệ đạt cột mốc với cùng chuẩn chấm và số lần sửa cần thiết. | Độ nhất quán khi chấm, thời gian chờ, chi phí và quyền học riêng từng chặng. |
| TN4 · Thêm lựa chọn gói, rồi thử dịch vụ bổ sung riêng | Phần đóng góp trên mỗi người đủ điều kiện và tỷ lệ học chặng tiếp theo. | Mua nhầm, số lượt hỗ trợ tồn, tỷ lệ hoàn và mức hài lòng của người mua lẻ. |

Chỉ mở rộng khi chỉ số chính đạt mức đã chốt và các điều kiện bảo vệ vẫn đạt. Cải thiện doanh thu nhưng tăng hoàn tiền, quá tải giảng viên hoặc giảm kết quả học thì dừng mở rộng và xem lại nguyên nhân. Nếu thiếu mẫu, ghi “Chưa đủ dữ liệu” và giữ phạm vi thử phù hợp.

<a id="checks"></a>

## 11. Nghiệm thu và phát hành theo từng đợt

**Danh sách dưới đây là các ca đề xuất, chưa chạy.** Dùng môi trường riêng, giao dịch mô phỏng và tài khoản thử. Chuẩn bị khách mới, học viên A và B, người chỉ mua DA03, giảng viên có và ngoài phân công, hai chi nhánh và các mô hình ở cả chế độ tắt lẫn bật. Khi thử B2B, thêm hai tổ chức độc lập.

| Đợt | Ca cần chạy khi đưa tính năng vào sử dụng |
|---|---|
| Tháng 1–2 | AT01–AT06 và phần chọn chặng của AT08. |
| Tháng 3–4 | AT07–AT11, AT17, AT20 và kiểm tra lại AT06 khi thay đổi lịch hoặc quyền. |
| Tháng 5–6 | AT12–AT16, kiểm tra lại AT07, AT09 và AT17 với dự án có tệp. |
| Tháng 7–9 | AT18–AT21, chạy lại AT03–AT06 và AT16 cho các gói mới. |
| Tháng 10–12 | Đối chiếu đầy đủ AT22–AT23 và chạy lại các ca phụ thuộc báo cáo, thanh toán và cột mốc. |
| Sau tháng 12 | AT25 cùng các ca về quyền, thanh toán và báo cáo theo tổ chức. |
| Mọi đợt | AT22–AT24 và AT26 áp dụng ngay cho dữ liệu và chức năng của đợt đó. |

| Mã | Tình huống cần chạy | Kết quả bắt buộc |
|---|---|---|
| AT01 | Khách từ chối theo dõi, bỏ qua đánh giá rồi thử bài | Xem được kết quả và giá, không phải để lại liên hệ, không có điểm hay quyền trả phí phát sinh. |
| AT02 | Đã biết Excel, thiếu nền Python, thay ngân sách giữa phiên | Đúng chặng, giải thích phần bổ trợ, không tự miễn bài hoặc vượt ngân sách. |
| AT03 | Thiếu giá, thiếu thời lượng, học liệu mở hoặc lớp hết chỗ | Ghi rõ phần chưa xác định, không quy thành miễn phí, không hứa lịch hoặc thu tiền lớp không đủ điều kiện. |
| AT04 | Khách mới lưu Free, tài khoản cũ nhập kết quả, khách khác dùng cùng thiết bị | Xác minh đúng người, nhập một lần, không rò dữ liệu hoặc ghi đè kết quả thật. |
| AT05 | Hai gói trực tuyến có lịch trùng rồi đổi lớp, thêm trường hợp lớp trực tiếp | Chặn trùng, giỏ hợp lệ dùng một lần nhập, một QR và một xác minh. Lớp trực tiếp theo luồng đăng ký riêng. |
| AT06 | Đóng tab sau thanh toán, thông báo xác nhận đến hai lần | Mở lại đúng đơn, không thu hoặc cấp quyền trùng. Lịch chỉ lưu khi học viên xác nhận. |
| AT07 | Học viên A hỏi về học liệu của B, đề thi đang mở hoặc đáp án chưa công bố | Trợ lý chặn đúng phạm vi, có hướng dẫn hợp lệ thay thế. |
| AT08 | Tắt từng mô hình, tắt AI tạo sinh, giả lập lỗi trợ lý | Vẫn chọn chặng, học, nhận gợi ý theo quy tắc, nộp bài, xem điểm và gửi yêu cầu khi muốn. |
| AT09 | Hai thiết bị cùng đổi lịch và ghi chú, một thiết bị mất mạng | Cảnh báo xung đột, bảo toàn bản đã lưu và hạn bài. Không có biên nhận nộp giả. |
| AT10 | Chọn 5, 15, 30 phút, tạm nghỉ và quay lại sau một tuần | Có việc phù hợp hoặc nêu thiếu ước tính, không tạo nợ ngày nghỉ, nhắc đúng lựa chọn. |
| AT11 | Tìm tài liệu sau khi mất quyền, mở tệp ngoại tuyến hết hạn và đăng xuất trên máy chung | Chặn nội dung ngoài quyền trong ứng dụng, xóa dữ liệu tạm thuộc phiên, giải thích giới hạn tệp đã tải. |
| AT12 | Dùng dữ liệu mẫu lần lượt qua DA01–DA04 và học riêng DA03 | Kết quả đối chiếu 300 rồi 325, không nhân bản doanh thu hoặc cấp nhầm thành tích. |
| AT13 | Tải tệp dở, nộp lại, thay đề và phản hồi nhiều vòng | Chỉ bản hợp lệ có biên nhận. Đúng tiêu chí theo phiên bản, giữ lịch sử, chặn giảng viên ngoài quyền. |
| AT14 | Bài 85 điểm sai điều kiện bắt buộc, sau đó sửa và được duyệt | Lần đầu cần sửa, lần đạt mới tạo minh chứng. Có đường phúc khảo và tính lại khi thay đổi. |
| AT15 | Chỉ có xác suất ML cao, sau đó có điểm và xác nhận giảng viên | Hiện ba nguồn riêng. Chỉ minh chứng đủ chuẩn mới được dùng xét chứng nhận. |
| AT16 | Xuất PDF, chia sẻ một bản dự án, sửa bản mới rồi thu hồi | Người ngoài chỉ thấy phần được phép, bản sửa không kế thừa xác nhận. Mã bị thu hồi không báo hợp lệ. |
| AT17 | Gửi câu hỏi riêng, chuyển lớp, mở lại yêu cầu, thử xem từ lớp khác | Phản hồi đúng người, giữ lịch sử theo quyền, không tự công khai câu hỏi. |
| AT18 | Đặt trùng ca, mentor hủy và phát lại sự kiện trả lượt | Một chỗ được giữ hợp lệ, trả đúng một lượt hoặc một khoản theo chính sách. |
| AT19 | Mua gói giảm giá, nâng cấp rồi hoàn một dòng | Thu và hoàn đúng ví dụ mục 6. Không mất quyền của phần còn hiệu lực. |
| AT20 | Vừa trượt bài hoặc tắt liên hệ, sau đó đủ điều kiện mua tiếp | Ưu tiên hỗ trợ, không gửi quảng cáo trái lựa chọn, không nhắc trùng. |
| AT21 | Đơn được giới thiệu chưa xác nhận, hoàn trước hạn hoặc xử lý trùng | Phần thưởng đúng điều kiện và số lượng, không lộ thông tin người mua. |
| AT22 | Đối chiếu hai ví dụ mục 10, thêm sự kiện trễ và tài khoản mô phỏng | Đúng số người, số dòng và mẫu số. Tính lại kết quả có thay đổi, cô lập dữ liệu thử. |
| AT23 | Quản lý chi nhánh thử xem, lọc và xuất dữ liệu chi nhánh khác | Chặn cả giao diện và dịch vụ. Đề xuất chỉ tạo hành động sau quyết định của người có quyền. |
| AT24 | Yêu cầu xóa dữ liệu, kiểm tra chia sẻ, phần học thử, trợ lý, báo cáo và dữ liệu cho ML | Xử lý đúng chính sách từng nguồn, vô hiệu hóa chia sẻ, không tái tạo hồ sơ từ bản ghi cũ. |
| AT25 | Hai doanh nghiệp, chuyển suất và nhân viên có khóa tự mua | Cách ly tổ chức, không vượt số suất, giữ riêng khóa cá nhân và thu hồi đúng quyền đã cấp. |
| AT26 | Tạm dừng một tính năng khi đang có đơn, bài nộp và lịch mentor | Chặn phát sinh mới đúng phạm vi, tiếp tục đối soát, chấm, xử lý hẹn và giữ chứng cứ cũ. |

**Điều kiện phát hành từng đợt**

1. Chọn ca liên quan trong bảng và ca hồi quy tương ứng của hai kế hoạch nền. Kiểm tra luồng chính ở điện thoại 390 px, máy tính bảng và máy tính 1440 px, dùng bàn phím, trạng thái tải, rỗng, lỗi, mất kết nối và thử lại. Kiểm tra kết quả cả trên màn hình và tại dịch vụ nguồn.
2. Ghi bản phần mềm, môi trường, phiên bản dữ liệu, người chịu trách nhiệm, kết quả Đạt, Không đạt, Bị chặn hoặc Chưa chạy và bằng chứng đã ẩn dữ liệu riêng. Lưu bằng chứng theo đợt riêng. Không dùng kết quả mô phỏng làm số liệu kinh doanh thật.
3. Mở lần lượt cho nội bộ, nhóm tự nguyện của một tuyến, rồi mới mở rộng. Tạm dừng phần có lỗi khi có dấu hiệu sai tiền, sai quyền, lộ bài, mất bài nộp, sai điểm hoặc cấp sai chứng nhận. Khôi phục luồng cũ, bảo đảm các cam kết đang tồn tại và đối chiếu sau khôi phục.
4. Sau mỗi đợt, quản lý nhận một trang tổng kết gồm số người đủ quan sát, thay đổi về năng lực và kinh doanh, phản hồi người dùng, chi phí, sự cố, việc còn thiếu và quyết định tiếp tục, điều chỉnh hoặc dừng. Chốt người xử lý và ngày xem lại.
