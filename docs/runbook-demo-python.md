# Chạy lại demo tuyển sinh Python cơ bản

Để dựng danh mục Harvard/MIT và Cổng học viên với tài khoản demo, dùng project riêng theo [Runbook demo LMS](runbook-demo-lms.md).

Quy trình dùng dữ liệu tổng hợp trong stack cô lập trên Windows với Docker Desktop. Mỗi lệnh nghiệm thu tạo dự án Docker, PostgreSQL, RabbitMQ, n8n, Portal và dữ liệu mới. Portal chạy HTTP trên localhost ở chế độ production. Adapter SePay nhận webhook có chữ ký kiểm thử, QR là ảnh fixture và OTP đi vào mailbox nội bộ.

## Chuẩn bị từ checkout sạch

Cài Node.js từ 22 trở lên, npm, Git, Docker Desktop với Linux containers và Microsoft Edge. Mở Docker Desktop trước khi chạy các lệnh từ thư mục gốc.

~~~powershell
npm ci
node node_modules/turbo/bin/turbo run build '--filter=./packages/*'

docker pull postgres:17.7-alpine@sha256:bb377b7239d2774ac8cc76f481596ce96c5a6b5e9d141f6d0a0ee371a6e7c0f2
docker pull rabbitmq:4-management@sha256:8dd6e3570ddaa2ef82a6c3a8950e79c1f73893adfbdddbc374fc1f1ac8a0f5dd
docker pull docker.n8n.io/n8nio/n8n:2.46.4@sha256:4384b9ff20a78bc1708c35ce7864f84f724611de7801fb36d715998db7c000f1

node scripts/build-registration-workflows.mjs --check
node scripts/build-adjustment-workflows.mjs --check
node scripts/test-n8n06.mjs --case=SELF-REGISTRATION
node scripts/test-n8n06.mjs --case=N8N06-BROWSER
node scripts/test-n8n06.mjs --case=PYTHON-LMS
~~~

Harness cố định image và chạy Compose với `--pull never`. Lệnh build chỉ build package dùng chung. Harness tự build Portal từ một bản sao source dưới `.local/automation`, dùng env allowlist và preload chặn nạp env cá nhân. Nếu lỗi, xem mục `error` trong receipt riêng và log tương ứng của lượt chạy, rồi chạy lượt mới.

Tài khoản nhân viên của harness tự gia hạn access token qua IAM trước khi hết hạn. Có thể chạy `node --test scripts/n8n06-sessions.test.mjs` để kiểm chu kỳ gia hạn. Stack demo lưu dữ liệu giữa các lần khởi động có hướng dẫn riêng. [Runbook Docker Compose](runbook-trien-khai.md)

## Dựng stack, seed và gắn workflow

1. [Runtime](../scripts/n8n06-runtime.mjs) chọn cổng động, kiểm mount/network của Compose và bắt đầu với n8n chưa có workflow hoặc credential. Nó tạo DB và role riêng cho từng service, chạy từng migration hai lần để kiểm khả năng chạy lại, seed quản trị Identity rồi khởi động các service.
2. [Ca đăng ký](../scripts/self-registration-browser.mjs) chạy Catalog seed, tìm `DEMO-PYTHON-8` qua API, tạo hai lớp mở bán cho gói Python với lịch tương đối theo thời điểm chạy. Fixture tạo riêng chi nhánh, nhân viên và lớp dùng để kiểm hết hạn. Học viên chính được tạo qua xác minh checkout.
3. Runner cấp IAM machine principal theo workflow và gắn các event binding version 1 ở Bridge. Producer Enrollment ký event cho WF‑05/07, Payment cho WF‑06/07, Notification cho WF‑10. Các principal của producer và worker được cấp riêng.
4. Runner đọc và kiểm SHA‑256 theo manifest. Nó thay hostname/cổng trong bản sao workflow bằng địa chỉ host nội bộ Docker và các cổng service của lượt chạy. Runner dùng `import:credentials` và `import:workflow` với n8n CLI. Tất cả bản import giữ inactive.

| Workflow | Event | Credential máy |
| --- | --- | --- |
| WF‑05 | `enrollment.requested` | `N8N05WF05Machine` |
| WF‑06 | `payment.matched` | `N8N05WF06Machine` |
| WF‑07 | `enrollment.deadline` và sự kiện hủy/đối soát trong runner | `N8N05WF07Machine` |
| WF‑10 | `notification.requested` | Xem `credentialId` của WF‑10 trong manifest |

