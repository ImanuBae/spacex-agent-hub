# AI Learning Advisor · bàn giao local 17/12/2026

## Chọn đúng luồng chạy

Trước thay đổi, worker web đọc bốn câu khách gần nhất. Khi bật `WEB_CHAT_CATALOG_REPLIES=true`, nhánh Catalog chỉ dùng câu cuối. Nhánh Ollama dùng tối đa 40 khóa bán được, yêu cầu model chọn một số. Messenger cũng chỉ tra câu mới nhất, có nhánh hỏi lại bằng OpenRouter. Người học dễ mất mục tiêu khi trả lời thêm ngân sách hoặc thời gian.

Sau thay đổi, cả hai worker dùng `advise`. Conversation đọc tối đa 48 bản ghi trong 8 giờ theo ID và phiên bản hội thoại, chỉ lấy câu đến và nguồn AI đã giao. Mỗi lượt dựng lại hồ sơ từ câu đã che thông tin, tối đa 2.000 ký tự/câu. Không có bộ nhớ toàn cục hay liên kết tài khoản. Phiên web vẫn có hạn 8 giờ. Cửa sổ này giới hạn việc dùng lại dữ liệu, không thay thế chính sách lưu và xóa tin gốc. Trước khi lưu phản hồi, worker kiểm tra lại phiên, phiên bản, mode, owner và trạng thái xóa. Messenger giữ cửa sổ 24 giờ và cơ chế chống gửi trùng. Chỉ lượt mới nhất có thể được gửi sau khi trạng thái thay đổi.

| Đường chạy | Cấu hình và nơi kiểm tra |
| --- | --- |
| Web theo Catalog | `services/conversation/src/index.ts` ưu tiên `WEB_CHAT_CATALOG_REPLIES=true` cùng `CATALOG_URL`, `PORTAL_ORIGIN`, `CLASS_URL` và `CHAT_BRANCH_ID`. Không gọi LLM. |
| Web phát triển | Nếu cờ trên tắt và ngoài production, `CHAT_LOCAL_MODEL` có thể bật Ollama loopback. `scripts/dev.mjs` đặt `qwen3:1.7b` và có thể pull, không dùng lệnh này cho nghiệm thu. Prompt, ví dụ và Zod ở `learner.ts`, tối đa một lượt Qwen trong 20 giây. Với câu dài chưa rõ, chỉ chấp nhận chủ đề trích từ tối đa 600 ký tự đầu. Lộ trình thông thường có gợi ý theo kỹ năng và quỹ thời gian. Khi học viên yêu cầu bài tập, model chọn cách tự luyện và tự kiểm tra từ tập giá trị đóng. Xem [đo giai đoạn 3](acceptance-learning-advisor-phase3.md). |
| Messenger | Tester giới hạn theo ID. Chế độ công khai dùng `MESSENGER_PUBLIC_AUTO_REPLY` và cấu hình hiện có. `messenger-advisor.ts` dùng `nvidia/nemotron-3.5-lightning:free` với trần giá 0 cho nhánh làm rõ, chỉ dùng quyết định handoff hoặc câu hỏi do server viết. Không chuyển provider. |
| Worker tự động hóa | `workflows/n8n/wf-03.json` là export inactive, có bước Intent và Conversation. Không chỉnh WF-01–03, không bật workflow hoặc nới `CHAT_PROVIDER_DATA_POLICY`. Khi không có localAI, nhánh provider trong app vẫn giới hạn test synthetic. |
| Semantic search | `CATALOG_EMBEDDING_URL` chỉ nhận loopback HTTP. `bge-m3:latest` 1024 chiều. Không có index hoặc lỗi model thì dùng từ khóa. |

Container Conversation cũ kiểm tra được ở local chạy production, không thấy các cờ bật Web Catalog, Messenger công khai hay local model trong nhóm biến đã kiểm tra. Không có bằng chứng container đó đang chạy bản nâng cấp. Các lần nghiệm thu dưới đây dùng build từ working tree qua harness riêng.

## Dữ liệu tư vấn

Chạy migration Catalog trước khi khởi động bản mới. Migration 0005 thêm `courses.learning` JSONB nullable. Chạy `node scripts/backfill-advisor.mjs` từ services/catalog với DATABASE_URL đúng DB đích sau khi nhập OER. Script kiểm tra mã, tên và mục tiêu gốc, chỉ cập nhật khi learning còn NULL hoặc khớp toàn bộ JSONB do bản đầu sinh ra. Lần sau giữ nguyên cả dữ liệu quản trị viên đã đặt thành {}. Script in danh sách cần rà soát. Không nhập nội dung bài, đáp án, tài liệu hay dữ liệu học viên.

Trong Quản lý khóa học, mở **Dữ liệu tư vấn công khai (JSON)**. Ví dụ cấu trúc cho một khóa giả định

```json
{"tracks":[{"name":"Báo cáo dữ liệu","order":2}],"aliases":["báo cáo"],"skills":["Trực quan hóa"],"requires":["Truy vấn"],"prerequisites":["MA-KHOA-THAT"],"related":[],"audience":["Người đã học SQL"],"language":"Tiếng Việt"}
```

