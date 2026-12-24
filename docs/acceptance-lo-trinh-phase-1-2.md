# Nghiệm thu cục bộ lộ trình tự học · Giai đoạn 1 và 2

Ngày 22/12/2026. Phạm vi theo [kế hoạch lộ trình cá nhân](plan-lo-trinh-hoc-ca-nhan.md). Dừng sau giai đoạn 2. Chưa phát hành hay thay đổi dữ liệu trên VPS.

## Cách dùng

- Vào **Học viên → Lịch học → Lập lịch tự học**. Chọn khóa hoặc kỹ năng, chỉnh thứ tự, ngày rảnh, hạn và giới hạn chung. Xem trước 7 ngày rồi xác nhận. Có thể bỏ qua, đổi lịch hoặc tạm dừng. Lịch lớp và tệp ICS của lớp giữ nguyên.
- Vào **Tổng quan** hoặc mở bài để xem mục tiêu hôm nay. Lịch đã xác nhận chỉ đổi khối lượng từ ngày tiếp theo. Có thể tắt nhắc hoặc đổi giờ trong **Cài đặt**. Lời nhắc chỉ xuất hiện trong cổng học viên.
- Vào **Tiến độ học tập** để lọc theo khóa và 7/30 ngày, chọn ngày trên biểu đồ hoặc bảng, xem bài học trước, bài còn thiếu và bài bù. Thanh tiến độ một khóa mở bài chưa xong đầu tiên. Các khóa chỉ lưu trên thiết bị vẫn dùng được trong phần tự học cũ.

## Kết quả chạy

| Kiểm tra | Kết quả |
| --- | --- |
| Build contracts, Catalog và kiểm tra kiểu Portal | Đạt |
| Vitest Catalog với PostgreSQL 17 riêng | 44/44, gồm 10 ca mới về lịch và dữ liệu học |
| Vitest Portal | 42/42, gồm kiểm tra tài khoản, quyền học và nguồn yêu cầu |
| Vitest contracts | 9/9 |
| Migration từ dữ liệu cũ | Giữ tiến độ phiên bản 3, ghi đúng một mốc, không tạo ngày giả, bản lưu giáo trình không chứa nội dung bài và URL |
| An, Bình, Chi | 5 × 4, 2 × 6 và 6 buổi 3 bài cộng buổi cuối 2 bài. Hai khóa dùng chung giới hạn |
| Ghi lặp, xung đột, phiên học và quiz | Hai tab trùng 20 giây chỉ cộng 20 giây. Tua video đến 8.000 giây không đánh dấu xong. Gửi lại mã nộp cũ trả điểm cũ. Lượt mới có mã mới |
| Chốt ngày theo giờ Việt Nam | 4/5 sang 5/5 bỏ bài bù. Nếu còn thiếu, buổi sau có 1 bài bù và 4 bài mới. Chạy lại tác vụ không nhân đôi. Bỏ dấu sau chốt giữ nguyên kết quả cũ |
| Thay đổi quyền và lịch | Đã thử ngày nghỉ, ngày không đăng nhập, học trước, tạm dừng, hết quyền, gỡ bài, ẩn nhắc ở thiết bị khác, chỉnh lịch và từ chối bản xem trước đã cũ |
| Edge với Next.js và Catalog kết nối PostgreSQL | Lập lịch, tạm dừng, tiếp tục, mở đúng bài thứ năm, hoàn tất 5/5, làm quiz 3/3 rồi 0/3, tắt nhắc và tải lại, chỉnh giới hạn 5 xuống 3. Hôm nay vẫn 5 bài |
| Biểu đồ | Dữ liệu mô phỏng 7 ngày, dùng Enter chọn ngày 0/3 thấy 2 bài bù và 1 bài mới. Thử bộ lọc 30 ngày, theo khóa, nhấn thanh tiến độ mở đúng bài. Chiều rộng trang khớp khung 390, 768 và 1440 px |

## Giới hạn và vận hành

- Dùng tài khoản, đăng ký, danh mục và thời gian mô phỏng. API Portal, chấm quiz, xử lý lịch và ghi PostgreSQL chạy mã dự án. Không dùng AI, không gửi email và không chạy kiểm thử đăng nhập OTP thật. Có hai phản hồi 503 trong lúc khởi động lại máy chủ thử nghiệm, các yêu cầu sau đó thành công.
- Cần build contracts trước Catalog và Portal. Catalog dùng migration `0006_study.sql` sau `0005_learning_advisor.sql` có sẵn trong workspace. Portal và Catalog phải có cùng `CATALOG_LEARNING_SECRET`. Khi Catalog chạy, tác vụ kiểm tra ngày đến hạn mỗi phút. Các thay đổi tiến độ cũng chốt ngày trễ trước khi ghi.
- Lịch nền dùng quyền đã đồng bộ gần nhất và hạn ghi nhận. Portal kiểm tra lại quyền đang có trước khi hiển thị hoặc thay đổi lịch. Khi thu hồi quyền sớm ngoài Portal mà học viên đang ngoại tuyến, thời điểm thu hồi có thể chưa phản ánh trong ngày đã chốt. Chưa kiểm chứng thu hồi trực tiếp trên môi trường thật.
- Giới hạn lưu mặc định cho bản thử nghiệm là 90 ngày đối với sự kiện hoạt động và vị trí video, 365 ngày cho sự kiện khác và ngày đã chốt. Giữ trạng thái tiến độ mới nhất, lịch hiện tại và phiên bản giáo trình riêng. Chưa bật quy trình xóa liên dịch vụ của giai đoạn 3.
- ESLint không có lỗi. Còn cảnh báo biến `loginPath` chưa dùng trong `StudentShell.tsx` từ trước. Next.js dev báo chưa xác minh được điều hướng tức thì ở các trang đợi phiên học viên. Trình kiểm tra ảnh HTML tĩnh cảnh báo cỡ tiêu đề và phông chữ. Giữ cỡ tiêu đề chung của Portal và đã xác nhận Inter được tải trong Edge.
- Chưa thực hiện báo cáo quản trị, đề xuất điều chỉnh theo tuần hoặc ôn tập kỹ năng.
