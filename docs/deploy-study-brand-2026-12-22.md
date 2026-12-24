# Triển khai lộ trình học và logo SpaceX · 22/12/2026

Đã triển khai lên **https://spacex.ap.vn** lúc **22:37:35 giờ Việt Nam**.

## Phạm vi

- Phase 1–2: lưu hoạt động/quiz và tiến độ, lập lịch cá nhân, xem trước, mục tiêu hôm nay, nhắc trong portal, học bù, chốt ngày và biểu đồ.
- Phase 2A–2B, 3–4: lượt quan tâm, yêu thích, phân tích khóa học và dòng tiền, báo cáo tiến độ quản trị, đề xuất lịch học và xác nhận của học viên.
- Logo từ ảnh người dùng cung cấp: thành phần thương hiệu chung, trang công khai, đăng nhập, chat, thanh bên quản trị, portal học viên, thẻ khóa học, favicon và ảnh chia sẻ.

Đã đọc bản ghi cục bộ đúng hai phiên `01a29d20-0ff5-7012-bce9-b08d1184af92` và `01a29d4e-bdd4-7211-9b35-cc8378ca4307`. Công cụ `read_thread` không có trong phiên triển khai; kết quả được đối chiếu với hai biên bản nghiệm thu trong repository.

## Bản phát hành

Mã nguồn được ghép trong thư mục phát hành riêng từ các image đang chạy, để giữ giỏ hàng nhiều khóa, khóa tự học trả phí và giao diện portal đã có trên VPS. Giữ nguyên các thay đổi khác trong working tree.

- Bằng chứng và mã nguồn đóng gói: [.local/releases/study-brand-20261222](../.local/releases/study-brand-20261222/).
- VPS: `/opt/space-agent-hub/releases/study-brand-20261222`.
- Image: `spacex-hub:study-brand-<service>-20261222` cho `catalog`, `enrollment`, `payment`, `reporting`, `gateway`, `identity`, `portal`.
- Đã kiểm tra SHA-256 của từng gói và nhãn payload của image thực chạy. Danh sách nằm trong `SHA256SUMS` và các file `<service>.image-id` trên VPS.
- Cả bảy dịch vụ cập nhật đều `healthy`; **13 container còn lại giữ nguyên ID**.
- Reporting được nối `CATALOG_LEARNING_SECRET` từ cấu hình hiện có. Các biến môi trường còn lại đã đối chiếu với runtime trước triển khai.

Migration Catalog nối thêm `0006_study` và `0007_insights` sau lịch sử production, giữ migration khóa trả phí hiện có. Enrollment thêm `0005_interest`, giữ migration giỏ hàng và nhập dữ liệu. Đã chạy migration Catalog hai lần trên PostgreSQL thử riêng để kiểm tra chạy lặp.

Đã sửa tích hợp báo cáo cho giỏ hàng nhiều khóa: mở từng dòng đăng ký trong `cart_items`, tính tiền theo từng phân bổ và tách phần chuyển dư chưa phân bổ. Ca thử hai dòng với khoản chuyển 1.100 cho kết quả 1.000 phân bổ và 100 chưa phân bổ; tổng đăng ký giữ đúng 45 trong fixture.

## Kiểm chứng

