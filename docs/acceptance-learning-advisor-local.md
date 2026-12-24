# AI Learning Advisor trên máy local · 17/12/2026

Bổ sung cho [bàn giao](ban-giao-learning-advisor.md) và [đo trước và sau trên môi trường cô lập](acceptance-learning-advisor.md). Bằng chứng của đợt này nằm trong `D:/Imanu/advisor-local-1797523781207`. Không chia sẻ thư mục backup, cấu hình môi trường hoặc log riêng của harness.

## Giai đoạn 1 · Dữ liệu và dịch vụ

Máy GIGABYTE G5 GE, Windows 11 Home, Core i5-12500H (12 nhân, 16 luồng), 32 GB RAM, Intel Iris Xe và RTX 3050 Laptop 4 GB. Docker Desktop có 16 CPU logic và khoảng 15,47 GiB RAM. Hai container Ollama đã có model trong volume. Cả hai báo 100% CPU trong `ollama ps`. Không đổi driver hoặc cấu hình GPU.

| Thành phần | Trước | Sau |
| --- | --- | --- |
| Catalog local | 4 khóa, 5 gói | 24 khóa, 25 gói sau khi nhập 20 khóa học liệu mở với 536 bài |
| Metadata tư vấn | Chưa áp dụng 0005 | 20 bản ghi OER có metadata, chạy lại cập nhật 0 |
| Embedding | Chưa có chỉ mục cho Catalog này | 24 khóa riêng biệt, đủ 24 hash hiện hành, 1024 chiều |
| Khởi động | Lệnh dev có thể pull model | Launcher riêng chỉ kiểm tra danh sách model đã cài qua loopback |

Đã tạo pg_dump dạng custom cho 11 DB, lưu SHA-256, kiểm tra danh sách pg_restore và phục hồi thử Catalog vào PostgreSQL tách biệt. Đối chiếu tổng kiểm toàn bộ 4 dòng khóa và 5 dòng gói cũ khớp sau nâng cấp (`unchanged.txt`). Chỉ áp dụng migration Catalog và dữ liệu công khai cho DB chính. Tạo extension vector bằng postgres ở DB catalog vì role ứng dụng thiếu quyền, không cấp thêm quyền. Lô 16 tài liệu từng quá 60 giây trên CPU. Giảm xuống 3 trong `services/catalog/src/offer-embeddings.ts`. Lần kiểm tra cuối xử lý 3 tài liệu và lần chạy kế tiếp 0 (`small-batch.log`).

### Mở lại

Tại thư mục gốc trên máy này, kiểm tra các cổng trống nếu phiên cũ đã dừng. Dùng bản build hiện có. Dừng phiên chạy ở terminal bằng Ctrl+C. Với phiên chạy nền Windows, kiểm tra đúng PID của `node scripts/start-advisor-local.mjs` và tiến trình con bằng Get-CimInstance Win32_Process trước khi dừng riêng cây đó.

```powershell
docker start space-agent-demo-postgres space-agent-chat-demo-rabbit infra-ollama-1 sah-catalog-search-local-ollama-1
node scripts/start-advisor-local.mjs
```