Credential loại `httpCustomAuth`, chứa `body.clientId` và `body.clientSecret` lấy từ IAM của lượt chạy. Nếu gắn thủ công trong một n8n riêng, import bản sao JSON đã remap URL, tạo credential theo từng ID và chọn credential tại node lấy IAM machine token. Chạy workflow bằng `execute --id=<id>` hoặc nút chạy thủ công khi Bridge có job phù hợp. [Manifest đăng ký](../workflows/n8n/registration-manifest.json) · [Manifest thông báo](../workflows/n8n/adjustment-manifest.json) · [Runbook n8n](../workflows/n8n/README.md)

## Trình diễn và đối chiếu kết quả

Chạy `node scripts/test-n8n06.mjs --case=SELF-REGISTRATION --headed` để mở Edge và phát lại các bước sau với thao tác chậm hơn.

1. Mở **Đăng ký học** (`/student/register`) trên Portal demo, chọn **Python cơ bản**, chọn một trong hai lớp và xác nhận thông tin học viên. WF‑05 tạo giữ chỗ, yêu cầu thanh toán và QR. Tải lại trang để thấy cùng yêu cầu thanh toán.
2. Harness gửi hai lần cùng một webhook SePay có chữ ký. Trình duyệt đợi trạng thái xác nhận chỗ rồi WF‑06 chốt đăng ký. Receipt đối chiếu một ledger, một đăng ký đã xác nhận và một ghế đã chốt.
3. Gửi OTP và xác minh bằng mailbox tổng hợp. Sau xác minh, Portal mở học liệu của **Python cơ bản**. Dùng **Yêu cầu** để xem đăng ký và lịch đúng lớp. Liên kết vào lớp trỏ tới đích fixture. WF‑10 phát thông báo Portal sau khi xác minh.
4. Trình diễn hết hạn bằng ca tự động. Harness đặt thời điểm hết hạn của hold, Enrollment và Payment về quá khứ, WF‑07 chạy deadline. UI bỏ QR, số chỗ trở về ban đầu và khoản chuyển thử đến muộn vào đối soát.
5. Ca dùng phiên của học viên thứ hai để kiểm chặn dữ liệu đơn hàng và học liệu Python. `N8N06-BROWSER` kiểm thêm lịch, hóa đơn mô phỏng, quyền sở hữu, điều chỉnh và thông báo.

Mỗi lượt in đường dẫn `PRIVATE_ARTIFACTS`. Mở `acceptance-cases.json` để đọc kết quả từng ca và `evidence.json` để kiểm source, migration và quá trình dừng project. Các ca đăng ký được ghi `ACCEPT_LOCAL` sau khi toàn bộ kiểm tra của lượt chạy hoàn tất. Tệp env, mailbox, credential và execution raw nằm trong thư mục riêng của lượt chạy. Harness dừng tiến trình và container của lượt đó và giữ volume để đối chiếu.

## Staging, Facebook và Zalo

Chưa có đầu vào để chạy lại trên staging. Cần URL Portal HTTPS và domain đã cấu hình đúng `PORTAL_ORIGIN`, môi trường/chi nhánh và tài khoản tester được phép dùng, mailbox SMTP sandbox hoặc sink truy cập được, URL callback nhận được từ SePay sandbox và thông tin xác thực qua kênh cấp secret. Cần quyền đọc log/correlation phía staging. Khi có môi trường đó, chạy lại luồng từ trình duyệt mới, kiểm callback tới đúng endpoint và dedup, OTP gửi/verify, cookie `Secure`, `HttpOnly`, `SameSite=Strict` và domain/phạm vi của cookie sau đăng nhập, reload và logout.