| Kiểm tra | Kết quả |
| --- | --- |
| Build | Contracts, HTTP, Catalog, Enrollment, Payment, Reporting, Gateway, Identity và Portal đạt |
| Kiểm thử | 145 ca đạt: Contracts 9, HTTP 2, Portal 52, Reporting 14, Gateway 2, Catalog 55, Enrollment 3, Payment 5, Identity 3; 13 ca Identity cần cấu hình DB riêng được bỏ qua |
| Dữ liệu mô phỏng qua Gateway → Reporting → SQL | Đúng 1.200 lượt / 800 người / 120 yêu thích / 9%; phễu 500 → 100 → 60 → 45; tiến độ 60% và 84%; kiểm tra cách ly chi nhánh đạt |
| Giao diện cục bộ | Hai báo cáo tại 1440/768/390 px; lọc nguồn/dữ liệu, chọn biểu đồ bằng bàn phím, chi tiết học viên; không tràn ngang hoặc lỗi JavaScript |
| Thao tác cục bộ | Tạm dừng/tiếp tục lịch, xem trước/xác nhận thay đổi; lưu yêu thích; quản trị gửi đề xuất và học viên đồng ý |
| Trang công khai thực tế | 18 ca: sáu trang tại 1440/390/320 px; logo, favicon, ảnh chia sẻ và huy hiệu trên toàn bộ thẻ khóa học đạt |
| Quản trị thực tế | 45 ca trên năm vai trò; logo/favicon và quyền báo cáo: hai cấp giám đốc nhận 200, tuyển sinh/kế toán/giáo viên nhận 403 |
| Portal học viên thực tế | 27 đường dẫn tĩnh, gồm các trang trạng thái; logo/favicon đúng, không tràn ngang hoặc lỗi JavaScript tại 390 px |

Kiểm tra quản trị sử dụng năm phiên kỹ thuật của tài khoản đang hoạt động, thời hạn 10 phút, qua thư viện ký token và kiểm tra phiên của dự án. **Đã xóa đủ cả năm phiên sau kiểm tra**. Lần thử bộ thông tin đăng nhập đã lưu từ trước trả 401; kiểm tra này không xác nhận luồng đăng nhập mật khẩu thông thường.

Kiểm tra giao diện học viên trên website dùng phiên và API mô phỏng trong trình duyệt. Các thao tác lịch, đề xuất và yêu thích được chạy với PostgreSQL và dữ liệu mô phỏng riêng trên máy; không tạo lịch thử hoặc yêu thích thử trong dữ liệu production. Môi trường Docker thử riêng đã được dừng sau nghiệm thu.

## Sao lưu và đối chiếu dữ liệu

Sao lưu trước migration: `/opt/space-agent-hub/backups/pre-study-brand-20261222.rH7lhc`.

Đã kiểm tra đọc được hai bản dump `catalog.dump`, `enrollment.dump` và lưu checksum. Đối chiếu số bản ghi trước/sau:

| Bảng | Trước | Sau |
| --- | ---: | ---: |
| courses | 45 | 45 |
| course_packages | 41 | 41 |
| course_curricula | 34 | 34 |
| course_learning_progress | 6 | 6 |
| enrollments | 14 | 14 |
| self_registrations | 15 | 15 |

Các con số này xác nhận không giảm bản ghi ở các bảng đã đối chiếu; không thay thế phép so sánh toàn bộ nội dung database. Chi tiết: `final-check.json` và `receipt.txt` trong thư mục bằng chứng.

Rollback cấu hình đã chuẩn bị tại `rollback.yml` trong thư mục sao lưu, dùng đúng các image thực chạy trước triển khai. Khi rollback ứng dụng, giữ các bảng/cột bổ sung để bảo toàn dữ liệu phát sinh. Chưa thực hiện rollback hoặc phục hồi database thật trong lần này.

## Giới hạn

- Chưa chạy lại OTP/email, thanh toán thật, toàn bộ WF-12 hoặc diễn tập phục hồi production.
- Giữ giới hạn đồng bộ thu hồi quyền khi học viên ngoại tuyến đã nêu trong biên bản phase 1–2.
- Báo cáo production có thể hiển thị “Chưa đủ dữ liệu” cho lịch mới chưa được học viên lập/chốt; không nạp số liệu mô phỏng vào production.

Ảnh và báo cáo máy đọc: `live-course-analytics.png`, `live-study-progress.png`, `live-student-brand-390.png`, `live-staff-qa.json`, `live-student-brand.json`, `brand-browser-qa.json`, `browser-phase-qa.json`, `browser-suggestion.json`, `cart-fixture2/cart-checks.json`.
