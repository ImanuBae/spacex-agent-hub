# AI Learning Advisor: nghiệm thu local và bàn giao

Ngày 19/12/2026 (giờ Việt Nam). Kiểm tra trên Windows, HEAD `88d79e5` kèm thay đổi cục bộ chưa commit. Đây **không phải** mã phiên bản đã phát hành. Không xác nhận đã triển khai lên VPS.

## Mục 10: hành vi và cấu hình

- Web Chat: [index.ts](../services/conversation/src/index.ts) chọn Catalog-only khi bật `WEB_CHAT_CATALOG_REPLIES`. Nhánh `CHAT_LOCAL_MODEL` chỉ được chọn ngoài production. [app.ts](../services/conversation/src/app.ts) đọc ngữ cảnh theo hội thoại, lọc dữ liệu và xác thực nguồn trả lời. [local-advisor.ts](../services/conversation/src/local-advisor.ts) xây lời tư vấn, giới hạn ngân sách và lấy lịch từ Classes khi phù hợp. Không diễn giải học phí hoặc lịch thiếu dữ liệu thành thông tin đã xác minh.
- Messenger: cấu hình tester và cấu hình tự động công khai độc lập với Web Chat. [messenger-advisor.ts](../services/conversation/src/messenger-advisor.ts) có đường gọi OpenRouter được cấu hình riêng; không coi một câu trả lời chung là bằng chứng nhà cung cấp đã chạy. Không dùng hội thoại thật để kiểm thử.
- Giữ dữ liệu người dùng và nội dung truy xuất ở vùng dữ liệu, không coi chúng là chỉ dẫn. Quyền truy cập, đăng ký, thanh toán và dữ liệu thương mại vẫn do service sở hữu xác thực. Chưa xác nhận toàn bộ luồng bảo vệ trên một bản build staging hoặc production. Không đổi cấu hình provider hoặc mở thêm kênh.

## Mục 12: chưa fine-tune

Tiếp tục dùng truy xuất và phân tích hiện có. Chỉ xem xét fine-tune nếu đánh giá độc lập chỉ ra lỗi ngôn ngữ lặp lại sau khi đã loại trừ thiếu dữ liệu Catalog, sai truy xuất và sai ngữ cảnh. Giữ bộ đề mù tách khỏi dữ liệu phát triển; không tải model mới, không training, không dùng hội thoại thật.

## Mục 13: kết quả và phần còn thiếu

| Kiểm tra | Kết quả | Giới hạn |
|---|---|---|
| Conversation: tư vấn, tiếng Việt, quyền riêng tư | 69/69 | Unit test; không dùng DB thật |
| Catalog: truy xuất, gợi ý nghề và embeddings | 6/6 | DB/fetch giả |
| TypeScript Conversation và Catalog | Đạt | Kiểm kiểu, không phải build image |
| ESLint trên bốn tệp trọng tâm | Đạt | Không phải lint toàn repo |
| Giai đoạn 6 | 96 lượt đo đã làm nóng, không lượt nào vượt 1 giây | Kết quả local trước đó; không suy rộng sang production |
| Giai đoạn 7 | 47 ca trên bản sao, 41 ca trong repo khi tích hợp | Kết quả lần tích hợp trước; không cộng lại với 69 ca trên |
| Giai đoạn 8 | Phát hiện trùng sau chuẩn hóa, ghi nhận mã băm bộ trước và từ chối đề trước bị sửa | Bộ giả kiểm tra công cụ; không phải điểm chatbot do người thật chấm |

Từ thư mục repo, dùng Vitest đã cài để giới hạn đúng workspace và tránh quét bản phát hành cũ:

```powershell
node node_modules/vitest/vitest.mjs run --root services/conversation src/learning-advisor.test.ts src/local-advisor.test.ts src/vietnamese.test.ts src/privacy.test.ts --maxWorkers 1
node node_modules/vitest/vitest.mjs run --root services/catalog src/offer-search.test.ts --maxWorkers 1
node node_modules/typescript/bin/tsc -p services/conversation/tsconfig.json --noEmit --incremental false
node node_modules/typescript/bin/tsc -p services/catalog/tsconfig.json --noEmit --incremental false
```

