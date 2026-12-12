# Nghiệm thu demo Python cơ bản

[Runbook dựng lại và trình diễn](runbook-demo-python.md) · [Kiến trúc Student Portal](student-portal.md)

## Chốt luồng đăng ký ngày 13/12/2026

`SELF-REGISTRATION` đạt `ACCEPT_LOCAL` trên Edge tại commit `3648098`. Từ `/student/register`, học viên chọn lớp còn chỗ của gói `DEMO-PYTHON-8`. Sau khi callback thanh toán chốt chỗ và học viên xác minh email bằng OTP, Portal mở đúng học liệu Python. Gửi lại cùng callback giữ một giao dịch và một ghế đã chốt. Ca này cũng kiểm tài khoản cũ trên mobile, OTP sai, lớp đầy, giữ chỗ hết hạn và khoản đến muộn cần đối soát. Thanh toán và hộp thư OTP dùng dữ liệu tổng hợp. [Biên bản đăng ký](../.local/automation/space-agent-n8n06-acceptance-6f1a5738b7d9/acceptance-cases.json)

Lượt `PYTHON-LMS` đầu cùng commit dừng sau 30 giây khi Edge chờ ô email của tài khoản thứ hai. Mở lại bản Portal của lượt đó trong bốn phiên Edge mới đều nhập được email. Chưa xác định được nguyên nhân timeout. [Biên bản lượt dừng](../.local/automation/space-agent-n8n06-acceptance-0a0785363e33/evidence.json)

Lượt `PYTHON-LMS` kế tiếp đã xác minh OTP đưa học viên về đúng khóa và đúng bài, thanh toán lặp giữ một ghế, lớp đầy bị chặn và tài khoản thứ hai bị từ chối học liệu. Khi đến bước soạn giáo trình, IAM trả HTTP 200 cho đăng nhập nhân viên nhưng Edge hết thời gian chờ chuyển vào Dashboard. Ca LMS mở rộng giữ `FAIL` trên commit này, gồm các bước xuất bản và học tiếp trên trình duyệt khác chưa được xác minh lại. Cả ba lượt đều dừng xong project Docker, có 0 yêu cầu đến nhà cung cấp và có hai tệp kết quả cuối trùng SHA‑256 trong từng lượt. [Biên bản chạy lại LMS](../.local/automation/space-agent-n8n06-acceptance-0a1685e03910/evidence.json)

## Tuyển sinh ngày 28/11/2026

**SELF-REGISTRATION đạt local** trong project Docker cô lập `space-agent-n8n06-acceptance-9e5ea4235770`. Windows, Node 24.2.0, Docker Engine 29.1.3, Compose 2.40.3, PostgreSQL 17.7, RabbitMQ 4.3.6, n8n 2.46.4, Edge và Portal production trên localhost. Ba image Docker lấy từ digest trong Compose. Catalog, Class, Enrollment, Payment, IAM, Notification, RabbitMQ và n8n chạy thật. Dữ liệu học viên, mã OTP trong mailbox, QR và giao dịch SePay dùng fixture.

Dưới đây là ảnh đã che mã chuyển khoản, QR và các mã đăng ký hiển thị. Số liệu ở cột backend lấy từ truy vấn DB và API của cùng lượt. [Receipt ca](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/acceptance-cases.json) · [Receipt runtime](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/evidence.json)

| Mã kiểm tra trong SELF-REGISTRATION | UI | Backend |
| --- | --- | --- |
| Chọn lớp và giữ chỗ | [Chọn giữa hai lớp Python](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-python-class-selected.png) · [Chờ thanh toán](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-desktop-payment.png) | WF‑05 tạo một hold `HELD` đúng lớp, một yêu cầu Payment và cùng QR sau reload. |
| Webhook lặp | [Đăng ký thành công](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-desktop-success.png) | Hai lần HTTP 200, một dòng ledger, một đăng ký `CONFIRMED`, một hold `COMMITTED` và một giao dịch trong đơn `SETTLED`. |
| OTP, lịch và học liệu | [Portal](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-desktop-student.png) · [Lịch](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-python-schedule.png) · [Học liệu](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-python-library.png) | Một tài khoản Identity, lịch trả đúng class ID và 8 buổi, học liệu `DEMO-PYTHON` trả HTTP 200, thông báo WF‑10 đến sau xác minh. |
| Giữ chỗ hết hạn | [Hết hạn, bỏ QR](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-desktop-expired.png) · [Chuyển đến muộn vào đối soát](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-desktop-review.png) | Sau khi đưa deadline fixture về quá khứ, WF‑07 đưa hold và Enrollment sang `EXPIRED` và trả đủ 3 chỗ. Giao dịch đến muộn thiếu tiền vào `REVIEW`. |
| Tài khoản khác | [UI từ chối học liệu](../.local/automation/space-agent-n8n06-acceptance-9e5ea4235770/checkout-python-library-denied.png) | API đơn hàng và thư viện Python cùng trả HTTP 403 cho phiên OTP của tài khoản thứ hai. |

