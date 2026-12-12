# Demo LMS Harvard và MIT trên laptop

Danh mục gồm 20 gói học liệu mở và 536 bài. Người học được cấp quyền qua tài khoản demo. Portal lấy video và tài liệu từ nguồn gốc qua Internet. Gói bàn giao chứa mã nguồn và các URL, cần kết nối mạng khi phát học liệu. Nguồn và giấy phép được gắn trong tab **Tài nguyên** của bài đầu mỗi phần. [Harvard CS50](https://cs50.harvard.edu/x/license/) · [MIT OpenCourseWare](https://ocw.mit.edu/pages/privacy-and-terms-of-use/)

## Dựng từ đầu trên Windows

Cần Node.js 22+, Docker Desktop ở chế độ Linux containers và trình duyệt Edge. Mở Docker Desktop. Giải nén source ZIP vào một thư mục ngắn, chẳng hạn `D:\sah-lms`, rồi chạy PowerShell tại thư mục chứa `compose.deploy.yml`.

```powershell
node scripts/init-deploy-env.mjs lms-demo.env --open-courses
$env:HUB_IMAGE = 'spacex-hub:lms-demo-20261207'
$compose = @('--env-file', '.local/deploy/lms-demo.env', '-f', 'compose.deploy.yml', '-p', 'sah-lms-demo')
$services = @('portal', 'org', 'class-schedule', 'crm', 'enrollment', 'notification')
docker compose @compose config --quiet
```

Nạp image Linux/amd64 đã kiểm từ thư mục chứa gói bàn giao. Đối chiếu SHA‑256 với `SHA256SUMS` bằng `Get-FileHash -Algorithm SHA256 <tệp>` trước khi giải nén hoặc nạp. Khi cần build từ source, chạy `docker compose @compose build portal` với cùng biến `HUB_IMAGE`.

```powershell
docker load -i "D:\sah-lms-release\spacex-hub-lms-demo-20261207-linux-amd64.tar.gz"
docker compose @compose up -d --no-build --wait --wait-timeout 600 @services
docker compose @compose --profile demo run --rm demo-seed
docker compose @compose ps -a
```

Thay `D:\sah-lms-release` bằng thư mục thực tế chứa gói bàn giao. Dùng project và env mới cho lần dựng sạch. PostgreSQL và RabbitMQ tải theo digest trong Compose ở lần dựng đầu. Job `db-init` tạo database và backend áp dụng migration. `demo-seed` gọi Catalog import, tạo hai tài khoản và đóng các gói mẫu cũ trong danh mục của project này. Chạy seed lại giữ ID, giáo trình và tiến độ đã lưu. Bản ghi gói cũ vẫn tồn tại để phục vụ lịch sử.

Mở [danh mục](http://localhost:3172/khoa-hoc) hoặc [Cổng học viên](http://localhost:3172/student/login). Nếu cổng bận, đổi cả `PORTAL_PORT` và `PORTAL_ORIGIN` trong env mới. Script tạo khóa và mật khẩu riêng trong `.local/deploy/lms-demo.env` và giữ tệp đó ở lần gọi sau. Giữ tệp riêng với volume của project và giới hạn quyền đọc. Bản LMS dùng OTP tổng hợp, các thông số checkout và tài khoản SePay để trống.

## Mở video, tài liệu và kiểm quyền

1. Trong danh mục, tìm **Lập trình Python**, vào chi tiết và bấm **Mở học liệu**. Đăng nhập bằng `lms-demo@example.test`.
2. Bấm **Nhận mã đăng nhập**. Đọc mã mới nhất trong mailbox của stack đang chạy. Chỉ dùng mã trong phiên vừa yêu cầu.

   ```powershell
   docker compose @compose exec -T postgres psql -U postgres -d notification -Atc "SELECT substring(body FROM '[0-9]{6}') FROM notification_mailbox WHERE recipient='lms-demo@example.test' ORDER BY created_at DESC LIMIT 1"
   ```

3. Sau xác minh, Portal mở khóa học đang xem. Chọn **Video** và bấm phát. Chọn **Tài nguyên** rồi mở một ghi chú, slide hoặc trang nguồn. Bấm **Đánh dấu đã học xong** và tải lại trang để thấy trạng thái và số bài hoàn thành.
4. Mở cửa sổ InPrivate và đăng nhập bằng `lms-no-access@example.test`. Dùng cùng lệnh mailbox với email tương ứng. Cổng học viên hiển thị thư viện trống. Dán URL bài học đã mở bằng tài khoản trước để kiểm quyền.

## Dừng và khởi động lại

Dùng cùng thư mục, biến `HUB_IMAGE`, tên project và tệp env. Khai báo lại các biến PowerShell ở phần dựng nếu dùng cửa sổ mới.

```powershell
docker compose @compose stop
docker compose @compose up -d --no-build --wait --wait-timeout 600 @services
```

Mở lại bài đã hoàn thành để kiểm tiến độ. Nếu Portal chưa sẵn sàng, kiểm `docker compose @compose ps -a` và `docker compose @compose logs --tail 80 portal catalog identity notification`.

## Kịch bản bảo vệ khoảng 6 phút

| Thời gian | Trình diễn |
| --- | --- |
| 0:00–0:45 | Mở danh mục. Chỉ số 20 gói, tìm không dấu và thử lọc chủ đề. |
| 0:45–2:00 | Mở chi tiết CS50 Python, chọn **Đăng nhập để mở học liệu**. Yêu cầu OTP, đọc mã từ mailbox và vào Cổng học viên. |
| 2:00–3:45 | Phát video, mở ghi chú nguồn, đánh dấu hoàn thành rồi tải lại. Chuyển sang một khóa MIT đã kiểm phát trong biên bản. |
| 3:45–4:30 | Dùng cửa sổ InPrivate đã xác minh tài khoản thứ hai. Mở thư viện và dán URL bài để minh họa kiểm quyền. |
| 4:30–6:00 | Mở ảnh và biên bản của luồng Python riêng. Trình bày giữ chỗ, QR fixture, callback có chữ ký, chốt một ghế, OTP và mở bài học sau xác nhận. |

Tổng duyệt luồng đăng ký thật của ứng dụng bằng fixture thanh toán và OTP tổng hợp riêng. Có thể phát lại bằng `node scripts/test-n8n06.mjs --case=PYTHON-LMS --headed` sau khi làm phần chuẩn bị trong runbook Python. Harness dùng Git để kiểm source. Với source ZIP, giải nén vào thư mục riêng, chạy `git init`, `git add -A` và `git -c user.name="LMS Demo" -c user.email="lms@example.test" commit -m "Import LMS demo source"` trước khi chạy harness. [Runbook Python](runbook-demo-python.md)

## Thông tin cần có nếu giảng viên cần mở từ xa

- Hệ điều hành, kiến trúc CPU, RAM và dung lượng VPS. Image bàn giao dùng Linux/amd64.
- Địa chỉ máy, người dùng SSH, cách cấp khóa và quyền Docker/Compose. Cần quyền triển khai, đọc log và quản lý volume của project.
- Domain hoặc subdomain, quyền chỉnh DNS, firewall cho cổng 80/443 và nơi cấp chứng chỉ HTTPS. Cần thống nhất URL Portal để cấu hình origin, proxy và cookie.
- Phạm vi người xem, tài khoản thử, thời gian mở và cách cấp secret riêng cho máy. Cần quyền truy cập và quyết định triển khai từ chủ repo trước khi dựng trên VPS.
