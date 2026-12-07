# Nghiệm thu N8N‑07 và N8N‑08

N8N‑07 giữ **PARTIAL**. N8N‑08 đã dựng trên Docker Desktop và còn chờ các kiểm tra máy đích. [Runbook triển khai](runbook-trien-khai.md) · [Đặc tả WF‑11/12](n8n-workflows.md#3-đặc-tả-12-workflow)

Gói bàn giao `n8n0708-20261206-local2` bao gồm source, image Linux/amd64 và receipt JSON. `release.json` ghi commit source, commit build image, định danh các layer và tên receipt. `SHA256SUMS` dùng để kiểm các tệp sau khi chuyển sang VPS. Source có migration Catalog `0003_learning`, video fixture Python, cấu hình edge/editor và canonical WF‑01–12.

## Ca local đã chạy lại

| Ca | Kết quả thực tế |
| --- | --- |
| WF‑12 incident/replay | **PASS.** Hai lượt ghi lần lượt 1 và 0 cảnh báo. Cùng job và operation key đi từ `DEAD` tới `DONE`. Payment giữ một chứng từ hoàn mô phỏng 100.000 ₫. Portal tải lại thấy `DONE`. Replay lặp hoặc lệch version trả 409. |
| WF‑12 erasure | **PASS.** Conversation gián đoạn giữ `PROCESSING`, chạy lại chuyển `COMPLETED` khi đủ bằng chứng. Dữ liệu Enrollment/Payment còn retention giữ `PROCESSING`. Snapshot CRM/Conversation cũ áp dụng lại loại trừ trước khi mở API, phiên chat cũ trả 401. Digest loại trừ sai chặn startup. |
| WF‑12 restore | **PASS.** Instance n8n đích có 3 credential và 0 trigger hoạt động lúc phục hồi. Credential phục hồi cấp được IAM token. Replay WF‑09 giữ cùng job và operation key, một chứng từ 100.000 ₫ và cùng trạng thái chỗ. Tạo backup trong 84,594 giây, đối chiếu và cấp token trong 350,298 giây từ lúc khởi tạo đích, xong replay trong 388,474 giây. Cả hai project cô lập đã được dọn container và mạng. |
| Docker build và cổng | **PASS.** `npm ci` và 20/20 workspace build từ worktree sạch với `core.autocrlf=true`. Compose base, edge và editor qua `config --quiet`. Caddyfile qua `caddy validate`. Gateway, PostgreSQL, RabbitMQ và n8n editor không có cổng host trong stack edge. Callback thử ở `/integrations/sepay` trả 404 cho GET và cho POST khi tắt, trả 401 khi bật với POST thiếu chữ ký. |
| Registry n8n trên PostgreSQL mới | **PASS.** Lần đầu import 10 workflow và 10 credential. Lần kế tạo thêm 0 workflow và 0 credential. Hai lần giữ toàn bộ bản import inactive. |
| Compose seed và dựng lại container | **PASS.** 16 service healthy, edge chạy và `db-init` thoát mã 0. Sau hai lần seed có 51 học viên demo, một lớp Python với 8 buổi và 4 migration Catalog. Sau `down`/`up`, tiến độ bài `lists`, 10 workflow, 10 credential và hash của dữ liệu credential mã hóa giữ nguyên. Lượt import sau dựng lại tạo thêm 0 bản ghi. |
| Hạn mức OTP và token fixture | **PASS.** Một đích nhận tối đa 3 mã, yêu cầu thứ tư trả 429 với `Retry-After`. Xác minh từ phiên khác trả 401. Sau 5 lần nhập sai, mã đúng cũng trả 401 trên challenge đó. Hai test Gateway và một test gia hạn token fixture qua IAM đạt. |
| `SELF-REGISTRATION`, `N8N06-BROWSER`, `PYTHON-LMS` | **PASS.** Edge kiểm tuyển sinh Python trên desktop và mobile, thanh toán mô phỏng, OTP, lịch và quyền hóa đơn, cùng xuất bản học liệu và đồng bộ tiến độ. |
| WF‑05/06/07/10 qua edge sau restart | **PASS.** Chữ ký sai trả 401. Hai callback cùng giao dịch tạo một dòng ledger. Chỗ được chốt, OTP checkout xác minh thành công, bảng thông báo Portal có một dòng. Đơn hết hạn mất QR. Giao dịch đến muộn được đưa vào đối soát. Xem `checkout.json`. |
| WF‑11 qua Compose | **PASS.** 3/3 job và 3 checkpoint. Enrollment/Payment, projection và Portal khớp 1 đăng ký xác nhận, 3.599.999 ₫ nhận, 0 ₫ hoàn. Phát lại event giữ nguyên checkpoint và kết quả. Rebuild cho cùng tổng. Xem `reporting.json`. |
| `REPORTING-SOURCE` | **PASS sau khi chạy lại.** Ca riêng đối chiếu 1 đăng ký, 100.000 ₫ nhận theo chi nhánh, 20.000 ₫ hoàn và 15.000 ₫ chưa gắn chi nhánh. Bốn checkpoint, biên ngày Asia/Saigon, phân quyền chi nhánh, event lặp và rebuild đều khớp. Lần đầu timeout khi tạo định danh fixture. |

`acceptance.json` lưu commit, mốc hoàn thành, trạng thái dọn project và SHA‑256 của receipt gốc theo từng ca. Một lượt incident/replay timeout ở bước đợi WF‑09 hoàn tất trong khi PostgreSQL của harness ghi checkpoint gần 280 giây và n8n báo timeout kết nối DB. Biên bản ghi riêng các lượt của ca này. Dump DB và credential tổng hợp nằm trong thư mục riêng của runner local.

### Tổng duyệt ngày 07/12/2026

Bản `n8n0708-20261206-local2` đã chạy hết luồng đăng ký, thanh toán mô phỏng, OTP và mở bài Python trên Edge. Hai callback cùng giao dịch giữ một dòng ledger. Tổng quan Portal khớp một đơn xác nhận và 3.599.999 ₫ mô phỏng với ba checkpoint.

`WF12-INCIDENT-REPLAY` **PASS** khi chạy riêng sau khi tạm dừng stack demo. WF‑09 chuyển từ `DEAD` sang `DONE` trên cùng job và khóa nghiệp vụ, giữ đúng một chứng từ hoàn 100.000 ₫. Hai lượt quét ghi lần lượt một và không cảnh báo mới. Portal hiển thị `DONE` sau khi tải lại. Runner xác nhận đã dọn project cô lập. [Receipt tổng duyệt](../.local/n8n0708/rehearsal-20261207/acceptance.json)

### Tải 50 học viên

Docker Desktop Engine 29.1.3 và Compose 2.40.3, trên project `sah-n8n0708-local2` sau dựng lại container. Hai lượt liên tiếp dùng 50 tài khoản riêng qua cùng edge và Portal. Mỗi lượt có 150 request cấp OTP, xác minh và mở bài `lists` trả HTTP 200. Biên bản phát hành lưu `load-50-run-1.json` và `load-50-run-2.json`.

| Lượt | Phiên thành công | 429 | 5xx | Lỗi kết nối | p95 phiên | Thời gian toàn lượt | Job n8n |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | **50/50** | **0** | **0** | **0** | **6.357 ms** | 6.455 ms | 0 |
| 2 | **50/50** | **0** | **0** | **0** | **5.246 ms** | 5.367 ms | 0 |

p95 của ba bước cấp OTP, xác minh, mở bài lần lượt là 2.303 / 1.631 / 2.104 ms ở lượt 1 và 2.318 / 1.877 / 1.254 ms ở lượt 2. p95 phiên bao gồm thời gian lấy mã từ mailbox tổng hợp giữa hai đợt request. Số job là chênh lệch bản ghi Bridge trước và sau mỗi lượt. Ca WF‑12 restore chạy trên cùng máy Windows trong thời gian đo.

Ca checkout đo từ lúc Bridge lưu job đến `CLAIM` đầu. Hai job WF‑05 chờ 3.126 và 3.891 ms. WF‑06 chờ 4.045 ms, hai job WF‑07 chờ 4.455 và 633 ms, WF‑10 chờ 4.300 ms. Cả sáu job hoàn tất ở lượt thử đầu. Ba job WF‑11 chờ 4.908, 3.315 và 5.198 ms. Bộ kiểm WF‑10 xác nhận `NOTIFICATION_SOURCE_UNAVAILABLE` vào `RETRY` và `FORBIDDEN` vào `DEAD`.

## Các điều kiện N8N‑07 còn mở

| Mục | Đầu vào cần có để đóng |
| --- | --- |
| C12 / CRM‑5 | Fixture nguồn khách/lead có nhãn, mapping ID và consent/branch/owner được duyệt, quy tắc trùng/hợp nhất và hợp đồng dry‑run/apply/rollback qua CRM. |
| C12 / CS‑8 | Fixture lớp/buổi/phòng/giảng viên, mapping mã cũ sang Catalog/Org và chính sách xử lý xung đột lịch với dữ liệu đã tồn tại. |
| C12 / ENR‑8 | Mapping học viên–lớp–quyền lợi và trạng thái/hiệu lực/số buổi đã học, nguồn đối chiếu, quy tắc rollback hoặc chuyển xử lý thủ công khi quyền lợi đã được sử dụng. |
| C12 / PAY‑8 | Fixture lịch sử do kế toán duyệt, provenance và khóa chống trùng, quy tắc khớp chứng từ/số dư, hợp đồng nhập lịch sử qua Payment. Giao dịch lịch sử cần giữ riêng nguồn và kiểu nghiệp vụ. |
| C09 / erasure ngoài fixture | Policy đã duyệt cho từng service và ngoại lệ giữ chứng từ, danh mục backup có chủ quản và lịch xóa, nguồn danh sách loại trừ độc lập, quy trình phục hồi snapshot trước xác minh, và bằng chứng cho từng task thực tế. |
| Reporting đầy đủ / RP‑1–4 | Định nghĩa và nguồn đã duyệt cho chỉ số lead, tỷ lệ lấp lớp, phản hồi và AI, cùng phạm vi audit tập trung. Ca WF‑11 hiện đối chiếu các chỉ số đăng ký và dòng tiền đã có hợp đồng. |

Seed demo dựng dữ liệu để trình diễn. C12 cần một batch import có duyệt mapping, báo lỗi từng bản ghi, provenance, chống ghi trùng và rollback qua API chủ dữ liệu. Repo hiện có đặc tả workflow và các API vận hành thường ngày. Fixture, policy mapping và hợp đồng import của bốn service còn thiếu. [C12 và tiêu chí N08/U19](product-plan-v3.md#31-c01c12-và-mặc-định-đồ-án)

Erasure demo có chính sách `DEMO-C09-WF12-v1` và sáu task CRM. Enrollment, Payment hoặc backup còn retention giữ `PROCESSING`. Restore của lát cắt này áp dụng lại danh sách loại trừ trước khi mở API. [Policy và phạm vi phục hồi](runbook-wf12.md#xóa-và-ẩn-danh-có-bằng-chứng)

## Các điều kiện N8N‑08 còn mở

Hai VPS cần kiến trúc và quyền vận hành Docker/SSH, DNS trỏ đúng máy và 80/443 cho HTTPS. Bài tải kiểm từ một máy qua Portal. Đo từ client trên VPS, xác nhận HTTPS/cookie, callback được tường lửa và provider cho phép, chạy lại restart và đo tài nguyên trên từng cấu hình đích.

Gửi OTP thật cần Resend với sender đã xác minh. Nhận thanh toán thật cần chủ tài khoản SePay cấp tài khoản và signing secret, rồi đăng ký callback HTTPS. Facebook Messenger và Zalo OA cần tài khoản/app, quyền webhook và tài khoản tester trước khi triển khai adapter. Khóa erasure, backup và retention phải theo owner của môi trường. [Danh sách giá trị máy đích](runbook-trien-khai.md#triển-khai-trên-vps-khi-có-domain) · [Đầu vào kênh](runbook-demo-python.md#staging-facebook-và-zalo)
