# Triển khai SpaceX Agent Hub

Dùng cùng gói source hoặc cùng image ứng dụng trên hai VPS. Mỗi máy có tệp môi trường, project Compose, DNS và volume riêng. Xem phiên bản và kết quả chạy tại [Nghiệm thu N8N‑07/08](acceptance-n8n-07-08.md).

Gói `n8n0708-20261206-local2` gồm source ZIP, image ứng dụng Linux/amd64, `release.json`, `SHA256SUMS` và các receipt JSON đã lọc. Giải nén source ZIP để chạy Compose hoặc checkout tag cùng tên khi có repo chứa tag. Các runner trình duyệt và WF‑12 cần checkout Git vì dùng Git để lấy danh mục source và commit cho receipt. Giữ nguyên tên image trong manifest khi nạp image trên hai máy.

## Dựng từ checkout sạch trên Docker Desktop

Cần Git, Node.js 22+ và Docker Desktop ở chế độ Linux containers. Từ thư mục gốc của bản phát hành, chạy PowerShell.

```powershell
node scripts/init-deploy-env.mjs deploy.env
$project = 'spacex-hub'
$file = '.local/deploy/deploy.env'
$compose = @('--env-file', $file, '-f', 'compose.deploy.yml', '-p', $project)
docker compose @compose config --quiet
docker compose @compose build portal
docker compose @compose up -d --no-build --wait --wait-timeout 600
docker compose @compose ps
```

Lệnh `build portal` tạo một image cho Portal production và các backend, dùng lockfile và base image đã ghim digest. Kiểm `HUB_IMAGE` ở hai máy nếu chuyển cùng image bằng `docker save` và `docker load`. `up` chờ PostgreSQL và RabbitMQ. Job `db-init` tạo các role/database còn thiếu sau khi PostgreSQL sẵn sàng, rồi backend áp dụng migration của từng service, kể cả Catalog `0003_learning`. Dùng `docker compose @compose ps -a db-init` để kiểm job kết thúc với mã 0. Khi cập nhật, sao lưu trước `build` và `up`.

