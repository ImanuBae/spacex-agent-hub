# Lộ trình cá nhân · Các phần còn lại

Ngày 22/12/2026. Triển khai cục bộ theo [kế hoạch](plan-lo-trinh-hoc-ca-nhan.md), tiếp nối [giai đoạn 1 và học hằng ngày](acceptance-lo-trinh-phase-1-2.md). Chưa phát hành lên VPS.

## Phần đã triển khai

| Phần | Kết quả trong mã |
| --- | --- |
| 2A · Quan tâm | Ghi lượt xem khi trang chi tiết hiển thị; giữ mã khi tải lại, tạo mã mới khi quay lại. Không ghi từ tải trước. Mã trình duyệt chỉ tạo khi người xem cho phép; không dùng IP, OTP hay phiên đăng nhập làm mã phân tích. Loại lượt xem của nhân viên và bot được nhận diện. Chống gửi trùng và giới hạn tần suất. |
| 2A · Yêu thích | Nút trên thẻ danh mục, chi tiết gói và bản xem nhanh trang chủ. Trạng thái theo tài khoản–khóa; dùng chung giữa các gói và thiết bị. Khách đăng nhập qua OTP rồi quay lại khóa để tự xác nhận. Ghi lịch sử chỉ khi trạng thái đổi. |
| 2B · Kinh doanh | `/dashboard/course-analytics`: lọc ngày, khóa, gói, nguồn, chi nhánh và dữ liệu thật/mô phỏng. Có mức quan tâm, xếp hạng, tần suất, yêu thích, phễu, nhu cầu còn/hết chỗ, nguồn, tiền nhận/hoàn và mức bắt đầu học. Có dữ liệu bảng tương đương biểu đồ. |
| 3 · Tiến độ | `/dashboard/study-progress`: lọc ngày, khóa, lớp và chi nhánh; tách số người đạt đủ khỏi tỷ lệ lượt bài đúng lịch; chọn ngày/nhóm/học viên để xem phần còn thiếu và danh sách cần hỗ trợ. Không gán quyền cấp trực tiếp vào lớp. |
| 4 · Đề xuất | Ưu tiên hỗ trợ sau hai buổi chưa đạt, sau đó ôn kỹ năng sai ở hai lần quiz gần nhất, rồi quy tắc nhịp tuần. Ngưỡng dùng tỷ lệ chưa làm tròn, tối thiểu năm ngày hợp lệ cho đánh giá tuần. Một đề xuất mỗi kỳ; giữ lịch khi từ chối; xác nhận chỉ sửa tương lai. |
| 4 · Ôn tập và theo dõi | Chỉ gợi ý bài đã học còn quyền và có nhãn kỹ năng phù hợp. Lượt ôn nằm trong giới hạn ngày và cần xác nhận riêng, không tự cộng thêm bài hoàn thành toàn khóa. Lưu mã hai lần quiz, số liệu, quyết định, phiên bản áp dụng và kết quả sau bảy ngày học đã chốt. Tác vụ nền cũng ghi kết quả khi học viên không đăng nhập. |
| Xóa dữ liệu | Reporting nối tác vụ xóa đã xác minh của dự án tới Catalog. Xóa lịch, sự kiện, tiến độ, đề xuất, yêu thích và lượt xem gắn tài khoản; lưu dấu chặn ghi lại. Chặn xóa tài khoản chung nhiều chi nhánh. Không tái tạo chi tiết từ danh sách đăng ký sau khi tài khoản bị xóa. |

Menu của hai cấp giám đốc và trang Tổng quan có liên kết tới hai báo cáo mới. Các vai trò khác bị chặn ở API. Học viên chỉ quyết định đề xuất của mình thông qua phiên đã xác thực tại Portal.

## Cách tính đáng chú ý