| Kênh | Đã đối chiếu local | Còn thiếu để nghiệm thu |
| --- | --- | --- |
| Facebook Messenger | Conversation nhận webhook đã ký cho một Fanpage và lưu tin văn bản vào Hộp thư theo `CHAT_BRANCH_ID`. Nhân viên tiếp quản và trả lời trong 24 giờ kể từ tin nhắn đến gần nhất. | Áp dụng migration Conversation và khai báo `MESSENGER_PAGE_ID`, `MESSENGER_PAGE_TOKEN`, `MESSENGER_APP_SECRET`, `MESSENGER_VERIFY_TOKEN`, `MESSENGER_GRAPH_VERSION` trong env riêng của máy đích. Trong Messenger API Settings, đăng ký `https://<domain>/webhooks/messenger` và trường Page `messages`. Dùng tài khoản được phép nhắn thử, tiếp quản ở Hộp thư, gửi link khóa học rồi xác nhận link đến Messenger. Trạng thái **Meta đã chấp nhận** dựa trên biên nhận Send API. Khi kết quả gửi chưa rõ, kiểm tra Inbox của Fanpage trước khi gửi lại. Cần App Review phù hợp để phục vụ người dùng ngoài vai trò thử nghiệm. [Meta Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/) · [Messenger Quick Start](https://developers.facebook.com/docs/messenger-platform/getting-started/quick-start) |
| Zalo OA | Conversation nhận tin chữ `user_send_text` đã ký cho một OA. Hộp thư cho phép nhân viên tiếp quản và trả lời tin Tư vấn trong 48 giờ kể từ tin nhắn đến gần nhất. | Hoàn tất các bước [kết nối và vận hành Zalo OA](#kết-nối-và-vận-hành-zalo-oa). |

Để thử tư vấn tự động trên Messenger, đặt `MESSENGER_AUTO_REPLY_TESTER_ID` bằng ID người thử trong phạm vi Page và cấu hình `CATALOG_URL` cùng `PORTAL_ORIGIN` HTTPS. Với hội thoại đang do nhân viên xử lý, chọn **Bật tư vấn tự động** trong Hộp thư rồi gửi một câu hỏi mới về khóa học. Hệ thống lấy tên, link và trạng thái đăng ký từ danh mục. Câu hỏi ngoài phạm vi và lỗi tra cứu sẽ chuyển về **Chờ tư vấn viên**. Nút **Tiếp quản** dừng tư vấn tự động cho hội thoại.

#### Mở tư vấn Messenger cho khách thật bằng OpenRouter

1. Trong Meta App Review, kiểm tra quyền `pages_messaging` cho người ngoài vai trò app và trạng thái phát hành của ứng dụng.
2. Sau khi có quyền, đặt `MESSENGER_PUBLIC_AUTO_REPLY=true` và `MESSENGER_OPENROUTER_API_KEY` trong env riêng của Conversation. Cấu hình danh mục cùng URL portal như trên, rồi triển khai lại dịch vụ. Chế độ công khai ưu tiên hơn cấu hình tester.
3. Khi khách gửi tin mới, hệ thống gửi câu hỏi hiện tại và tên khóa/gói công khai sang OpenRouter. Hệ thống lọc một số thông tin liên hệ nhưng văn bản tự do vẫn có thể chứa dữ liệu cá nhân. Model soạn lời chào hoặc câu hỏi làm rõ và chọn gói phù hợp. Máy chủ điền học phí, số buổi và link từ danh mục.
4. Nếu khách cần nhân viên hoặc nhà cung cấp gặp lỗi, hệ thống chuyển hội thoại vào hàng chờ và gửi thông báo cho khách trong cửa sổ nhắn tin. Kiểm tra trạng thái gửi trong Hộp thư.

Kiểm tra bằng một tài khoản ngoài vai trò app gửi “Xin chào”, sau đó hỏi về một khóa học. Đối chiếu hội thoại trên Hộp thư, biên nhận **Meta đã chấp nhận** và tin nhắn ở phía người nhận. Hội thoại đang được nhân viên tiếp quản có thể bật lại tư vấn tự động từ Hộp thư. Để tắt chế độ công khai, đặt `MESSENGER_PUBLIC_AUTO_REPLY=false` rồi triển khai lại dịch vụ.

### Kết nối và vận hành Zalo OA

1. Trong OA Manager và Zalo Developers, đối chiếu đúng OA ID và App ID, rồi cấp quyền nhắn tin và webhook cho App. Lấy access token của đúng cặp App/OA qua API Explorer hoặc OAuth v4. Lấy OA Secret Key từ phần Webhook để xác minh chữ ký sự kiện. [Khởi tạo và cấp quyền](https://oa.zalo.me/home/documents/guides/Khoi-tao-ung-dung-va-cap-quyen_117071366476220195) · [Xác thực và ủy quyền](https://stc-developers.zdn.vn/docs/v2/official-account/bat-dau/xac-thuc-va-uy-quyen-cho-ung-dung-new)
2. Kiểm tra migration Conversation `0005` và cấu hình Caddy chuyển `/webhooks/zalo` tới `conversation:4007`. Trong tệp env riêng của bản triển khai, giới hạn quyền tệp ở `0600` và điền `ZALO_APP_ID`, `ZALO_OA_ID`, `ZALO_OA_SECRET`, `ZALO_OA_ACCESS_TOKEN`. Tạo lại container Conversation bằng lệnh bên dưới.
3. Trong cấu hình App, đăng ký `https://<domain>/webhooks/zalo` và bật `user_send_text`. Một POST không có chữ ký phải trả `403 ZALO_FORBIDDEN` khi kênh đã bật. Đăng nhập Hộp thư bằng tài khoản tư vấn viên thuộc `CHAT_BRANCH_ID`. Dùng Zalo cá nhân gửi một tin có dấu hiệu nhận biết, tìm tin đó trong Hộp thư, chọn **Tiếp quản**, gửi một link khóa học công khai và xác nhận chính link đó xuất hiện trong Zalo. Trạng thái **Zalo đã chấp nhận** chỉ xác nhận biên nhận từ Send API. [Sự kiện tin nhắn đến](https://stc-developers.zdn.vn/docs/v2/official-account/webhook/tin-nhan/su-kien-nguoi-dung-gui-tin-nhan?lang=vi)
4. Ghi thời điểm hết hạn và người phụ trách khi cấp token. Theo tài liệu Zalo, access token có hiệu lực 25 giờ. Nếu dùng OAuth, refresh token chỉ dùng một lần. Lưu refresh token mới vào nơi quản lý bí mật ngay sau khi đổi và cập nhật access token trong env. Token cũ hết hiệu lực khi token mới được cấp, nên thực hiện cập nhật và tạo lại container trong cùng lượt vận hành. Kiểm tra health, phản hồi webhook và một lượt gửi tư vấn sau khi đổi. [Thời hạn và cách làm mới token](https://stc-developers.zdn.vn/docs/v2/official-account/bat-dau/xac-thuc-va-uy-quyen-cho-ung-dung-new)

Chạy từ thư mục bản triển khai đang hoạt động. Đặt `COMPOSE_PROJECT` và `DEPLOY_ENV_FILE` theo tên dự án và tệp env của VPS.

~~~sh
docker compose -p "$COMPOSE_PROJECT" --env-file "$DEPLOY_ENV_FILE" \
  -f compose.deploy.yml -f compose.deploy.edge.yml \
  up -d --no-deps --force-recreate --wait --wait-timeout 60 conversation
~~~

## Chạy lát cắt LMS Python

Sau các bước chuẩn bị trên, chạy `node scripts/test-n8n06.mjs --case=PYTHON-LMS`. Runner dựng lại luồng đăng ký Python, dùng video WebM 24 giây trong `scripts/fixtures` và trình diễn xuất bản, quyền, đồng bộ tiến độ, tải lại và đăng nhập trong tiến trình Edge thứ hai.

Trên một stack demo đã cấu hình, chạy `npm run db:migrate --workspace=@spacex/catalog` với DSN Catalog của stack để áp dụng `0003_learning`. Đặt cùng một `CATALOG_LEARNING_SECRET` ngẫu nhiên ít nhất 32 byte trong Catalog và Portal server. Đặt `CATALOG_URL` ở Portal thành URL nội bộ của Catalog, rồi khởi động lại hai tiến trình. Có thể dùng `STUDENT_COURSE_GRANTS` ở Portal để cấp quyền cho tài khoản học viên thử theo ID.

1. Giám đốc trung tâm mở **Khóa học & Gói → Python cơ bản → Giáo trình**.
2. Thêm module, bài học và học liệu. Dùng nút **Lên/Xuống** để xếp thứ tự, đánh dấu từng mục cần xuất bản. **Lưu bản nháp** lưu bản soạn. **Xuất bản giáo trình** cập nhật ảnh chụp nội dung mà học viên được xem.
3. Học viên đã OTP mở **Học liệu → Python cơ bản**, chọn bài đã xuất bản, mở video MP4/WebM qua URL HTTPS phát trực tiếp và đánh dấu học xong. Đăng nhập lại ở trình duyệt khác và mở khóa để tiếp tục bài và vị trí video.
4. Mở bài nháp bằng đường dẫn trực tiếp để kiểm từ chối. Hai lần ghi cùng phiên bản tiến độ sẽ có một lần thắng nếu chúng gửi thay đổi khác nhau. Tải dữ liệu mới trước khi thử lại thao tác bị xung đột.

Nguồn video iframe CS50P vẫn dùng chế độ tham khảo. Vị trí video áp dụng khi trình phát HTML có metadata và cho phép seek. Quyền Portal bao phủ nội dung và đường dẫn nó trả về. URL học liệu bên ngoài tuân theo quyền của máy chủ lưu tệp. [Kiến trúc Student Portal](student-portal.md)