PostgreSQL dùng `syncfs` để đồng bộ filesystem trước crash recovery trên Linux. Khi Docker Desktop xử lý nhiều I/O, chờ broker và PostgreSQL khỏe trước khi chạy thêm bộ kiểm cô lập. [PostgreSQL 17](https://www.postgresql.org/docs/17/runtime-config-error-handling.html)

Script tạo secret và cặp khóa IAM trong `.local/deploy/deploy.env`. Lần gọi sau giữ nguyên tệp. Giữ bản sao bảo vệ quyền đọc của tệp này cùng snapshot. Trên Windows dùng ACL của NTFS. Trên Linux dùng `chmod 600`. Dùng `config --quiet` khi kiểm cấu hình. Nếu đã có env từ bản trước, giữ các khóa và password của volume cũ, rồi bổ sung các mục mới từ một tệp tạo riêng. Đổi cổng Portal thì chỉnh `PORTAL_PORT` và `PORTAL_ORIGIN` cùng nhau.

Portal mặc định ở `http://localhost:3130`. PostgreSQL, RabbitMQ, Gateway, backend và editor n8n dùng mạng Compose. Nếu cần giao diện quản trị, thêm `-f compose.deploy.editor.yml` khi chạy `up`; editor chỉ bind `127.0.0.1:${N8N_PORT}`. Trên VPS dùng SSH port forwarding và chỉ cấp quyền SSH cho người vận hành. Trên máy local, giữ `N8N_SECURE_COOKIE=false` khi truy cập qua HTTP loopback và chỉnh cùng `N8N_EDITOR_BASE_URL`. Giữ cổng editor ngoài cấu hình reverse proxy công khai.

Với cấu hình cổng mẫu trên VPS, lệnh SSH từ máy người vận hành là `ssh -N -L 5680:127.0.0.1:5680 user@portal.example.vn`. Mở `http://localhost:5680` trên máy đang chạy SSH và dùng tài khoản owner của instance đó.

## Seed, import và kiểm restart

```powershell
docker compose @compose --profile demo run --rm demo-seed
node scripts/install-deploy-workflows.mjs $file $project
docker compose @compose --profile demo run --rm demo-seed
node scripts/install-deploy-workflows.mjs $file $project
```

Seed tạo catalog demo, một lớp Python tám buổi và học viên `.test`. Chạy lần hai giữ tài khoản, lớp, lịch và các giá trị đã được sửa. Import đọc manifest và kiểm SHA‑256, đổi URL sang DNS service, rồi tạo các credential `httpCustomAuth` với đúng ID và principal của bản phát hành. Gói nạp WF‑04 đến WF‑11 cùng hai nhánh WF‑12. Lần hai phải báo `importedWorkflows=0` và `importedCredentials=0`. Nếu workflow hiện có cùng ID đã được sửa, đối chiếu trên n8n trước khi cập nhật. Các bản canonical trong repo giữ inactive. [CLI n8n](https://docs.n8n.io/deploy/host-n8n/configure-n8n/use-the-command-line.md)

Khi đã kiểm dữ liệu, muốn demo schedule thì chạy `node scripts/install-deploy-workflows.mjs $file $project --publish`. Lần đầu script dùng `N8N_OWNER_EMAIL` và `N8N_OWNER_PASSWORD` để tạo owner nếu wizard chưa hoàn tất. Với instance đã có owner, dùng thông tin xác thực của owner đó hoặc publish trong editor nội bộ. Publish ghi người thực hiện vào lịch sử để n8n chạy trigger dưới đúng chủ thể. Lệnh publish WF‑04–11 và WF‑12 incidents. WF‑12 erasure có quy trình riêng trong policy demo. WF‑01–03 đi theo manifest và gate kênh/AI riêng. Bật `REPORTING_EVENTS_ENABLED=true` cho Enrollment/Payment để tự phát sự kiện WF‑11. Binding và event pattern có sẵn trong env do script tạo. [Erasure](runbook-wf12.md) · [WF‑01–03](../workflows/n8n/README.md)

1. Đăng nhập `/login` bằng `SEED_ADMIN_EMAIL` và `SEED_ADMIN_PASSWORD`. Mở **Khóa học & Gói** để xem giáo trình Python.
2. Vào `/student/login`, yêu cầu mã cho `DEMO_STUDENT_EMAIL`, rồi đọc mailbox test ngay trên máy Docker. Lệnh dùng email mẫu.

   ```powershell
   docker compose @compose exec -T postgres psql -U postgres -d notification -Atc "SELECT body FROM notification_mailbox WHERE recipient='python-demo@example.test' ORDER BY created_at DESC LIMIT 1"
   ```

3. Mở `/student/hoc-lieu/DEMO-PYTHON/lists`, đánh dấu đã học, rồi dựng lại container với cùng project/env. Đăng nhập lại và đọc trạng thái đã lưu. Chạy import lần nữa để kiểm ID vẫn tồn tại. Dùng workflow đã publish hoặc luồng thanh toán thử dưới đây để kiểm credential giải mã được sau restart.

   ```powershell
   docker compose @compose down
   docker compose @compose up -d --no-build --wait --wait-timeout 600
   node scripts/install-deploy-workflows.mjs $file $project
   ```

`down` giữ volume. `down -v` xóa dữ liệu của project. Với backup mang sang máy mới, làm theo bài diễn tập WF‑12 và chạy đối chiếu nghiệp vụ trước khi mở Portal. [Backup và phục hồi](runbook-wf12.md#diễn-tập-backup-và-restore)

## Nghiệm thu thanh toán giả lập và 50 học viên

Dùng project và env riêng. Tạo tệp bằng `node scripts/init-deploy-env.mjs acceptance.env --load --checkout`. Chỉnh các mục sau cho lượt kiểm trên Windows. `SEPAY_WEBHOOK_SECRET` và các secret checkout đã được sinh trong tệp.

```dotenv
PORTAL_ORIGIN=http://localhost:3180
PORTAL_HOST=http://localhost
PORTAL_PORT=3149
EDGE_BIND=127.0.0.1
EDGE_HTTP_PORT=3180
EDGE_HTTPS_PORT=3443
SEPAY_CALLBACK_ENABLED=true
SEPAY_CALLBACK_PATH=/webhooks/sepay
SEPAY_MB_ACCOUNT=0000000000
PAYMENT_ADAPTER=sepay
NOTIFICATION_OTP_ADAPTER=synthetic
REPORTING_EVENTS_ENABLED=true
```

```powershell
$project = 'spacex-hub-acceptance'
$file = '.local/deploy/acceptance.env'
$compose = @('--env-file', $file, '-f', 'compose.deploy.yml', '-f', 'compose.deploy.edge.yml', '-p', $project)
docker compose @compose config --quiet
docker compose @compose build portal
docker compose @compose up -d --no-build --wait --wait-timeout 600
docker compose @compose --profile demo run --rm demo-seed
node scripts/install-deploy-workflows.mjs $file $project --publish
node scripts/test-login-50.mjs $file $project
node scripts/test-login-50.mjs $file $project --abuse
node scripts/test-deploy-checkout.mjs $file $project
node scripts/test-deploy-reporting.mjs $file $project
```

Ca callback gửi chữ ký sai rồi gửi hai lần cùng một giao dịch đã ký qua edge. Ca kiểm một ledger, chốt chỗ, OTP checkout, thông báo Portal, hết hạn, mất QR và chuyển khoản đến muộn. Nó ghi thời gian từ job được lưu đến audit `CLAIM` đầu tiên. Ca dùng một lớp Python tổng hợp và chủ động rút ngắn deadline của đơn thử trong DB cô lập.

Ca báo cáo chạy sau checkout để đọc các job WF‑11 sinh từ nguồn Enrollment/Payment. Script đối chiếu API nguồn với bảng tổng hợp và API Portal, gửi lại event đã có checkpoint, rồi gọi API rebuild và đối chiếu lần nữa.

Bài tải gửi đồng thời 50 yêu cầu OTP cho 50 học viên, đọc mailbox test, rồi xác minh và lấy bài `lists` qua API học liệu bằng cookie riêng của từng học viên. Cả 50 dùng chung đường mạng vào Portal. JSON ghi số phiên thành công, 429, 5xx, lỗi kết nối và p95. Luồng đăng nhập và mở học liệu có 0 job n8n. Bộ `--abuse` dùng tài khoản Python demo khác, kiểm quota theo đích, khóa sau năm lần nhập sai và ràng buộc phiên trình duyệt. Gateway vẫn có trần 300/phút cho từng route OTP trên socket Portal, cùng hạn mức 10/phút theo đích hoặc challenge. IAM giữ ba lượt cấp mã trong 15 phút. Chạy lại sau khi `Retry-After` hết hạn nếu đã dùng hết quota của một tài khoản.

Chạy bài tải trên project tổng hợp dành riêng cho nghiệm thu. Script đếm chênh lệch job Bridge trong thời gian đo, nên chạy khi các ca tạo job đã kết thúc. Báo cáo lấy p95 của toàn phiên thành công và của từng bước, theo mili giây.

Các ca Edge dùng stack cô lập của runner. [SELF‑REGISTRATION, N8N06‑BROWSER và PYTHON‑LMS](runbook-demo-python.md)

Git giữ kết quả lượt đo cũ với 50 phiên dùng một tài khoản nhân viên tại `61ab9d7:docs/runbook-trien-khai.md`.

## Triển khai trên VPS khi có domain

1. Cài Docker Engine/Compose và Node.js 22+, giải nén bản phát hành, kiểm SHA‑256, rồi tạo env riêng bằng `node scripts/init-deploy-env.mjs vps.env`. Dùng thêm `--checkout` khi đã có quyền kết nối thanh toán trên máy đó. Nạp image ứng dụng được phát hành nếu VPS cùng kiến trúc, hoặc build từ đúng source. Compose kéo image PostgreSQL, RabbitMQ, n8n và Caddy theo digest ghi trong cấu hình.
2. Cập nhật cấu hình theo bảng dưới, trỏ DNS cho `PORTAL_HOST` đến IP máy và mở TCP 80/443. Caddy phục vụ Portal, tự cấp TLS cho hostname công khai và chỉ proxy đúng `POST` trên `SEPAY_CALLBACK_PATH` khi đã bật. `SEPAY_CALLBACK_URL` cung cấp cho SePay là `PORTAL_ORIGIN` ghép với `SEPAY_CALLBACK_PATH`. Caddy giữ nguyên thân request để Payment xác minh chữ ký. [Caddy matchers](https://caddyserver.com/docs/caddyfile/matchers)

   ```dotenv
   PORTAL_HOST=portal.example.vn
   PORTAL_ORIGIN=https://portal.example.vn
   EDGE_BIND=0.0.0.0
   EDGE_HTTP_PORT=80
   EDGE_HTTPS_PORT=443
   SEPAY_CALLBACK_PATH=/webhooks/sepay
   ```

   ```sh
   cfg=.local/deploy/vps.env
   project=spacex-hub
   chmod 600 "$cfg"
   docker compose --env-file "$cfg" -p "$project" -f compose.deploy.yml -f compose.deploy.edge.yml config --quiet
   docker compose --env-file "$cfg" -p "$project" -f compose.deploy.yml -f compose.deploy.edge.yml build portal
   docker compose --env-file "$cfg" -p "$project" -f compose.deploy.yml -f compose.deploy.edge.yml up -d --no-build --wait --wait-timeout 600
   node scripts/install-deploy-workflows.mjs "$cfg" "$project"
   ```

   Trên Linux/amd64, có thể nạp cùng image trên cả hai máy. Từ thư mục chứa gói phát hành, chạy `sha256sum -c SHA256SUMS` rồi `docker load -i spacex-hub-n8n0708-linux-amd64.tar`. Đặt `HUB_IMAGE=spacex-hub:n8n0708-20261206-local2` trong env riêng và chạy lệnh `up` với `--no-build` trong checkout đã giải nén. Đối chiếu `applicationLayers` trong `release.json` bằng `docker image inspect spacex-hub:n8n0708-20261206-local2 --format '{{json .RootFS.Layers}}'`.

3. Với demo giảng viên, chạy `--profile demo run --rm demo-seed` cùng tham số Compose. Với dữ liệu thật, dùng tài khoản quản trị và chi nhánh vận hành đã cấp, đặt `STUDENT_COURSE_GRANTS={}` và giữ `DEMO_LOAD_STUDENTS=false`. Chỉ publish schedule sau khi đối chiếu môi trường và quyền. Dùng project/env riêng để thử tải bằng OTP tổng hợp trước khi mở người dùng thật.
4. Sau khi DNS và HTTPS hoạt động, kiểm chuyển hướng HTTP, cookie Secure/HttpOnly/SameSite, callback có chữ ký và dedup, restart, cùng bài tải 50 học viên. Sao lưu DB theo role, dữ liệu n8n, RabbitMQ, Caddy và secret. Kiểm restore vào project độc lập và ghi thời gian đối chiếu tiền/chỗ/job trước khi mở lại Portal.

| Giá trị giảng viên đặt trên máy đích | Cách đặt |
| --- | --- |
| Project Compose, `HUB_IMAGE` | Tên riêng nếu chạy cạnh môi trường khác. Dùng tag của bản phát hành nếu đã `docker load`. |
| DNS, `PORTAL_HOST`, `PORTAL_ORIGIN`, `EDGE_BIND`, `EDGE_HTTP_PORT`, `EDGE_HTTPS_PORT` | Host công khai và origin HTTPS chính xác. Giữ 80/443 trừ khi hạ tầng proxy đã cung cấp các cổng đó. |
| `N8N_HOST`, `N8N_PORT`, `N8N_PROTOCOL`, `N8N_EDITOR_BASE_URL`, `N8N_WEBHOOK_URL`, `N8N_SECURE_COOKIE`, `N8N_PROXY_HOPS`, `N8N_OWNER_EMAIL`, `N8N_OWNER_PASSWORD` | URL quản trị và owner riêng của instance. Với SSH tunnel và editor không có TLS nội bộ, giữ HTTP loopback. Cấu hình URL HTTPS và cookie secure nếu dùng reverse proxy quản trị riêng. WF‑04–12 trong gói dùng poll/cron nội bộ. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `OPS_OWNER_ID`, `CHAT_BRANCH_ID`, demo grants | Dùng tài khoản demo `.test` nếu chạy seed. `OPS_OWNER_ID` phải khớp tài khoản quản trị được seed. Gắn chi nhánh và tài khoản vận hành tương ứng khi dùng dữ liệu thật. |
| `SEPAY_CALLBACK_ENABLED`, `SEPAY_CALLBACK_PATH`, `PAYMENT_ADAPTER`, `SEPAY_MB_ACCOUNT`, `SEPAY_WEBHOOK_SECRET` | Mặc định callback đóng. Khi được cấp tài khoản, bật `sepay`, nhập thông tin riêng và đăng ký URL ghép ở bước 2. |
| `NOTIFICATION_OTP_ADAPTER`, `RESEND_API_KEY`, `OTP_EMAIL_FROM` | Demo dùng `synthetic`. Gửi thật cần `resend`, key riêng và sender đã xác minh. |
| `REPORTING_EVENTS_ENABLED` | Đặt `true` khi muốn tính báo cáo WF‑11 tự động và đã publish workflow. |
| PostgreSQL/RabbitMQ, `AUTH_SECRET`, khóa IAM, `N8N_ENCRYPTION_KEY`, secret service/worker | Dùng tệp sinh riêng trên mỗi máy. Với volume đã tồn tại, giữ cặp khóa và password khớp dữ liệu phục hồi. |