- Phễu dùng lần xem đủ điều kiện đầu tiên của người xem/gói trong kỳ. Các bước phải cùng gói, đúng thứ tự, trong bảy ngày. Tổng theo khóa khử trùng người–khóa. Hành trình chưa đủ thời gian, lượt không có mã, học liệu mở và đăng ký không ghép được nguồn được tách riêng.
- Số đăng ký trên thẻ đếm theo ngày xác nhận, khác với nhóm bắt đầu hành trình của phễu. Thời điểm xác nhận được giữ tại Enrollment; không phụ thuộc việc còn lưu outbox hay không. Bản xem trước cũ chưa có mốc thời gian được giữ trống.
- Tiền lấy từ sổ Payment và phân bổ thực tế; giữ phép tính số nguyên cho tiền. Khoản hoàn thuộc kỳ phát sinh hoàn. Khoản nhận chưa phân bổ chỉ đối chiếu tại cấp trung tâm. Không nhân giá niêm yết với số đơn.
- Tỷ lệ bắt đầu học gồm cả người chưa có tài khoản xác minh trong mẫu số đăng ký đủ điều kiện. Hoạt động hợp lệ trong bảy ngày đầu mới vào tử số. Gộp hoạt động nhiều bài cùng khóa thành một phiên khi khoảng cách không quá 30 phút; API chỉ trả phân bố tổng hợp.
- Lượt xem/yêu thích chưa có căn cứ chi nhánh được ẩn khi lọc chi nhánh. Không hiển thị các số 0 thay cho dữ liệu ngoài phạm vi. Yêu thích vẫn theo toàn khóa khi lọc gói hoặc nguồn và có nhãn phạm vi riêng.
- Ngày đang mở là tạm tính và không vào tỷ lệ ngày đã chốt. Người đăng ký chưa có tài khoản đo được được tính vào nhóm chưa lập lịch, không tạo hồ sơ tiến độ giả.

## Kiểm chứng đã chạy

| Kiểm tra | Kết quả đã quan sát |
| --- | --- |
| Catalog | 63/63 test đạt trên PostgreSQL riêng, gồm lịch cũ, xóa dữ liệu, tách tập dữ liệu, quyền, quy tắc và ôn tập |
| Portal | 52/52 test đạt, gồm render biểu đồ: bảng tương đương, khoảng trống dữ liệu, số 0 và đích bàn phím |
| Reporting | 14 test đạt: mẫu 1.200/800/120/9%, thời gian bảy ngày, nguồn đầu, tiền nguyên lớn, hoàn khác kỳ, dữ liệu thiếu và phân quyền HTTP |
| Contracts / HTTP / Gateway | 9 / 2 / 2 test đạt. Giữ giới hạn body mặc định, cho phép tối đa 2 MB ở hai endpoint roster nội bộ đã chọn |
| Migration Enrollment và nguồn báo cáo trên PostgreSQL riêng | 2 test đạt: thời gian xem trước cũ để trống, mốc mới được ghi, xác nhận còn nguyên sau khi xóa outbox |
| Luồng Gateway → Reporting → các nguồn SQL | Mẫu cục bộ trả đúng 1.200 lượt, 800 người, 120 yêu thích, phễu 500 → 100 → 60 → 45, tỷ lệ 9%; tiến độ lớp 60% và 84%; yêu cầu chéo chi nhánh bị 403 |
| Build và lint | Contracts, HTTP, Catalog, Reporting và Portal đã build; kiểm tra kiểu các service bị ảnh hưởng đã chạy. Portal còn cảnh báo `loginPath` chưa dùng từ trước trong `StudentShell.tsx` |
| Kiểm tra trực quan và thao tác Portal | **CHƯA CHẠY**. Cơ chế phê duyệt tự động từ chối khởi động Portal, cả khi bind `127.0.0.1`, với lý do `blocked by policy` |

Kết quả máy đọc được nằm trong `catalog-tests.json` và `portal-tests.json`. Không đánh dấu nghiệm thu giao diện hoặc phát hành đầy đủ chỉ từ test API/build.

Bằng chứng cuối được lưu riêng tại `D:\Imanu\Study\acceptance\study-rest-20261222-final2`: `measurements.json`, `server.log`, các báo cáo test JSON và `portal-build.log`. API cũng trả đúng 4.500.000 VND thu ròng và 35 người đăng ký chưa có tài khoản/lịch trong fixture. Môi trường dùng PostgreSQL tách riêng, dữ liệu mô phỏng và bộ xác thực/metadata lớp giả trong harness; thuật toán, API báo cáo, truy vấn Catalog/Enrollment/Payment và Gateway chạy mã dự án. Không gửi email, không gọi AI, không chuyển tiền và không thử OTP thật.