**N8N06-BROWSER đạt local** trên stack Docker riêng cùng cấu hình nền tảng và Portal production. Case dùng adapter thanh toán/hoàn tiền synthetic. Đã kiểm đăng nhập OTP, reload, đọc giao dịch và hóa đơn, giới hạn lịch lớp theo tài khoản (403), hóa đơn ngoài quyền (404), quy trình điều chỉnh và xác nhận hoàn mô phỏng. Có 15 ảnh browser ở 390, 768 và 1440 px trong receipt riêng. [Kết quả đã lược danh tính, mã đơn, mã hóa đơn](../.local/automation/space-agent-n8n06-acceptance-1fd286e1a961/browser-ownership-redacted.json)

Các lần chạy trước được giữ riêng. Một lần dừng ở lúc mở hộp tư vấn trên mobile. Hai lần tiếp theo bắt sai tên lớp hoặc tìm thông báo từ chối bằng text tuyệt đối trong một alert có nút Thử lại. Một lần chạy `N8N06-BROWSER` đạt toàn bộ assertions, nhưng receipt phát hiện source test thay đổi khi job chạy. Lần build cô lập kế tiếp gặp lỗi kéo Inter từ Google Fonts. Font Inter 4.1 và giấy phép OFL được thêm vào Portal để build dùng tệp trong repo. [Inter](https://rsms.me/inter/)

Một lần dùng lệnh build qua npm, PowerShell chuyển sai đối số lọc đến Turbo. Build đó chạy cả Portal trong checkout chính và Next báo nạp `.env.local`. Log không hiện giá trị cấu hình. Lệnh chuẩn trong runbook gọi trực tiếp CLI Turbo với bộ lọc package. Các receipt nghiệm thu browser dùng bản sao source và preload chặn env cá nhân.

## Bàn giao và môi trường

- `npm ci --no-audit --no-fund` trên thư mục mới chứa package manifests và lockfile đã cài 743 package. Build sáu package dùng chung đạt với `node node_modules/turbo/bin/turbo run build '--filter=./packages/*'`.
- `node scripts/build-registration-workflows.mjs --check`, `node scripts/build-adjustment-workflows.mjs --check` và ca kiểm preload `node --require ./scripts/no-personal-env.cjs --test scripts/no-personal-env.test.cjs` đạt. Runbook ghi trình tự migrate/seed, remap URL workflow, n8n credential, import inactive và cách đọc receipt.
- Không có URL staging được cấp quyền, tài khoản/mailbox thử và cấu hình callback HTTPS của SePay trong lượt này. [Đầu vào cụ thể](runbook-demo-python.md#staging-facebook-và-zalo)
- Facebook và Zalo đã đối chiếu nhãn CRM và đường tích hợp hiện có. `LeadSource.safeParse` nhận cả hai nhãn. Web chat chạy trong ca browser. Cả hai kênh cần cấu hình ứng dụng được cấp quyền và triển khai adapter/webhook trước khi chạy thử với nhà cung cấp. [Facebook và Zalo](runbook-demo-python.md#staging-facebook-và-zalo)

## LMS Python

**PYTHON-LMS đạt local** với `node scripts/test-n8n06.mjs --case=PYTHON-LMS` trên project Docker cô lập `space-agent-n8n06-acceptance-727046aa9389`. Runner đăng ký học viên bằng luồng thật trong test, tạo phiên Edge thứ hai với hồ sơ sạch, dùng WebM tổng hợp có byte-range và đối chiếu trực tiếp PostgreSQL. [Receipt ca](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/acceptance-cases.json) · [Receipt runtime](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/evidence.json)

| Kiểm tra | Kết quả |
| --- | --- |
| Quản trị | Giám đốc trung tâm tạo, sắp thứ tự và lưu module, bài và học liệu, rồi xuất bản từ giao diện. API quản trị trả 403 cho học viên. [1440 px](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/checkout-lms-admin-published.png) · [768 px](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/checkout-lms-admin-768.png) · [390 px](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/checkout-lms-admin-390.png) |
| Quyền nội dung | Bài trước khi xuất bản và bài giữ nháp trả 404 khi đọc. Ghi tiến độ vào bài nháp trả 404. Đọc/ghi ngoài quyền, truy cập Catalog nội bộ thiếu credential và ghi từ origin khác trả 403. Tài khoản thử không có đơn vẫn mở được bài khi có `STUDENT_COURSE_GRANTS`. [Bài nháp bị chặn](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/checkout-lms-draft-denied.png) |
| Dữ liệu cũ và đồng bộ | Giữ bài đang học, bài đã hoàn thành và timestamp từ localStorage cũ. Trạng thái học xong giữ qua reload. Edge thứ hai đăng nhập lại bằng OTP, mở đúng bài hiện tại và tua đến 12/24 giây từ dữ liệu máy chủ. [Tiến độ](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/checkout-lms-progress.png) · [Tiếp tục trên Edge thứ hai](../.local/automation/space-agent-n8n06-acceptance-727046aa9389/checkout-lms-resume-browser-2.png) |
| Gửi lại và hai phiên | Hai cập nhật khác nhau cùng version nhận 200 và 409. Gửi lại cập nhật thắng trả 200, chỉ một lần tăng version. DB giữ bài hiện tại, trạng thái học xong và vị trí của lần ghi thắng. |
| Nâng cấp DB | Một PostgreSQL riêng chạy migration 0000–0002, seed Catalog rồi áp dụng 0003 hai lần. ID khóa Python cũ được giữ và hai bảng mới có mặt. [Bằng chứng nâng cấp](../.local/space-agent-python-catalog-upgrade-5520a247/upgrade-redacted.json) |

- `npm run lint --workspace=@spacex/admin-portal` và `npm run test --workspace=@spacex/admin-portal` đạt, 25 bài test. Next production build và TypeScript đạt trong các ca browser cô lập.
- `npm run typecheck --workspace=@spacex/catalog` và `npm run lint --workspace=@spacex/catalog --workspace=@spacex/contracts` đạt. `npm run test --workspace=@spacex/catalog` đạt 26/26 với PostgreSQL cô lập đã nâng cấp. `npm run test --workspace=@spacex/contracts` đạt 9/9.
- Ca LMS đầu tiên đã xuất bản và kiểm quyền, rồi dừng ở thao tác tua video. Fixture trả HTTP 200 cho yêu cầu Range khiến Edge báo thời lượng nhưng không thể tua. Lượt đạt dùng HTTP 206 và so sánh thời điểm xem trên cả API, DB và màn hình Edge thứ hai. Các lượt kiểm thử chính đã dừng stack, đóng cổng và giữ volume đối chiếu.

## Tệp bàn giao

| Phần | Tệp |
| --- | --- |
| Hợp đồng và Catalog | [learning.ts](../packages/contracts/src/learning.ts), `packages/contracts/src/index.ts`, [route giáo trình và tiến độ](../services/catalog/src/learning.ts), `services/catalog/src/routes.ts`, `services/catalog/.env.example`. Migration [0003_learning.sql](../services/catalog/drizzle/0003_learning.sql) và Drizzle journal. |
| Quản trị và học viên | [CurriculumEditor.tsx](../apps/admin-portal/app/dashboard/courses/CurriculumEditor.tsx), `app/dashboard/courses/{page.tsx,courses.css}`, [Student Library BFF](../apps/admin-portal/app/api/student-library/route.ts), `app/student/{StudentLearning.tsx,StudentDashboard.tsx,StudentProgress.tsx,portal.css}`, `lib/student-lessons.ts` và `.env.example` của Portal. |
| Build Portal | `app/ui/fonts.ts`, `app/ui/InterVariable.woff2`, [giấy phép OFL](../apps/admin-portal/app/ui/Inter-LICENSE.txt). |
| Kiểm thử | `scripts/{test-n8n06,n8n06-runtime,n8n06-portal,self-registration-browser,python-lms-browser}.mjs`, `scripts/fixtures/python-demo-video.webm`. |
| Tài liệu | [README](../README.md), [runbook](runbook-demo-python.md), [Student Portal](student-portal.md) và báo cáo này. |
