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

## Bổ sung 26/12/2026, sau biên bản 07:32

Phần này cập nhật các giới hạn về video SQL và thực hành có hướng dẫn trong biên bản trước, chỉ áp dụng cho nhánh local.

- Video SQL: video hướng dẫn tiếng Việt 39 giây, 491.910 byte, SHA256 278EED8B1CDFA49B4808ECC9BBD57C2C5A93ABA922037BA315CD927F1A68DB70. Tệp thử nghiệm local không đưa vào thư mục public/, chưa lưu trên máy chủ production. Sau khi duyệt nội dung và vận hành, Portal và Catalog phải cùng bật LESSON_SQL_VIDEO_ENABLED; Portal chỉ đọc tệp gốc bất biến từ thư mục ngoài public/ do LESSON_SQL_VIDEO_DIRECTORY chỉ định. Khi bật, dấu vân tay nguồn legacy thay đổi, cần duyệt lại bản phát hành. Player SQL không tạo mediaId giả, không ghi checkpoint. Mỗi GET/HEAD xác minh lại tài khoản, quyền học, lựa chọn, phiên bản bài và thời hạn, kiểm tra SHA trước trả byte; binding ký HMAC không thay thế quyền học. Route Next chạy động theo cấu hình runtime, ngay cả khi build với cờ OFF.
- Bộ kiểm tra thực hành theo mẫu: tính tổng/trung bình của 1–20 số nguyên và lọc/sắp xếp ba dòng SQL giả lập; không phải trình thông dịch Python/SQL, không chạy mã tùy ý, không chấm điểm, ghi tiến độ, gửi dữ liệu qua mạng hay lưu bộ nhớ trình duyệt. Cần bật LESSON_PRACTICE_CHECKER_ENABLED trên cả Portal và Catalog, cấp đúng pin bất biến gồm tài khoản, bài, bản phát hành, phiên bản, lựa chọn, khối, fingerprint và template ở Catalog (LESSON_PRACTICE_CHECKER_PINS rỗng mặc định). Hướng dẫn thủ công vẫn giữ nguyên. Khi hết hạn, ẩn tab hoặc sai phạm vi/pin, bộ kiểm tra và kết quả bị ẩn.
- Runner tổng quát vẫn chưa đạt điều kiện cách ly và giới hạn tài nguyên. Trước khi đưa lên VPS cần duyệt nội dung, quyền người dùng thật, cấu hình cờ, tệp bất biến và xác minh origin HTTPS thực tế qua proxy. Không dùng dữ liệu học viên thật trong các ca nghiệm thu này.

Kết quả kiểm thử local: Contracts 31 PASS, Catalog 223 PASS và 40 SKIP theo điều kiện, Portal 340 PASS, typecheck/lint/build đạt, Next 76/76 trang (route SQL chạy động), ba cảnh báo biến chưa dùng có sẵn. Class 63 test đạt ở phiên trước và mã Class không thay đổi. Bộ kiểm tra thực hành độc lập 32/32, UI React thật trên Chrome 13/13; video helper 24/24, 4/4 nhóm P7 thực tế dùng Catalog/Portal handler với 12 migration PGlite, Chrome phát và tua video gốc qua tài nguyên có kiểm quyền. Kiểm thử Next thật với localhost 3/3 và sau sửa lỗi chuẩn hóa hostname 127.0.0.1 3/3 (cookie, BFF, Catalog, video native, quyền). HEAD có thể không trả Content-Length do Next transport nhưng không có body và không trả độ dài sai. Các phép thử video sử dụng trang probe HTML riêng, không phải toàn bộ trang Student, Identity/Enrollment là fixture. Không cộng dồn các số ca trùng phạm vi.

Bản cuối sau góp ý Anti: build ID 4wVmeKFbalxjqoxpMqsnM, nghiệm thu Next thật tại 127.0.0.1 đạt 3/3 nhóm, 7,28 giây, log SHA256 B06BC9720915CE12B477436D8DE7C8A9BE44333C0EA62C8AAF4F3DF6648E7D00. Hai lần khởi động OFF/ON riêng; cookie fixture hợp lệ, BFF và Catalog xác minh chủ quyền, GET nguyên bản, range 206, HEAD, range lỗi 416 sau xác thực, Chrome phát và tua tới giây 30, thu hồi trả 409 không lộ metadata. Đã dừng các process kiểm thử riêng.