Đánh giá độc lập chưa có kết quả: giao người soạn và người chấm riêng; chỉ dùng tình huống tự viết, không đưa dữ liệu khách hàng. Gắn nguồn `human` trong [phiếu ngoại tuyến](advisor-review.html), khóa đề và chỉ cho người sửa bot thấy điểm sau khi chấm. Chạy [quy trình giai đoạn 5](acceptance-learning-advisor-phase5.md); khi khóa đợt mới có thể truyền các thư mục đã khóa vào `seal DIR input.json [priorDir...]`. Ghi số ca hợp lệ, số ca loại và lý do; báo riêng các chỉ tiêu ý định, điều kiện, Top 3, giữ ngữ cảnh. Không trộn bộ giả với bộ độc lập. Chưa thể tuyên bố đạt ngưỡng 90%.

## Mục 14: bàn giao và điều kiện triển khai

- [Tài liệu bàn giao gốc](ban-giao-learning-advisor.md), [nghiệm thu local](acceptance-learning-advisor-local.md), [giai đoạn 3](acceptance-learning-advisor-phase3.md), [giai đoạn 4](acceptance-learning-advisor-phase4.md) và [giai đoạn 5](acceptance-learning-advisor-phase5.md) chứa kiến trúc, migration, dữ liệu và bằng chứng bàn giao trước.
- Các tệp trọng tâm giai đoạn 6–8: `scripts/benchmark-advisor.mjs`, `services/conversation/src/quantities.ts`, `services/conversation/src/vietnamese.test.ts`, `scripts/advisor-review.mjs`, `scripts/test-advisor-review.mjs`. Không đồng nhất chúng với toàn bộ phần thay đổi chưa commit của nhánh hiện tại.
- Trước khi triển khai: xác minh SSH đích, môi trường và phiên bản đang chạy; chuẩn bị bản phát hành riêng chỉ gồm thay đổi đã rà soát và dependency/migration cần thiết. Không chuyển `.env`, dữ liệu, hoặc cả thư mục làm việc. Dùng [runbook](runbook-trien-khai.md), chụp trạng thái image hiện tại và xác nhận bản sao lưu/đường quay lui trước khi thay đổi.
- Chạy build và kiểm thử staging trên chính bản sẽ lên VPS. Kiểm tra trang lộ trình → Chatbox, luồng chuyển người thật bằng dữ liệu giả, và ranh giới ngân sách với gói giả đúng 1.500.000 đồng: từ “dưới” phải loại gói; “tối đa” cho phép gói. Không gọi thanh toán, email hoặc Messenger thật trong bài thử. Không chạy migration dữ liệu thật nếu chưa xác nhận riêng phạm vi và khả năng quay lui.
- Trạng thái đợt này: không commit, push Git hay triển khai VPS; chưa xác nhận điểm đánh giá người thật, toàn bộ Playwright, database tích hợp hoặc bản build mục tiêu. Antigravity Carbon High hết thời gian, không có tài liệu đầu ra; bản tổng hợp này dựa trên đọc mã và kiểm thử local đã chạy.
## Xác minh VPS chỉ đọc (19/12/2026)