Thay mã minh họa bằng mã khóa đang có. `tracks` là thứ tự gợi ý, `prerequisites` là mã khóa bắt buộc, `requires` là kỹ năng cần có. Chỉ khai báo `hours` khi có căn cứ. Lĩnh vực, tên, mục tiêu, cấp độ, hình thức, trạng thái, giá và chi nhánh lấy từ trường nghiệp vụ hiện có. Đổi mã khóa cần rà soát các tham chiếu. Không có kiểm tra đồ thị khi lưu, planner chặn chu trình và khóa phụ thuộc thiếu khi lập kế hoạch. Khai báo aliases cho cách gọi tắt. Khóa không có tracks vẫn có thể tìm qua tiêu đề, field, mô tả và mục tiêu.

Catalog lọc gói có hiệu lực theo chi nhánh, hình thức và ngân sách, chọn một gói cho mỗi khóa. Tìm kiếm trên danh mục trước khi giới hạn kết quả. Mặc định trả 3, Advisor lấy 48 ứng viên mỗi chủ đề, tối đa 4 chủ đề, tìm bổ sung tiên quyết tối đa 4 lượt, mỗi lượt 24 mã. Ưu tiên từ khóa, tiêu đề, metadata, lĩnh vực và tín hiệu vector nếu có. Index nền cập nhật theo hash tài liệu và model, bỏ qua vector cũ. Chỉ khi đã có pgvector và BGE-M3 được cho phép trên máy mới chạy `npm -w @spacex/catalog run db:index:offers`. Không có bước tải model trong harness.

Planner duyệt tiên quyết trước, loại kỹ năng đã biết và từ chối, cộng giá gói bán được theo đường học, kiểm tra giờ nếu được khai báo. Các lựa chọn so sánh là phương án thay thế. Thời hạn tháng quy đổi xấp xỉ 4 tuần/tháng, giờ mỗi ngày nhân 7. Học liệu mở không được tính như học phí 0 đồng. Không suy số giờ từ số bài. Website dựng thẻ từ nguồn có kiểu, dùng đường dẫn theo UUID. Messenger giữ văn bản. Câu hỏi từ landing là bản nháp, chỉ gửi sau thao tác của khách, đối chiếu tên hướng, thứ tự và tên khóa tại server.

## Chạy lại trên database trống dành riêng cho test

Từ thư mục gốc với dependencies và workspace dùng chung đã build. Các cổng 55839, 45836–45839 phải còn trống. Dùng image có sẵn, không gắn volume của dự án. Có thể thay container bằng PostgreSQL riêng trên loopback có hai DB postgres và chat. Tránh chạy seed hoặc test vào DB thật.

```powershell
$out = "D:/Imanu/advisor-" + (Get-Date -Format yyyyMMdd-HHmmss)
New-Item -ItemType Directory -Path $out
$name = "advisor-" + (Get-Date -Format yyyyMMddHHmmss)
docker run --pull never -d --name $name --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:55839:5432 pgvector/pgvector:pg17
do { Start-Sleep 1; docker exec $name pg_isready -U postgres } until ($LASTEXITCODE -eq 0)
docker exec $name createdb -U postgres chat
$env:CATALOG_TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:55839/postgres"
$env:MESSENGER_TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:55839/chat"
$env:GATEWAY_URL="http://127.0.0.1:45838"
$env:PORTAL_ORIGIN="http://127.0.0.1:45839"
npm -w @spacex/contracts run build
$env:DATABASE_URL=$env:CATALOG_TEST_DATABASE_URL
Push-Location services/catalog
../../node_modules/.bin/tsx src/db/migrate.ts
../../node_modules/.bin/tsx src/db/seed.ts
node scripts/import-open-courses.mjs
node scripts/backfill-advisor.mjs
node scripts/backfill-advisor.mjs
Pop-Location
$env:DATABASE_URL=$env:MESSENGER_TEST_DATABASE_URL
Push-Location services/conversation
../../node_modules/.bin/tsx src/migrate.ts
Pop-Location
$env:DATABASE_URL=$env:CATALOG_TEST_DATABASE_URL
foreach ($w in "contracts","catalog","conversation","admin-portal") {
  foreach ($s in "build","typecheck","lint","test") {
    npm -w "@spacex/$w" run $s
    if ($LASTEXITCODE -ne 0) { throw "$w $s" }
  }
}
$api=Start-Process node -ArgumentList "scripts/advisor-local.mjs" -PassThru -WindowStyle Hidden
$web=Start-Process node -WorkingDirectory apps/admin-portal -ArgumentList "../../node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","45839" -PassThru -WindowStyle Hidden
Start-Sleep 6
node scripts/advisor-sessions.mjs
node scripts/eval-advisor.mjs $out
node scripts/advisor-browser.mjs "$out/screens"
```

Mở http://127.0.0.1:45839/#roadmap để kiểm tra. Harness nối Next với Catalog và Conversation qua proxy test, không kết nối RabbitMQ, CRM, Meta hoặc provider. Lịch lớp không được cấp trong harness. Sau khi xem xong, dừng đúng hai tiến trình bằng `Stop-Process -Id $api.Id,$web.Id`. Nếu dùng container tạm thì `docker stop $name` kết thúc database trong tmpfs. Không dùng thông tin xác thực trust ngoài môi trường test cô lập.

Xem [báo cáo nghiệm thu](acceptance-learning-advisor.md) để biết phạm vi, giới hạn và bằng chứng.

Xem [giai đoạn 4 về hội thoại và hướng nghiệp](acceptance-learning-advisor-phase4.md) để chạy bộ mù, kiểm tra so sánh nghề và xem kết quả trên Edge.

Giai đoạn 5 có [phiếu soạn và chấm ngoại tuyến](advisor-review.html) cùng [quy trình khóa đề, chạy bot và tổng hợp điểm](acceptance-learning-advisor-phase5.md).