Giao diện giữ shell, Inter và màu dự án. Direction đối chiếu là `True-black flat`, seed `1781173116`; đổi từ direction sáng ban đầu vì Dashboard hiện có dùng nền tối. Phễu đăng ký và hai tỷ lệ 60%/84% là nội dung chính. Chưa có ảnh chụp hoặc điểm đánh giá viewport để kết luận đạt nghiệm thu trực quan.

## Migration và cấu hình

1. Build `@spacex/contracts` và `@spacex/http` trước các service.
2. Catalog cần migration `0007_insights.sql` sau `0006_study.sql`; chạy quy trình Drizzle hiện có. Enrollment cần `0005_interest.sql` qua script migrate của service. Áp dụng migration trước khi chạy mã mới.
3. Reporting cần `CATALOG_URL` và cùng `CATALOG_LEARNING_SECRET` với Catalog/Portal. Compose triển khai đã được nối biến này, chưa chạy deploy. Giữ principal nguồn Reporting có quyền `reporting:source` cho Enrollment/Payment và workflow `WF-11` như hiện tại.
4. Mặc định ghi dữ liệu `live`. Đặt `INSIGHTS_DATASET=synthetic` cho cả Portal và Catalog thử riêng; có thể đặt `INSIGHTS_EXCLUDE=true` để ngừng ghi lượt xem của Portal đó. Báo cáo có bộ lọc tập dữ liệu riêng. Migration mặc định lịch cũ là `live`; dữ liệu nghiệm thu cũ phải được xác định và gắn nhãn trong database thử, không nhập vào database thật.
5. Giữ tác vụ nền Catalog để chốt ngày, ghi kết quả đề xuất và dọn lịch sử. Lượt xem: 90 ngày. Sự kiện hoạt động/video: 90 ngày. Các sự kiện học khác, ngày đã chốt và đề xuất đã quyết định: 365 ngày. Giữ trạng thái yêu thích hiện tại cùng số dư mốc cần đối chiếu; giữ dấu xóa để chặn ghi trở lại.

Harness lặp lại: chuẩn bị **database PostgreSQL local mới, rỗng, tên kết thúc bằng `_test`**, đặt `STUDY_ACCEPTANCE_DATABASE_URL`, rồi chạy `node --import tsx scripts/accept-study-insights.mjs <thư-mục-bằng-chứng-mới-trên-D:>`. Thêm `--serve` chỉ khi cần giữ API mô phỏng. Harness từ chối database đã có Catalog và không ghi đè hai tệp kết quả. `runtime.json` chứa thông tin đăng nhập mô phỏng tạm thời của riêng harness.

## Cổng nghiệm thu còn mở

- Chưa hoàn tất cổng nghiệm thu Phase 2 ngay trong Admin Portal: còn thao tác bộ lọc và yêu thích thực tế, desktop/tablet/điện thoại, bàn phím, thông báo lỗi và xác nhận đề xuất qua màn hình. Build, test API và render tĩnh không thay thế cổng này.
- Luồng xóa liên dịch vụ hiện theo điều kiện môi trường thử `WF12_ERASURE_TEST` có sẵn của dự án. Đã kiểm tra xóa tại nguồn và chống xuất hiện lại; chưa chạy toàn bộ WF-12 hay diễn tập phục hồi production trong phiên này.
- Giữ giới hạn đồng bộ quyền khi học viên ngoại tuyến đã ghi ở biên bản giai đoạn 1–2. Chưa kiểm chứng thu hồi quyền thật trên VPS trước khi tác vụ nền chốt ngày.
- Chưa deploy, chưa chạy với lưu lượng thật, chưa tích hợp AI. Mốc phát hành đầy đủ của kế hoạch vẫn cần nghiệm thu Portal và các cổng vận hành trên.