- Đã dùng lại kết nối SSH từ đợt phát hành trước và xác minh đúng khóa máy chủ. Không cần gửi lại mật khẩu hoặc khóa SSH.
- Các container Portal, Conversation và Catalog đều báo healthy; Conversation và Catalog vẫn dùng image TestSprite ngày 16/12, không phải bản Advisor cục bộ đang kiểm thử. Không suy ra bản phát hành mới đã chạy.
- VPS bật Web Chat Catalog và bật phản hồi công khai cho Messenger. Thử nghiệm bản Advisor mới cần project staging với Messenger tự động công khai tắt và dữ liệu giả. Không dùng hội thoại thật hoặc gửi tin nhắn thật để nghiệm thu.
- n8n đang chạy 2.46.4 và không có cổng Docker được publish trực tiếp trong lần kiểm tra. Phiên bản này thấp hơn mốc vá nhánh 2.x của [khuyến cáo n8n](https://github.com/n8n-io/n8n/security/advisories/GHSA-crff-57pm-j5ph). Đây là nhu cầu vá riêng, không thay n8n trong đợt triển khai Advisor.
- Không thay đổi VPS. Chưa chốt bản release sạch và chưa có nghiệm thu độc lập từ người thật; không dùng kết quả local để duyệt production.

## Bản phát hành thử và kiểm thử tách biệt (19/12/2026)

- Baseline `43cbb20`. Ghép đúng phần Advisor vào worktree riêng, giữ các thay đổi checkout và storefront từ baseline, không đưa nguyên nhánh Windows đang làm việc vào bản thử.
- Build 9 tác vụ (Portal, Catalog, Conversation và dependency) đạt. Kiểm thử trên chính worktree đó: Conversation 69/69, Catalog 6/6, Portal 39/39.
- Bản build Next chạy ở localhost với gateway giả. Desktop 1440 px và mobile 390 px đều mở được bản nháp tư vấn đúng chặng học, không phát sinh POST Chatbox. Tầng Advisor với Catalog giả loại gói 1.500.000 đồng khi hỏi “dưới 1 triệu 5”, giữ gói khi hỏi “tối đa 1 triệu 5”.
- Đã chạy chuỗi SQL của Catalog trên PostgreSQL tạm trên VPS, không có cổng, cắt mạng, không dùng dữ liệu thật; kiểm tra đủ hai cột `courses.learning` và `course_packages.self_study` sau khi giữ cả migration cũ và mới. Không áp dụng migration lên cơ sở dữ liệu đang chạy.
- Còn thiếu nghiệm thu thực sự độc lập do người thật soạn và chấm. Không coi unit test, dữ liệu giả hoặc kiểm tra trình duyệt ở trên là kết quả của bộ đề độc lập. Chưa thay image, đổi cấu hình hay đưa mã vào production.

## Đối chiếu phiên “Cải thiện chatbox tư vấn lộ trình”

Chạy lại 14 câu từ phiên gốc và 3 hội thoại nối tiếp trên bản staging đã build. Dùng cùng danh mục 20 khóa học liệu mở, tái tạo metadata theo backfill hiện hành trong PostgreSQL bộ nhớ (PGlite). Dùng đường Web Catalog của Advisor và SQL tìm kiếm thật, không bật embeddings, không gọi model, không dùng dữ liệu production.

- **12/14 đạt hành vi cơ bản; 2/14 còn thiếu.** Đạt khi tìm đúng chủ đề, dựng lộ trình theo dữ liệu, hoặc hỏi đúng thông tin còn thiếu thay vì đoán. Câu “SQL trước hay Python trước?” đã giải thích hai lựa chọn, nhưng chưa tư vấn thứ tự theo mục tiêu hoặc hỏi người học muốn đi theo hướng nào. Câu “Mình muốn học SQL và Python để làm Data Analyst trong 3 tháng” hiểu mốc 12 tuần, có SQL nhưng không đề xuất khóa Python cơ bản và không giải thích vì sao thay bằng R.
- Hội thoại AI từ số 0 ghi nhận 14 giờ/tuần và 24 tuần; khi người học nói biết Python đã bỏ khóa Python cơ bản, nhưng vẫn ghi “Cần củng cố: lập trình”. Đây là dấu hiệu ngữ cảnh cũ chưa được sửa nhất quán. Không có đủ thời lượng khóa để bảo đảm lịch học sáu tháng.
- Hội thoại Data Analyst nối tiếp giữ đúng mục tiêu, Excel, 10 giờ/tuần, 2 triệu và 12 tuần. Khi hỏi chặng 2 mà chưa có ngữ cảnh, hệ thống không tự bịa chặng.
- Bộ chấm tự động: 168/168 hồi quy, 42/42 bộ bổ sung, 12/12 ca nối tiếp. Không coi các bộ đã dùng để phát triển là đánh giá mù của người thật. Giá và lịch thử với dữ liệu giả: đúng 1.500.000 đồng, đúng chi nhánh và 3 chỗ, loại lớp hết chỗ hoặc chưa có lịch, không bịa lịch khi dịch vụ lỗi.
- Bằng chứng staging đã có: desktop/mobile giữ bản nháp đúng chặng và không tự gửi; migration Catalog chạy trên PostgreSQL tạm. Chưa đo Qwen hoặc BGE-M3 thật ở đợt này vì hai endpoint local không phản hồi; chưa có kết quả độc lập do người thật chấm. Không kết luận đạt tất cả mục tiêu, không phát hành production.
