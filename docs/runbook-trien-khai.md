# SpaceX Agent Hub trên Docker Compose

## Dựng trên Windows từ checkout sạch

Cần Git, Node.js 22 trở lên và Docker Desktop chạy Linux containers. Chạy PowerShell từ thư mục gốc repo. Compose dùng image đã ghim digest cho Node, PostgreSQL, RabbitMQ và n8n. `build portal` tạo một image ứng dụng dùng chung cho Portal và các service. Image chạy với user `node` và lấy mã nguồn, lockfile, migration và tài sản LMS từ checkout.

```powershell
node scripts/init-deploy-env.mjs
$compose = @('--env-file', '.local/deploy/deploy.env', '-f', 'compose.deploy.yml', '-p', 'spacex-hub')
docker compose @compose config --quiet
docker compose @compose build portal
docker compose @compose up -d --no-build --wait --wait-timeout 300
docker compose @compose ps
```

Script tạo secret ngẫu nhiên và khóa RSA trong `.local/deploy/deploy.env`, giữ nguyên tệp khi chạy lại. Giữ tệp này cùng bản sao lưu, đặc biệt là `N8N_ENCRYPTION_KEY` và cặp khóa IAM. Trên Windows, quyền đọc tệp do NTFS quản lý. Dùng `config --quiet` khi kiểm cấu hình để tránh in secret. Nếu đổi cổng Portal, cập nhật cả `PORTAL_PORT` và `PORTAL_ORIGIN`. Nếu đổi cổng n8n, cập nhật `N8N_PORT`, `N8N_EDITOR_BASE_URL` và `N8N_WEBHOOK_URL`.

PostgreSQL tạo từng database và role trên volume mới. Các service chạy migration trước khi nhận request, gồm Catalog `0003_learning`. Bootstrap IAM tạo các machine principal nội bộ theo cấu hình. PostgreSQL, RabbitMQ và n8n dùng volume đặt tên theo project. PostgreSQL, RabbitMQ và các service nghiệp vụ chỉ dùng mạng Compose. Portal mở ở `http://localhost:3130` và n8n ở `http://localhost:5680` theo cấu hình local.

## Seed và trình diễn

```powershell
docker compose @compose --profile demo run --rm demo-seed
```

Seed dùng địa chỉ `.test` và giữ dữ liệu đã có. Nó tạo tài khoản quản trị, chi nhánh, gói học, lớp Python 8 buổi và một học viên demo. Tài khoản quản trị lấy email và mật khẩu từ `SEED_ADMIN_EMAIL` và `SEED_ADMIN_PASSWORD` trong tệp môi trường. Quyền học Python của học viên demo lấy từ `STUDENT_COURSE_GRANTS`.

1. Vào `/login` để xem dashboard, danh mục và trình soạn giáo trình Python. Vào `/khoa-hoc` để xem danh mục và lịch lớp demo.
2. Vào `/student/login`, nhập `DEMO_STUDENT_EMAIL` và yêu cầu OTP. Trên máy đang chạy Docker, đọc mã mới nhất trong mailbox kiểm thử. Lệnh dưới đây dùng email mẫu, thay email nếu đã đổi cấu hình.

   ```powershell
   docker compose @compose exec -T postgres psql -U postgres -d notification -Atc "SELECT body FROM notification_mailbox WHERE recipient='python-demo@example.test' ORDER BY created_at DESC LIMIT 1"
   ```

3. Vào `/student/hoc-lieu/DEMO-PYTHON`, mở bài danh sách và đánh dấu hoàn thành. Dựng lại container với cùng project name và tệp môi trường. Sau khi đăng nhập lại, vào bài cũ để đối chiếu trạng thái hoàn thành.

   ```powershell
   docker compose @compose down
   docker compose @compose up -d --no-build --wait --wait-timeout 300
   ```