Mở [Lộ trình](http://localhost:3000/#roadmap). Launcher chạy Portal 3000, Gateway 4000, Catalog 4001, Class Schedule 4004, Conversation 4007. Chỉ khởi động các thành phần cần cho tư vấn. Những luồng cần Identity, Payment, Enrollment, n8n hoặc nhân viên thật không được bật bởi launcher. Không dùng lệnh dev tự tải model. Đặt `CHAT_PROVIDER_DATA_POLICY=blocked`, loại cấu hình Messenger, Zalo, OpenRouter, Resend và SePay trong tiến trình con. Không sửa tệp .env.

Khi cần build lại từ môi trường đã cài dependency, chạy `npm -w @spacex/catalog run build`, tương tự cho class-schedule, conversation, gateway và admin-portal. Dừng phiên sử dụng dist và .next trước khi build. Các bước chuẩn bị DB sau **đã hoàn tất**. Chỉ áp dụng trên bản local có backup, đã kiểm tra DATABASE_URL, không nhập lại bộ OER nếu đã có.

```powershell
Push-Location services/catalog
node --env-file=.env dist/db/migrate.js
# Chỉ chạy lần đầu khi chưa có OER
node --env-file=.env scripts/import-open-courses.mjs
node --env-file=.env scripts/backfill-advisor.mjs
docker exec space-agent-demo-postgres psql -U postgres -d catalog -c "CREATE EXTENSION IF NOT EXISTS vector"
$env:CATALOG_EMBEDDING_URL="http://127.0.0.1:56474"
node --env-file=.env dist/db/index-offers.js
Pop-Location
```

## Giai đoạn 2 · Model local và giới hạn

- `infra-ollama-1` có `qwen3:1.7b` Q4_K_M, khoảng 1,36 GB trên đĩa, cổng 11434. `services/conversation/src/learner.ts` chứa prompt và schema Zod nghiêm ngặt. Dùng 4 luồng, ngữ cảnh 2048, tối đa 64 token sinh, tắt suy nghĩ mở rộng. `local-advisor.ts` gọi tối đa một lần mỗi lượt. Câu hỏi đơn giản qua quy tắc và tra cứu. Với chủ đề dài chưa rõ, model chọn ý định và trích chủ đề. Với lộ trình đã xác định, model chọn hoạt động tự luyện và tiêu chí tự kiểm tra từ danh sách đóng. Học phí, link, trạng thái và thứ tự học do ứng dụng xác thực.
- `sah-catalog-search-local-ollama-1` có `bge-m3:latest` F16, khoảng 1,16 GB, cổng 56474. Catalog kết hợp từ khóa, metadata và pgvector. Lỗi embedding hoặc chờ quá 2,2 giây sẽ dùng từ khóa. Khi Qwen lỗi, trả sai schema hoặc quá 20 giây, hệ thống vẫn trả lời bằng dữ liệu Catalog và quy tắc. Nếu thiếu model ngay khi khởi động, launcher cảnh báo và tắt phần tương ứng cho phiên đó. Khởi động lại sau khi khôi phục Ollama.
- Phí API ngoài cho các lần chạy này là 0. Không tải thêm model, không fine-tune. Máy vẫn dùng điện và tài nguyên CPU, RAM. Cả hai model cài sẵn có thể chạy cùng nhau. Tốc độ giảm khi chạy nhiều tác vụ đồng thời.

## Đo trên máy thật

| Phạm vi | Kết quả và bằng chứng |
| --- | --- |
| Catalog và Conversation, có PostgreSQL riêng | 30/30 và 28/28, xem `db-catalog-test.log` và `final-prompt-test.log`. Đã build và lint hai workspace. |
| Hồi quy workspace | Gateway 2, Class Schedule 7, Identity 16, Portal 39, Payment 5, Enrollment 1, Notification 2 đều đạt ở lượt cuối từng bộ. Các bộ gồm unit, mock và integration. |
| 168 ca tổng hợp, 246 lượt, gọi trực tiếp Advisor với Catalog chính, có BGE và fallback, không gọi Qwen | 168/168, ý định 168/168, trích xuất 142/142, Top 3 đúng 126/126, nhiều lượt 26/26. p50 251 ms, p95 473 ms, xem `hybrid-final`. Không ghi nhận vector riêng cho từng ca. |
| Model thật sau khi làm nóng | `final-models.log` kiểm tra hash, vector, thực thi SQL dùng toán tử khoảng cách và Data Analyst trong 305 ms. Câu tìm Python cho dự án cá nhân ban đầu bị gán career. Sau khi đổi ví dụ trong prompt, Qwen trả search và Python trong 1,23 giây. Hai lượt AI Engineer mất 5,98 và 4,01 giây, kiểm tra cả tiền, thời gian, thứ tự và hoạt động tự luyện. |
| Edge qua Playwright | Desktop 1440×960, mobile 390×844, tablet 820×1050. Chọn AI Engineer, chặng 2, chỉnh câu, không gửi tự động, giữ hội thoại sau khi đóng mở, gửi 2 lượt, đổi kỹ năng và giờ học, mở đúng Đại số tuyến tính. Xem `final-browser.log`, 6 ảnh trong `final-ui`. Thu hồi các phiên kiểm thử. |
| Tổng số request model thật trong cửa sổ kiểm tra cuối 16:40:51–16:42:30 UTC | 9 POST chat (3 kiểm tra trực tiếp và 6 lượt browser), 10 POST embed gồm làm nóng. Cả 19 đều trả HTTP 200. Độ trễ chat riêng trong browser từ 4,96 đến 9,37 giây. Xem hai tệp `*-metrics.txt`. Không tính kiểm tra danh sách, tải model vào RAM, lập chỉ mục hoặc các lần chạy thử trước. |
| Mô phỏng lỗi | `startup-test.mjs` giả lập cả hai, từng model và không có model khi khởi động. `outage.mjs` dùng PostgreSQL thật, chặn HTTP model bằng mock, vẫn có 3 khóa đúng theo metadata. Khi giả lập mất cả Catalog, không trả khóa hoặc giá và có hướng dẫn gặp nhân viên. |

Ví dụ từ kiểm tra thật trong `final-models.log`

> Em là sinh viên năm 2, chưa biết lập trình, muốn làm AI Engineer, mỗi ngày có thể học 2 tiếng và ngân sách khoảng 3 triệu.

Bot đưa ra thứ tự Lập trình Python → Đại số tuyến tính → Nhập môn AI với Python, 14 giờ/tuần, trần 3 triệu. Các học liệu mở chưa mở đăng ký, thiếu học phí thương mại và thời lượng để tính tổng hoặc cam kết tiến độ.

> Mình biết Python rồi, giờ chỉ học được 5 giờ mỗi tuần.

Giữ AI Engineer và trần 3 triệu. Điều chỉnh thành Đại số tuyến tính → Nhập môn AI với Python → Học sâu. Gợi ý tự luyện và tự kiểm tra tách riêng. Hồ sơ vẫn ghi nhận thiếu nền tảng lập trình từ câu đầu, vì chưa xác minh mức thành thạo.

### Chạy kiểm tra từ thư mục gốc trong terminal thứ hai

```powershell
$d="D:/Imanu/advisor-check-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
New-Item -ItemType Directory -Path $d
node scripts/check-advisor-local.mjs
node scripts/advisor-browser.mjs "$d/ui" --local
$env:ADVISOR_LOCAL_CATALOG="1"
node --env-file=services/conversation/.env scripts/eval-advisor.mjs $d
Remove-Item Env:ADVISOR_LOCAL_CATALOG
node scripts/test-n8n06.mjs --case=PYTHON-LMS
```

Dùng cấu hình máy này với Docker Desktop và image đã có. Chạy tuần tự, giữ nguyên mã nguồn trong lúc PYTHON-LMS ghi và đối chiếu hash. Các kiểm thử DB workspace dùng CATALOG_TEST_DATABASE_URL và MESSENGER_TEST_DATABASE_URL trỏ đến DB test riêng, không đặt chúng thành URL dữ liệu chính. Xem thêm [quy trình cô lập](acceptance-learning-advisor.md). Hai script mô phỏng đặt trong thư mục bằng chứng, chạy bằng node từ thư mục gốc.

### Giới hạn và hướng tiếp theo

Bộ 168 ca là hồi quy đã dùng để sửa lỗi. Baseline trước nâng cấp trên seed riêng đạt Top 3 ở 47/126 và nhiều lượt 0/26. Khác biệt về dữ liệu, đường gọi và tải máy không cho phép quy toàn bộ cải thiện cho BGE hoặc Qwen. Trong lần chạy đồng thời trước, có hai request Qwen chạm giới hạn 20 giây, UI vẫn có câu trả lời dự phòng. Thử riêng sáu truy vấn vector (`vector-probe.txt`) cho thấy “kỹ thuật dự đoán bằng dữ liệu” chưa có kết quả, “xây dựng trang mạng” trả khóa web ở vị trí thứ ba. Nên bổ sung từ đồng nghĩa được rà soát ở Catalog, đo trên bộ mù và theo dõi độ trễ dưới tải trước khi cân nhắc fine-tuning. Chưa có căn cứ để huấn luyện hoặc mua API.

Tệp liên quan trong đợt này gồm `services/catalog/src/offer-embeddings.ts`, `services/conversation/src/{learner,local-advisor,learning-advisor.test}.ts`, `scripts/{start-advisor-local,check-advisor-local,advisor-browser,eval-advisor,self-registration-browser}.mjs` và hai tài liệu bàn giao, nghiệm thu local. Thay đổi trong kiểm thử đăng ký chỉ cập nhật đường đi qua nút Xem khóa học và Xem danh mục. Không chỉnh nghiệp vụ đăng ký, thanh toán, OTP, LMS, n8n hay phân quyền trong đợt này.

### Hồi quy đăng ký và LMS trong Docker riêng

`node scripts/test-n8n06.mjs --case=PYTHON-LMS` kết thúc với mã 0, xem `lms3.log` và thư mục riêng `.local/automation/space-agent-n8n06-acceptance-b96744e9d12c`. Edge đã đi qua đăng ký, thanh toán mô phỏng, phát lại callback, OTP, lớp đầy, cách ly tài khoản, bài nháp bị chặn, tiến độ và mở lại ở trình duyệt thứ hai. DB và n8n local thật, học viên, giao dịch, mã xác thực và kênh gửi đều thuộc môi trường tổng hợp. Chưa kiểm tra cổng thanh toán hoặc gửi email thật. Lượt đầu dừng ở selector cũ, lượt thứ hai bị loại do sửa launcher giữa lúc chạy. Lượt cuối qua cả kiểm tra hash mã nguồn. Kiểm tra lại SHA-256 của 11 bản sao lưu đều khớp.

Việc giao Antigravity soạn ca đổi ngân sách và phủ định ở đợt trước được ghi trong báo cáo cô lập. Đã loại nội dung sai lĩnh vực và dùng ca học tập tự kiểm chứng. Đợt local này không gọi thêm dịch vụ AI ngoài máy.
