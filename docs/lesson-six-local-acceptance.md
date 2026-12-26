# Biên bản nghiệm thu cục bộ: 6 thành phần bài học

Ngày 26/12/2026, nhánh `lesson-six-integrate-main-20261226`. Mã tính năng cuối tại `88f26c7008b05dfd53210c163b1f609786b239f2`. Đây là kết quả local, không phải phát hành production.

## Phạm vi đã hoàn thành

- Reader Student: văn bản, video theo nguồn hợp lệ, mô phỏng tương tác Python/SQL, câu hỏi riêng từng bài, flashcard và thực hành có hướng dẫn.
- Admin: soạn và xem trước bốn block bổ sung, bản nháp và xuất bản có CAS; phát hành thủ công hoặc theo lớp/đợt đã xác minh; thu hồi riêng, không tự phát hành.
- Quyền học: xác minh phiên, chủ quyền đăng ký và chỗ học COMMITTED, UUID đợt bất biến, đúng course/package/class và cửa sổ release; chuyển lớp/đợt, hết hạn, thu hồi và phiên bản cũ không được tiếp tục đọc/chấm/thực hành.
- Bảo toàn điều hướng, checkout, quiz cấp khóa, video checkpoint, ghi chú và tiến độ đang có. Các câu hỏi mới chấm stateless, không ghi điểm hoặc phát sinh sự kiện tiến độ. Thực hành chỉ có hướng dẫn và bản nháp RAM; không gửi mã người học lên máy chủ, không có runner tùy ý.

## Bằng chứng

| Hạng mục | Kết quả |
|---|---|
| Bản hợp nhất 9c6599a | 560 test PASS, 40 SKIP; Chrome 69/69; HTTP 52/52; build/typecheck/lint 4 workspace PASS |
| Bản cuối 88f26c7 | 600 test PASS, 40 SKIP (Contracts 30, Catalog 220, Class 63, Portal 284, P7 manual 3); build/typecheck/lint PASS, Next 75 trang; 3 cảnh báo biến chưa dùng có sẵn |
| P7 manual | 3/3 nhóm; actual Admin/Student BFF + Catalog HTTP + 12 migration PGlite; Python 6 loại, SQL 5 loại (chưa có video đăng ký) |
| P7 class | 37 HTTP qua Next/Catalog/Class và hai PGlite; hai lớp cùng khóa có phiên bản khác nhau, chuyển lớp chỉ nhận bản mới, hết hạn 403, tạo lại lớp không kế thừa release, tiến độ không bị ghi/xóa; Chrome 390/1440 kiểm selector, hậu quả stale và thu hồi |
| PostgreSQL native Catalog | PG 17.11, pgvector 0.8.7; 12/12 migration, 35/35 constraints; 2 ca race khóa/CAS và thay thế release nguyên tử; Node createLessonEditionsService với 2 pg.Pool 10/10 (manual policy synthetic) |
| PostgreSQL native Class | PG 17.11; 9/9 migration, exact test-class-run-identity.sql đạt; owner/seat HTTP 14/14 nhóm, 42 request, chứng minh UUID bất biến và hold COMMITTED đúng phạm vi |

Các kiểm thử dùng dữ liệu tổng hợp và môi trường cô lập; Identity/Enrollment là fixture đối với HTTP đa dịch vụ. Native Node service đã kiểm khóa/giao dịch manual, native Class kiểm owner/seat thực; không khẳng định HTTP đa dịch vụ với DB production hay giao dịch nguyên tử xuyên cơ sở dữ liệu. Không kiểm tra hiển thị điểm lịch sử thực khi hết hạn; chỉ chứng minh không ghi/xóa tiến độ/sự kiện cũ trong fixture.

## Cấu hình triển khai sau khi được duyệt

- Mặc định toàn bộ cờ lesson đều `false`; các allowlist rỗng. Không dùng secret mẫu hoặc bí mật chung. Portal/Catalog phải đồng nhất các cờ đọc/chấm/cấu hình thực hành và mapping `STUDENT_COURSE_GRANTS`. `LESSON_READ_SECRET` riêng BFF-Catalog; `LESSON_SEAT_SECRET` riêng Catalog-Class; `CLASS_RUN_AUTHORITY_SECRET` riêng Catalog-Class. Mỗi credential cần ít nhất 32 byte, được quản lý phía máy chủ, không xuất ra trình duyệt. Không tái sử dụng các secret hiện hữu.
- `LESSON_ADMIN_ENABLED` và `LESSON_ADMIN_PILOT_COURSES` thống nhất hai service; Catalog chỉ cho phép danh sách manual/class đã được duyệt riêng, và renderer đã kiểm (`LESSON_ADMIN_AVAILABLE_RENDERERS`), practice là có hướng dẫn. `LESSON_ADMIN_CLASS_RELEASE_ENABLED` và `LESSON_ADMIN_CLASS_RELEASE_COURSES` độc lập, subset pilot, không tự động bật. `PORTAL_ORIGIN` phải đúng origin HTTPS, `CATALOG_URL`, `CLASS_URL`, `ENROLLMENT_URL` là endpoint nội bộ đã xác minh.
- Trước production: staging trên bản chính xác với quyền người dùng hợp lệ, DB migration/backup/rollback, kiểm tra cấu hình, phê duyệt nội dung và chính sách pilot, kiểm thử luồng Identity/Enrollment/đọc media thật. Không bật toàn bộ chỉ vì unit test đạt.
- Video SQL gốc 39 giây đã render và kiểm tra local; bài legacy `DEMO-SQL/select` không có video, Admin không cho override text/video của legacy. Cần địa chỉ HTTPS thực tế được duyệt và cập nhật nguồn legacy/fingerprint đúng quy trình; không dùng URL giả hoặc ID giả. File gốc chờ duyệt tại `D:/Imanu/Study/SpaceX-Lesson6-P7-SQL-Video-20261226/SQL-select-vi.mp4` (SHA256 278EED8B1CDFA49B4808ECC9BBD57C2C5A93ABA922037BA315CD927F1A68DB70).
- Trình chạy Python/SQL tự do vẫn NO-GO: SQLite WASM pin hiện tại không xuất hard-heap-limit API, Monty không giới hạn toàn bộ memory của worker, chưa xác minh separate credentialless origin và thiết bị thật. Giữ manual practice; cần bảo đảm cách ly và hard resource cap mới bật thực thi.

Tất cả thử nghiệm đã chạy local, giữ nguyên VPS và GitHub. Các thư mục receipt riêng tại `D:/Imanu/Study/SpaceX-Lesson6-P7-Acceptance-20261226`, `SpaceX-Lesson6-P7-Native-20261226`, `SpaceX-Lesson6-P7-Native-Node-20261226` và `SpaceX-Lesson6-P7-Class-Native-20261226`. Nội dung mẫu chưa phát hành thật.