`down` giữ volume và cho PostgreSQL cùng RabbitMQ thời gian ghi dữ liệu trước khi dừng. Cờ `-v` xóa volume cùng dữ liệu. Các lần cập nhật source dùng lại lệnh `build portal` và `up` ở trên sau khi sao lưu. Khi demo quá hạn nhận đăng ký, dùng lớp mới với lịch ngày hiện tại. Seed giữ nguyên ngày và dữ liệu của lớp đã tạo.

Checkout thanh toán và lịch chạy workflow cần credential và binding của từng môi trường. Compose mặc định phục vụ demo Portal, OTP nội bộ và LMS. Ca nghiệm thu đăng ký dùng stack cô lập tự gắn workflow, thư thử và webhook SePay giả lập. [Runbook nghiệm thu đăng ký và Python](runbook-demo-python.md)

## Đo 50 phiên đăng nhập

```powershell
node scripts/test-login-50.mjs .local/deploy/deploy.env
```

Script gửi 50 lượt đăng nhập đồng thời qua Portal cho một tài khoản `.test`. Mỗi lượt giữ bộ cookie riêng và xác thực lại qua `/api/session/me`. Kết quả JSON gồm số phiên xác thực có cookie duy nhất, 429, 5xx, lỗi kết nối và độ trễ tính bằng mili giây. Đợi đủ 60 giây kể từ lượt đo hoặc lượt đăng nhập trước để bắt đầu cửa sổ hạn mức mới của Gateway.

Gateway có hạn mức riêng cho từng route OTP. Trong mỗi route, yêu cầu lấy mã được tính theo email đăng nhập hoặc mã checkout, còn yêu cầu xác minh được tính theo mã challenge. Mỗi đích có tối đa 10 request/phút tại Gateway và mỗi IP nguồn có trần 300 request/phút cho từng route. Identity vẫn áp dụng tối đa 3 lần yêu cầu mã trong 15 phút và 5 lần nhập sai trên mỗi challenge. Hạn mức Gateway lưu trong bộ nhớ của một instance.

## Kết quả trên Windows ngày 05/12/2026

Docker Desktop Linux containers, Engine `29.1.3`, Compose `2.40.3-desktop.1`, Node `22.23.4` trong image. `npm ci` và production build đạt 20/20 workspace từ worktree sạch. Project `spacex-hub-final-acceptance` tạo ba volume mới và khởi động đủ 16 service healthy. Sau seed, học viên demo đăng nhập bằng OTP trong mailbox và đánh dấu bài danh sách hoàn thành qua API Portal. Sau `down` rồi `up`, đăng nhập lại đọc được cùng trạng thái hoàn thành và thời điểm lưu. Đối chiếu PostgreSQL còn đủ 4 migration Catalog, 8 khóa demo và lớp Python với 8 buổi.

Kiểm thử tích hợp Identity trên PostgreSQL đạt 12 ca, gồm khóa tài khoản vì sai mật khẩu, thay token làm mới và thu hồi phiên. Ca Portal tùy chọn của bộ Stage 1 được bỏ qua trong container. Gateway đạt kiểm thử hạn mức OTP với hơn 60 đích trên cùng IP nguồn.

`SELF-REGISTRATION` đạt trên Edge desktop và mobile. Ca này đi qua WF-05/WF-06, webhook SePay giả lập có chữ ký, OTP khi checkout và đăng nhập lại, WF-10, giữ chỗ hết hạn và đối soát giao dịch đến muộn. Project nghiệm thu `space-agent-n8n06-acceptance-0565205c4fa3` ghi nhận ba lượt làm mới phiên IAM trong luồng chạy. [Quy trình và phạm vi nghiệm thu](runbook-demo-python.md)

`PYTHON-LMS` đạt trên Edge. Ca này kiểm xuất bản giáo trình, chặn bài nháp và người ngoài quyền, nhập tiến độ cũ, mở lại video ở giây 12 trên trình duyệt thứ hai và đối chiếu trạng thái PostgreSQL. Hai lần ghi đồng thời cùng phiên bản trả 200 và 409. Project kiểm thử là `space-agent-n8n06-acceptance-8f154d439b09` trong worktree sạch.

