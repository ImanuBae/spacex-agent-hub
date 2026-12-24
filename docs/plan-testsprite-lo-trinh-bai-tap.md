# Kế hoạch sửa tư vấn lộ trình và tự động hóa bài tập

**Trạng thái** · Đề xuất để triển khai. Chưa sửa ứng dụng, chưa chạy bộ kiểm thử trong tài liệu này.

Mục tiêu đầu tiên là để học viên nhận được lộ trình đúng với khóa đang bán, đăng nhập an toàn và học tiếp được. Kế hoạch này khép kín vòng lặp **cá nhân hóa lộ trình bằng thuật toán**: tư vấn đúng danh mục → chuyển ngữ cảnh sang lập lịch cá nhân → chẩn đoán đầu vào nhẹ (tùy chọn) → tự động giao, nộp và chấm bài tập (Mục 5) → đẩy tín hiệu kỹ năng yếu về quy tắc điều chỉnh lộ trình để học viên xác nhận → đo hiệu quả sau 7 ngày. Giảng viên thiết lập quy tắc một lần và xử lý ngoại lệ.

## 1. Kết quả đọc trực tiếp từ TestSprite

Trong [phiên TestSprite của SpaceX Trung Tâm Tin Học](https://www.testsprite.com/dashboard-v3/o/imanubaes-workspace-bdc0b113/projects/98dbfef2-d26f-406c-b189-1f7563717bac/agent/f18d3c65-9d45-43e8-9d77-24bab97854ab?tab=browser), phần Exploration ngày 22/12/2026 ghi nhận 40 endpoint và 9 tệp đã đọc. Dự án được đặt ở chế độ **Backend (API)**. Agent dừng khi hết credit. [Plan](https://www.testsprite.com/dashboard-v3/o/imanubaes-workspace-bdc0b113/projects/98dbfef2-d26f-406c-b189-1f7563717bac/agent/f18d3c65-9d45-43e8-9d77-24bab97854ab?tab=plan) hiển thị “No test plan yet”. Test Cases, Test Runs và Insights đều là “Not Started”.

| Bằng chứng khảo sát | Cách xử lý |
|---|---|
| Hỏi về Python, phân tích dữ liệu, ngân sách 5 triệu và học buổi tối nhận câu trả lời chưa kết nối được danh mục. | P0 · Kiểm tra đường gọi từ Conversation sang Catalog. Chưa đủ bằng chứng để kết luận Catalog bị ngừng. |
| Hai tin hỏi về khóa học và tin học văn phòng chỉ có một phản hồi. Lần hỏi Excel cơ bản chưa có câu trả lời sau 8 giây. | P0 · Tách trường hợp hai lượt độc lập, hai tin gửi sát nhau và truy xuất chậm. 8 giây là thời gian quan sát. |
| Yêu cầu gặp tư vấn viên chuyển phiên sang HUMAN, chưa thấy tin nhắn xác nhận trong lịch sử API. | P1 · Xác minh trạng thái mà khách thấy trong widget và hộp thư nhân viên. |
| Yêu cầu OTP cho email hợp lệ trả phản hồi khác nhau tùy tình trạng tài khoản. | P0 · Mã nguồn Identity và Portal cũng cho thấy khác biệt này. Ưu tiên sửa trước khi mở thêm tra cứu đơn qua email. |
| Trang chủ thiếu một số tiêu đề bảo mật và hiển thị công nghệ máy chủ tại thời điểm khảo sát. | P1 · Xác định cấu hình trên bản triển khai và kiểm tra ảnh hưởng tới các luồng thật. |
| TestSprite từng xác minh OTP thành công, đọc được danh sách bài và thời gian video. API quản trị đã kiểm trả 403 với vai trò học viên. Một số API riêng tư trả 401 cho khách, yêu cầu sai Origin bị từ chối. | Giữ các hành vi đúng làm mốc hồi quy. Chưa có bằng chứng đầy đủ cho lịch học, nhắc bài, quiz, phiên hết hạn và cách ly hai học viên. |

**Phạm vi bằng chứng.** TestSprite gọi `spacex.ap.vn` và ghi nhãn staging/test. [Biên bản phát hành](deploy-study-brand-2026-12-22.md) cũng dùng tên miền này. Trước mọi ca ghi dữ liệu, xác định đúng môi trường và phiên bản từng dịch vụ. Dùng dữ liệu mô phỏng trên hệ thống riêng. Bản làm việc có thay đổi ngoài Git tại `88d79e5`, có thể khác bản đã phát hành.

## 2. Thứ tự thực hiện

| Đợt | Việc phải làm | Điều kiện chuyển bước |
|---|---|---|
| 0 · Chuẩn bị | Chốt bản đang chạy của Portal, Gateway, Identity, Conversation, Catalog. Chuẩn bị bộ dữ liệu, tiêu chuẩn dữ liệu đầu vào (**Data Readiness**) cho khóa tham gia lộ trình (đủ `tracks`, `prerequisites`, `skills`, `hours`, bật học liệu máy chủ và thống nhất từ điển nhãn `skill` giữa khóa – bài – câu hỏi), ghi kết quả trước sửa cho từng ca bên dưới. | Tái hiện được hoặc có trạng thái “chưa tái hiện” kèm môi trường và bằng chứng. |
| 1 · P0 | Sửa tính riêng tư của OTP và lỗi tư vấn; chuẩn hóa gói thông số mục tiêu tư vấn để nối sang lịch học cá nhân. Có thể triển khai độc lập phần OTP và phần tư vấn. | Đăng nhập vẫn hoạt động, phản hồi công khai nhất quán. Cả ba kịch bản tư vấn có phản hồi hữu ích hoặc thông báo lỗi có thể xử lý. |
| 2 · P1 | Kiểm tra chuyển người thật, tiêu đề HTTP, học liệu, lịch học, nối ngữ cảnh tư vấn → `/student/lich-hoc`, nhắc bài, quiz, phân quyền và khép cổng nghiệm thu giao diện Portal còn mở từ [biên bản phần còn lại](acceptance-lo-trinh-remaining.md). | Đối chiếu API với màn hình thực tế trên máy tính và điện thoại. Không làm mất tiến độ cũ. |
| 3A · Mục 5 (Bài tập & phản hồi) | Thử nghiệm một chương có đề gắn nhãn kỹ năng trên một khóa, chạy trọn luồng giao → lưu nháp → nộp → chấm → đẩy tín hiệu kỹ năng yếu vào `study-rules.ts` → đề xuất ôn lại. | Đạt các ca tự động hóa và phản hồi lộ trình, gồm cả mất mạng, đóng tab và xử lý trùng, rồi mới mở cho khóa đã có đề. |
| 3B · Chẩn đoán đầu vào nhẹ | Sau khi 3A đạt, tái sử dụng cùng engine đề phiên bản và tự chấm cho bài chẩn đoán tùy chọn (5–10 câu gắn nhãn kỹ năng) trước khi lập lịch hoặc khi mới vào khóa. | Kết quả chỉ điền sẵn gợi ý kỹ năng vững/yếu và nhịp học để học viên xác nhận; có thể bỏ qua mà vẫn lập lịch được. |
| 4 · Phát hành | Kiểm tra hồi quy, đối chiếu dữ liệu trước và sau, mở theo khóa, theo dõi lỗi và đối chiếu bộ chỉ số hiệu quả cá nhân hóa sau 7 ngày. | Có thể tạm dừng giao mới mà vẫn bảo toàn bài đã giao, hạn nộp, bản nháp và điểm. |

## 3. Sửa các vấn đề TestSprite ghi nhận

### 3.1. Tư vấn lộ trình

Đọc [bộ tư vấn](../services/conversation/src/local-advisor.ts), [xử lý hội thoại](../services/conversation/src/app.ts), [tìm kiếm Catalog](../services/catalog/src/offer-search.ts) và [hợp đồng dữ liệu](../packages/contracts/src/catalog.ts). Bộ tư vấn đang dùng chung một thông báo cho nhiều lỗi trong khối tìm kiếm. Xử lý nền kiểm tra phiên bản hội thoại trước khi lưu phản hồi.

1. Chạy lại các câu hỏi ở mục 6 với bản Catalog đã xác định. Kiểm tra nhánh tư vấn đang bật, chi nhánh, dữ liệu gói/lớp và tương thích phiên bản giữa hai dịch vụ.
2. Đo riêng thời gian chờ, lỗi HTTP, lỗi đọc dữ liệu và trường hợp kết quả rỗng. Chỉ ghi mã tương quan, loại lỗi, số kết quả và thời gian. Tránh lưu nội dung cá nhân. Sửa nhánh đã tái hiện được.
3. Xử lý riêng trường hợp không có khóa phù hợp, thiếu lịch lớp hoặc dịch vụ tạm lỗi. Học phí và lịch lấy từ dịch vụ nguồn. Phân biệt giờ tự học mong muốn với giờ mở lớp đã xác nhận.
4. Đối chiếu lượt tin đến với phản hồi và phiên bản hội thoại. Hai lượt độc lập phải được trả lời riêng. Nếu gom hai tin sát nhau, phản hồi phải giải quyết đủ hai ý. Bỏ kết quả cũ không được làm mất yêu cầu mới.
5. [ChatSandbox](../apps/admin-portal/app/chat/ChatSandbox.tsx) đã có thông báo chuyển tư vấn viên theo trạng thái. Kiểm tra người dùng có nhìn thấy thông báo sau khi cuộn, mở lại hoặc tải lại. Chỉ bổ sung xác nhận khi còn thiếu, tránh hiển thị trùng.
6. Nối cầu từ phiên tư vấn sang Student Portal: chuyển gói thông số đã trích xuất (mục tiêu, trình độ/kỹ năng tự khai `known`/`missing`, quỹ giờ/tuần và thứ tự khóa đề xuất) sang `/student/lich-hoc` ở dạng điền sẵn (pre-fill) để học viên xem trước và xác nhận sau khi có quyền học. Không tự cấp quyền học và không tự đánh dấu bài đã hoàn thành từ kỹ năng tự khai.

### 3.2. Đăng nhập và phiên

- [Identity](../services/identity/src/learner.ts) trả lỗi khi không có tài khoản phù hợp. [API đăng nhập học viên](../apps/admin-portal/app/api/student-session/%5Baction%5D/route.ts) chuyển lỗi về giao diện. Với email đúng định dạng, thống nhất mã HTTP, cấu trúc dữ liệu, hành vi cookie, thời gian chờ và giới hạn gửi lại giữa các trường hợp. Chỉ gửi mã thật cho tài khoản đủ điều kiện. Không tạo tài khoản hoặc cấp quyền từ thao tác yêu cầu mã.
- Lời nhắc đề xuất là “Nếu email đủ điều kiện, bạn sẽ nhận được mã đăng nhập. Vui lòng kiểm tra cả thư rác.” Giữ kiểm tra định dạng, mã dùng một lần, hạn 5 phút và ràng buộc phiên. Dùng `Retry-After` cho đếm ngược trên [màn hình đăng nhập](../apps/admin-portal/app/student/login/page.tsx). Xác minh riêng luồng kích hoạt đơn đã thanh toán.
- Kiểm tra cấu hình HTTPS tại proxy và [Portal](../apps/admin-portal/next.config.ts). Tắt thông tin nền tảng không cần thiết, cấu hình chống nhúng và `nosniff`. Thử CSP ở chế độ báo cáo trước khi thực thi. Chỉ bật HSTS với phạm vi HTTPS đã xác nhận. Kiểm tra video, ảnh bìa, QR, tải tài liệu, chat và đăng nhập.
- Tham khảo hướng dẫn [OWASP về phản hồi xác thực](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), [OWASP về tiêu đề HTTP](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html) và [MDN về CSP ở chế độ báo cáo](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy-Report-Only).

## 4. Kiểm tra hành trình học viên

Dùng hai tài khoản học viên thử nghiệm có quyền khác nhau, một giảng viên được phân lớp và một giảng viên ngoài lớp. Chuẩn bị một khóa Python có đề theo chương, một khóa Excel có học phí xác định, một lớp buổi tối còn chỗ và một lớp hết chỗ. Lưu bản chụp dữ liệu Catalog ở thời điểm chạy để đối chiếu tên, học phí và lịch.

Tận dụng hộp thư mô phỏng nội bộ của [bộ kiểm tra đăng nhập](../scripts/test-login-50.mjs) trong môi trường cô lập. Mỗi phiên trình duyệt giữ cookie riêng và xử lý gia hạn bình thường. Không mở API đọc OTP, dùng mã cố định, sao chép cookie thật hoặc ghi mã vào báo cáo.

Dùng TestSprite cho các ca API phù hợp khi dịch vụ sẵn sàng. Các ca có đăng nhập có thể chạy độc lập bằng Playwright và bộ kiểm thử trong dự án. Ghi riêng kết quả của từng công cụ. Kiểm tra lại [lịch cá nhân](plan-lo-trinh-hoc-ca-nhan.md) và [quy tắc gợi ý](../services/catalog/src/study-rules.ts) trước khi gắn thêm điểm bài tập.

**Tiêu chuẩn dữ liệu khóa học (Data Readiness).** Khóa tham gia tự lập lộ trình phải bật quản lý học liệu máy chủ theo [hợp đồng học tập](../packages/contracts/src/learning.ts) (mở rộng có kiểm soát ngoài `DEMO-PYTHON` và `OER-*`), có đủ `tracks`, `prerequisites`, `skills`, `hours` theo [hợp đồng Catalog](../packages/contracts/src/catalog.ts), và dùng thống nhất bộ từ vựng nhãn `skill` giữa khóa học, bài học và câu hỏi. Đợt này giữ thuật toán chia lịch theo **số bài/ngày** trong [bộ lập lịch](../services/catalog/src/study-schedule.ts); khi `durationSeconds` phủ đủ giáo trình sẽ bổ sung tùy chọn chia theo **thời lượng (phút/ngày)**.

**Cổng nghiệm thu giao diện còn mở.** Gộp các hạng mục giao diện Portal chưa chạy ở [biên bản phần còn lại](acceptance-lo-trinh-remaining.md) (bộ lọc báo cáo, yêu thích, desktop/tablet/điện thoại, điều hướng bàn phím, xác nhận đề xuất trên màn hình) vào điều kiện nghiệm thu Đợt 2.

## 5. Tự động hóa bài tập, chẩn đoán nhẹ và vòng phản hồi lộ trình

Hiện [trang bài tập](../apps/admin-portal/app/student/bai-tap/page.tsx) chuyển đến trạng thái chưa hỗ trợ. [Quiz tự luyện](../apps/admin-portal/lib/student-lessons.ts) đang gắn với `DEMO-PYTHON`. Phần này là chức năng mới. Giữ quiz tự luyện và lịch sử cũ hoạt động độc lập.

### 5.1. Luồng đề xuất

| Mốc | Hệ thống tự thực hiện | Học viên thấy gì |
|---|---|---|
| Thiết lập một lần | Người có quyền chọn đề đã duyệt, chương, điều kiện giao, hạn, thang điểm, ngưỡng đạt và số lượt làm. Lưu phiên bản đề cùng đáp án ở máy chủ. | Hiển thị điều kiện, cách tính điểm và quy tắc tự nộp trước khi làm. |
| Giao | Khi hoàn thành chương hoặc đến lịch đã cấu hình, kiểm tra quyền học, tạo bài đúng một lần và gửi thông báo. | Bài mới trong “Hôm nay”, “Bài tập”, lịch và mục hạn nộp. |
| Làm bài | Tự lưu khi thay đổi câu trả lời. Kiểm tra phiên bản để hai thiết bị không ghi đè bản mới hơn. | Trạng thái “Đã lưu lúc…”, “Chưa đồng bộ” hoặc “Cần tải lại”. Đổi thiết bị mở đúng nháp đã lưu. |
| Nộp | Học viên có thể nộp sớm. Khi hết hạn, máy chủ tự chốt bản nháp cuối đã lưu hợp lệ, kể cả khi tab đóng. Không cần trình duyệt đang mở. | Thời điểm nộp, cách nộp và biên nhận. Có câu bỏ trống thì hiển thị rõ. |
| Chấm | Chấm theo phiên bản đề đã giao. Ghi một kết quả cho mỗi lượt, tự thử lại khi có lỗi kỹ thuật. | Điểm, trạng thái đạt, câu cần xem lại và bài ôn theo kỹ năng. |
| Theo dõi | Ghi kết quả vào tiến độ bài tập riêng với tiến độ xem bài; đẩy tín hiệu kỹ năng sai từ bài chấm về [quy tắc gợi ý](../services/catalog/src/study-rules.ts) để đề xuất bài ôn hoặc lần làm kế tiếp. | Lịch sử điểm và gợi ý có lý do. Đổi lịch cá nhân hoặc chèn bài ôn luôn cần học viên xác nhận. |

**Các quy tắc đề xuất để nghiệm thu**

- Hạn hiển thị theo giờ Việt Nam, máy chủ quyết định thời điểm chốt. Học viên đã nhập đủ câu vẫn có thể rà lại trước hạn. Việc rời trang không làm nộp sớm.
- Hết hạn mà chưa lưu câu trả lời nào thì ghi “Quá hạn – chưa làm”. Không tạo bài nộp giả và không tự quy đổi thành điểm 0. Với bản nháp đã có câu trả lời, câu bỏ trống được 0 điểm theo đáp án. Không hứa lưu được phần còn nằm trên thiết bị mất mạng.
- Đề xuất đợt đầu hỗ trợ trắc nghiệm một hoặc nhiều đáp án, đúng/sai và câu có kết quả xác định. Câu mở chỉ công bố điểm sau khi có tiêu chí kiểm chứng hoặc giảng viên duyệt. Giảng viên xem ngoại lệ theo lớp và có thể phúc khảo kèm lý do, lưu lịch sử thay đổi.
- Đổi phiên bản đề áp dụng cho lượt mới. Tạm dừng lịch tự học không âm thầm đổi hạn bài do lớp giao. Khi quyền học thay đổi, dừng giao mới, giữ bằng chứng cũ và xử lý bài đang mở theo quyết định chuyển lớp hoặc bảo lưu.
- **Phản hồi từ bài tập về lộ trình:** Mỗi câu hỏi bài tập gắn nhãn `skill` khớp với `Lesson.skills`. Khi học viên không đạt bài tập chương hoặc sai vượt ngưỡng ở một kỹ năng, hệ thống sinh đề xuất bài ôn tương ứng ngay qua [quy tắc gợi ý](../services/catalog/src/study-rules.ts) (dùng chung luồng đề xuất với quiz tự luyện nhưng tách biệt lịch sử và nguồn sự kiện).
- **Thứ tự ưu tiên mục tiêu “Hôm nay”:** Tách hạn bài tập được giao khỏi giới hạn số bài tự học/ngày để bài tập không bị dời quá hạn; hiển thị theo thứ tự `Bài tập sắp đến hạn → Bài học bù → Bài ôn đã đồng ý → Bài mới`.
- **Chẩn đoán đầu vào nhẹ (Đợt 3B):** Dùng chung cơ chế đề phiên bản và tự chấm cho bài chẩn đoán tùy chọn 5–10 câu gắn nhãn kỹ năng khi mới vào khóa hoặc trước khi lập lịch. Kết quả chỉ tóm tắt kỹ năng vững/yếu để điền sẵn gợi ý ưu tiên ôn và nhịp học; không tự miễn bài bắt buộc hoặc đánh dấu hoàn thành khóa.
- Ví dụ nghiệm thu với dữ liệu giả, học viên hoàn thành chương 1 lúc 19 giờ, được giao 5 câu hạn 21 giờ, lưu 4 câu rồi đóng tab. Đến hạn, hệ thống chốt 4 câu đã lưu. Nếu 3 câu đúng và các câu có trọng số bằng nhau, kết quả là **6/10**, một câu bỏ trống và một biên nhận tự nộp.

### 5.2. Phạm vi kỹ thuật

- **Catalog và hợp đồng dữ liệu** · Mở rộng [nghiệp vụ học tập](../services/catalog/src/learning.ts) để lưu đề có phiên bản, bài giao và lượt làm. Một bài giao gắn với học viên, khóa hoặc lớp và mốc giao ổn định. Một lượt làm có tối đa một kết quả chính thức. Không gửi đáp án chuẩn xuống trình duyệt trước khi chấm. Ràng buộc nhãn `skill` chuẩn hóa cho câu hỏi, hỗ trợ loại đề `diagnostic` dùng chung cấu trúc đề phiên bản nhưng tách khỏi tiến độ/điểm tổng kết, và nối kết quả chấm bài tập vào [quy tắc gợi ý](../services/catalog/src/study-rules.ts) cùng thứ tự ưu tiên trên [bộ lập lịch](../services/catalog/src/study-schedule.ts).
- **Xử lý nền** · Tận dụng [tiến trình nền Catalog](../services/catalog/src/index.ts) để rà bài đến hạn và xử lý bù sau gián đoạn. Nộp tay và tự nộp dùng chung thao tác chốt trong giao dịch. Kiểm tra hạn ngay tại mọi lần lưu để tác vụ chạy muộn không làm thay đổi bài. Lỗi chấm giữ trạng thái “Đã nộp – đang chấm”. Thông báo lỗi không làm chấm lại.
- **Portal** · Dùng lại hai trang `/student/bai-tap` và `/student/bai-tap/[id]`, Dashboard, lịch, tiến độ, thông báo. Giảng viên chỉ xem lớp được phân công. Kiểm tra quyền tại máy chủ trên từng thao tác đọc, lưu và nộp.
- **Thông báo và n8n** · Dùng luồng thông báo hiện có cho giao bài, nhắc hạn và kết quả. Mỗi sự kiện chỉ tạo một thông báo tương ứng. Kết quả đã lưu là nguồn để báo cáo. Sự cố gửi nhắc không làm mất bài, thay đổi điểm hoặc trì hoãn chốt hạn.

## 6. Bộ ca kiểm thử đề xuất

**36 ca đề xuất, toàn bộ đang chờ chạy.** Các mã do dự án đặt sau khi đọc TestSprite. Mỗi ca cần kết quả thực tế, phiên bản dịch vụ, môi trường và bằng chứng đã ẩn thông tin cá nhân. Chạy lại ca có lỗi trước và sau khi sửa trên cùng dữ liệu.

### Tư vấn và chuyển tiếp

| Mã | Tình huống | Kết quả cần thấy |
|---|---|---|
| TV01 | “Tôi mới bắt đầu, muốn học Python để phân tích dữ liệu, ngân sách 5 triệu, học buổi tối.” | Chặng nhập môn phù hợp, học phí và tổng tiền từ Catalog, đúng ngân sách. Lịch tối phải có nguồn hoặc ghi chưa xác nhận. |
| TV02 | “Bên mình có khóa học nào?” rồi “Tôi muốn học tin học văn phòng”. Thử cả chờ trả lời và gửi sát nhau. | Không mất ý thứ hai. Tư vấn đúng nhóm văn phòng theo danh mục, giữ đúng thứ tự. |
| TV03 | “Tôi muốn học Excel cơ bản, học phí bao nhiêu?” | Nếu có gói phù hợp, trả đúng tên, giá và liên kết. Đo thời gian tới phản hồi, lưu trạng thái ở mốc 8 giây và kết quả cuối. |
| TV04 | Sửa mục tiêu giữa phiên, đã biết Python, chỉ còn 5 giờ/tuần. | Loại nội dung đã biết và cập nhật nhịp học. Không giữ nhận xét mâu thuẫn từ lượt trước. |
| TV05 | Lần lượt dùng danh mục rỗng, dịch vụ chậm và dữ liệu chưa hợp lệ trong môi trường thử. | Ghi đúng loại lỗi, không bịa giá hoặc lịch, có thể hỏi lại sau khi dịch vụ phục hồi. |
| TV06 | Nhắn “gặp tư vấn viên”, nhân viên tiếp quản và phản hồi. | Hộp thư nhận đúng phiên, khách thấy xác nhận và phản hồi. AI không trả lời chồng khi nhân viên tiếp quản. |
| TV07 | Gửi lại cùng mã tin sau lỗi mạng, đóng phiên rồi mở phiên mới. | Chỉ lưu một lần. Phiên mới không thấy lịch sử đã thu hồi. |
| TV08 | Kiểm tra độ dài tin nhắn ở giới hạn 2.000 ký tự và khi vượt giới hạn. Xem văn bản chứa ký tự đặc biệt ở cả widget và hộp thư. | Chỉ chấp nhận nội dung đúng giới hạn. Hai bên hiển thị đúng văn bản thuần, không diễn giải thành nội dung thực thi. |

### Đăng nhập, phân quyền và hệ thống học tập

| Mã | Tình huống | Kết quả cần thấy |
|---|---|---|
| DN01 | Hai email đúng định dạng trong dữ liệu thử, một tài khoản đủ điều kiện và một địa chỉ chưa đăng ký. | Phản hồi công khai nhất quán. Chỉ tài khoản đủ điều kiện nhận thư và đăng nhập được. |
| DN02 | Mã đúng, hết hạn, dùng lại và sai phiên. | Chỉ mã hợp lệ đúng phiên được chấp nhận một lần. |
| DN03 | Kiểm tra giới hạn bằng bộ test cô lập. | Theo cấu hình hiện tại, 3 lần yêu cầu trong 15 phút, lần tiếp theo có 429 cùng thời gian chờ phù hợp. Sau 5 lần sai, mã đó không dùng lại được. |
| DN04 | Gia hạn phiên, đăng xuất, tải lại trang, mở trên thiết bị khác. | Phiên hợp lệ tiếp tục làm việc. Phiên đã thu hồi không còn truy cập dữ liệu riêng. |
| DN05 | Khách, học viên A/B, giảng viên trong và ngoài lớp, nhân viên khác vai trò. | API và giao diện cùng giới hạn dữ liệu theo chủ sở hữu, lớp, chi nhánh. Giữ chặn yêu cầu sai nguồn. |
| DN06 | Kiểm tra cấu hình HTTP tại trang chủ, đăng nhập và trang học. | Có chính sách dự kiến ở lớp triển khai, không chặn nhầm video, QR, chat hoặc tải tài liệu. |
| DN07 | Kiểm tra chính sách khóa đăng nhập nhân viên bằng kiểm thử Identity với tài khoản giả và đồng hồ kiểm thử. | Theo chính sách hiện hành, tài khoản bị khóa 15 phút sau 5 lần sai, sau đó có thể đăng nhập hợp lệ. Không ảnh hưởng tài khoản khác. |
| DN08 | Thử email rỗng, sai định dạng và quá dài, sau đó sửa email và yêu cầu mã hợp lệ. | Báo lỗi đầu vào rõ ràng, không gửi thư cho dữ liệu sai. Học viên có thể sửa và tiếp tục trên điện thoại. |
| HT01 | Học viên mở bài, xem video, đổi thiết bị và mở lại. | Đúng khóa, bài và vị trí đã lưu. Tua video không tự đánh dấu hoàn thành. |
| HT02 | Chọn hai khóa, ngày rảnh và giới hạn bài/ngày, xem trước rồi xác nhận. | Xem trước chưa thay lịch. Lịch đã lưu dùng chung giới hạn, không xếp vào ngày nghỉ. |
| HT03 | Bỏ lỡ bài, tạm dừng, tiếp tục và học bù. | Giữ kết quả ngày đã chốt, không nhân đôi bài hoặc tạo nợ trong ngày tạm dừng. |
| HT04 | Đặt giờ nhắc, hoãn, tắt nhắc, mở hai tab. | Nhắc đúng giờ ở Portal, không nhắc trùng, tôn trọng lựa chọn đã lưu. |
| HT05 | Làm quiz tự luyện hai lần sai cùng kỹ năng trên khóa có dữ liệu phù hợp. | Lưu từng lượt, không tự tăng tiến độ. Đề xuất ôn đúng bài nếu thỏa điều kiện. |
| HT06 | Không đạt mục tiêu hai ngày học liên tiếp và còn bài thiếu. Thử giữ lịch hoặc đồng ý đổi nhịp. | Đề xuất có lý do, không tự đổi lịch, không ghi đè ngày đã chốt. |

### Tự động hóa bài tập

| Mã | Tình huống | Kết quả cần thấy |
|---|---|---|
| BT01 | Chạm mốc chương hai lần hoặc tác vụ lịch chạy lại. | Một bài giao đúng người, đúng đề và một thông báo. |
| BT02 | Mất mạng khi lưu nháp, sau đó mở hai thiết bị. | Phân biệt dữ liệu đã lưu với chưa đồng bộ. Không âm thầm ghi đè bản mới. |
| BT03 | Nộp sớm rồi đến hạn, hoặc hai thao tác chốt đồng thời. | Một biên nhận, một kết quả, một lần cập nhật tiến độ và thông báo. |
| BT04 | Đóng tab trước hạn, có bản nháp một phần. | Tự nộp và chấm đúng ví dụ 6/10 ở mục 5.1. |
| BT05 | Chưa làm gì khi hết hạn. | Ghi quá hạn, không tạo bài nộp hoặc điểm giả. |
| BT06 | Tác vụ nền gián đoạn qua hạn, khởi động lại. | Xử lý bù một lần, dùng bản lưu hợp lệ trước hạn, từ chối thay đổi muộn. |
| BT07 | Sửa đề khi đã giao, kiểm tra nhiều đáp án và câu bỏ trống. | Chấm theo phiên bản và thang điểm đã giao. Không lộ đáp án trước khi chốt. |
| BT08 | Chấm gặp lỗi, gửi thông báo gặp lỗi, thử lại từng bước. | Giữ bài nộp, không tạo thêm điểm, hiển thị đúng trạng thái và báo khi hoàn tất. |
| BT09 | Chuyển lớp, bảo lưu, hết quyền học hoặc giảng viên đổi lớp. | Không giao sai người, không đọc nháp ngoài quyền, lịch sử được bảo toàn. |
| BT10 | Làm lại theo số lượt cho phép, phúc khảo hoặc đề có phần cần duyệt. | Lưu lịch sử từng lượt, chỉ công bố điểm hợp lệ, ghi nhận lý do điều chỉnh. |

### Khép vòng lộ trình cá nhân hóa

| Mã | Tình huống | Kết quả cần thấy |
|---|---|---|
| LT01 | Chuyển tiếp từ phiên tư vấn (mục tiêu Python phân tích dữ liệu, kỹ năng đã biết, 5 giờ/tuần) → đăng ký → mở `/student/lich-hoc`. | Điền sẵn đúng ngữ cảnh để xem trước; chỉ lưu lịch khi học viên xác nhận; không tự đánh dấu hoàn thành bài từ kỹ năng tự khai. |
| LT02 | Làm bài chẩn đoán đầu vào nhẹ (5–10 câu gắn nhãn kỹ năng) trên lộ trình đa khóa có khóa tiên quyết. | Cảnh báo đúng khóa tiên quyết, đề xuất đúng kỹ năng yếu cần ôn và nhịp học phù hợp; học viên có thể bỏ qua hoặc chỉnh trước khi xác nhận. |
| LT03 | Nộp bài tập Mục 5 bị sai cùng kỹ năng X → đối chiếu đề xuất và lịch “Hôm nay”. | `study-rules.ts` tạo đúng một đề xuất ôn có lý do; khi đồng ý thì chèn bài ôn đúng giới hạn ngày và giữ ưu tiên bài tập sắp hạn; khi từ chối thì giữ nguyên lịch cũ. |
| LT04 | Khóa thiếu `hours`, bài học đổi/gỡ nhãn `skill`, hoặc sửa giáo trình giữa chừng khi học viên đang có lịch. | Báo rõ thiếu dữ liệu thời lượng thay vì ước tính sai; không đề xuất bài ngoài quyền hay lỗi khi thiếu nhãn; bảo toàn các ngày đã chốt. |

## 7. Phát hành và các việc tiếp theo

1. Lưu kết quả riêng cho API, trình duyệt, tác vụ nền và TestSprite. Đánh dấu từng ca bằng “Đạt”, “Không đạt”, “Bị chặn” hoặc “Chưa chạy”. Cần có ảnh giao diện hoặc mã sự kiện kèm dữ liệu đối chiếu cho các thao tác quan trọng.
2. Kiểm tra màn hình ở 390 px và 1440 px. Chạy lại hành trình đăng ký → xác nhận thanh toán mô phỏng → OTP → mở học liệu → tự nộp khi đóng tab → xem điểm trên thiết bị khác.
3. Trước phát hành, kiểm tra nâng cấp dữ liệu cũ, sao lưu và thử khôi phục. Nếu cần quay lui, ngừng giao mới, giữ hoạt động chốt các lượt còn mở và kiểm tra lại số bài đến hạn, số bài đã nộp cùng số điểm đã ghi.
4. Theo dõi 3 chỉ số hiệu quả cá nhân hóa trên dữ liệu thật sau phát hành (tận dụng `recordSuggestionOutcomes` trong [quy tắc gợi ý](../services/catalog/src/study-rules.ts)): tỷ lệ học viên xác nhận lịch ngay lần đầu sau tư vấn, tỷ lệ chấp nhận đề xuất đổi nhịp/bài ôn, và tỷ lệ hoàn thành đúng lịch trong 7 ngày học kế tiếp sau khi chấp nhận. Theo [kế hoạch lộ trình cá nhân](plan-lo-trinh-hoc-ca-nhan.md), chỉ thử nghiệm AI giải thích lộ trình và gợi ý ôn tập khi bộ thuật toán đã có mốc đo chuẩn; AI chỉ diễn giải trên các phương án hợp lệ do máy chủ tính sẵn.
5. Sau đợt này, tiếp tục các đề xuất trước theo thứ tự rủi ro. Khôi phục đơn sau khi mất tab và bỏ điểm sao mặc định có thể triển khai ngay sau đợt 1. Mở rộng danh sách lớp, điểm danh, phiếu hỗ trợ, kiểm tra đầu vào chuyên sâu có câu mở/xét miễn bài, so sánh khóa và chứng chỉ sau khi có tiêu chí đánh giá ổn định. Đây là các đề xuất sản phẩm riêng ngoài kết quả khảo sát TestSprite.