Ca mở rộng `N8N06-BROWSER` đi qua xác minh OTP với bốn lượt HTTP 200. Ca tổng thể dừng ở bước kiểm trạng thái “Chờ duyệt” của yêu cầu hoàn học phí trên Portal. Receipt trên máy kiểm nằm tại `.local/automation/space-agent-n8n06-acceptance-dc0175e50c9f/acceptance-cases.json`.

| Lượt đo | Phiên xác thực | HTTP 429 | HTTP 5xx | p95 phiên thành công |
| --- | ---: | ---: | ---: | ---: |
| Trước sửa Identity, ngay sau phục hồi PostgreSQL | 38/50 | 0 | 12 | 7500 ms |
| Lặp trong cùng cửa sổ hạn mức | 10/50 | 40 | 0 | 1383 ms |
| Trước sửa Identity, cửa sổ mới | 47/50 | 0 | 3 | 6653 ms |
| Bản cuối sau khi dựng lại container | **50/50** | **0** | **0** | **3258 ms** |

Bản cuối có p50 phiên **2988 ms**, tối đa **3260 ms** và toàn lượt **3328 ms**. Cả 50 POST đăng nhập và 50 GET xác thực phiên đều trả HTTP 200. Lượt đo dùng một tài khoản thử và gồm hai request HTTP cho mỗi phiên. Tệp số liệu trên máy kiểm nằm ở `.local/deploy-checkout/.local/deploy/login-50-final.json`.

## Khi có VPS và domain

1. Ghi nhận bản phân phối và kiến trúc VPS, phiên bản Docker Engine/Compose, cách bố trí volume và reverse proxy đã chọn. Tạo tệp môi trường riêng trên VPS. Rà `PORTAL_ORIGIN` thành origin HTTPS chính xác. Đặt `N8N_HOST`, `N8N_PROTOCOL`, `N8N_EDITOR_BASE_URL`, `N8N_WEBHOOK_URL`, `N8N_SECURE_COOKIE` và `N8N_PROXY_HOPS` theo cách vận hành n8n đã chọn.
2. Trỏ DNS, gắn chứng chỉ TLS và cấu hình reverse proxy đưa lưu lượng Portal về cổng loopback đã chọn. Nếu proxy chạy trong container, chốt kết nối vào mạng Compose theo máy thực tế. Kiểm tra chuyển HTTP sang HTTPS, cookie đăng nhập Secure, origin hợp lệ và header chuyển tiếp do proxy quản lý. Giữ n8n editor trong đường quản trị đã chọn và chỉ mở các endpoint webhook cần thiết.
3. Dựng cùng commit, kiểm trạng thái service và migration. Tạo tài khoản quản trị riêng và chọn `OPS_OWNER_ID` khớp với `SEED_ADMIN_ID` khi gọi seed Identity. Tạo chi nhánh vận hành, đặt `CHAT_BRANCH_ID` tương ứng và dùng `STUDENT_COURSE_GRANTS={}` cho dữ liệu thật. Dùng project riêng nếu cần chạy demo cho giảng viên cạnh môi trường thật.
4. Nếu bật email thật, cấu hình `NOTIFICATION_OTP_ADAPTER=resend`, `RESEND_API_KEY` và `OTP_EMAIL_FROM` từ sender đã xác minh. Nếu mở checkout, cấp lại các secret liên service, cấu hình tài khoản SePay và chỉ đưa callback HTTPS đã xác minh chữ ký ra ngoài. Gắn credential từng workflow, remap URL nội bộ theo service DNS, kiểm smoke rồi mới bật schedule và bindings dự kiến. [Runbook n8n](../workflows/n8n/README.md) · [Binding và nghiệm thu luồng đăng ký](runbook-demo-python.md)
5. Sao lưu PostgreSQL và role, dữ liệu n8n, dữ liệu RabbitMQ cần giữ và secret tương ứng. Thử restore trên project riêng, sau đó chạy smoke qua domain thật và đo lại tải trên VPS với tài khoản thử đã cấp. Đối chiếu 429, 5xx, độ trễ và mức sử dụng tài nguyên trước khi bàn giao kết quả production.
