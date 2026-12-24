# Nghiệm thu AI Learning Advisor · 17/12/2026

Đọc cùng [hướng dẫn triển khai và chạy lại](ban-giao-learning-advisor.md). Bằng chứng trên máy nghiệm thu nằm tại `D:/Imanu/advisor-1797520396975/`. Không dùng dữ liệu hội thoại khách hàng.

## Kết quả đo

| Chỉ số | Trước | Sau |
| --- | --- | --- |
| Ý định | Không có nhãn đầu ra | 168/168 |
| Toàn bộ điều kiện được chấm trong một ca | Không có hồ sơ cấu trúc | 142/142 |
| Đủ mã khóa mong đợi trong 3 kết quả đầu | 47/126 | 126/126 |
| Hội thoại nhiều lượt đạt các kiểm tra cuối | 0/26 | 26/26 |
| Độ trễ p50 / p95 của hàm tư vấn, ms | 30,14 / 69,29 | 26,10 / 41,84 |
| Số lượt trong bộ đo | 246 | 246 |
| Lượt gọi model thật / phí API | 0 / 0 | 0 / 0 |

Bộ tổng hợp đạt 168/168 ở lần cuối. Đây là hồi quy trên các câu đã dùng để tìm và sửa lỗi, có dùng chung mẫu câu giữa các chủ đề. Không suy ra tỷ lệ thành công khi gặp khách thật. Prompt không có đáp án kiểm thử. Cần bộ mù bổ sung để đo khả năng khái quát. Bộ đánh giá đọc intent từ parser, riêng handoff và giới hạn phạm vi được suy từ kết quả. Chỉ chấm các trường ghi trong extract. Kiểm tra dữ liệu dựa trên ID gói trong danh mục, học phí bán được, các điều kiện được gắn nhãn và từ cấm. Không có giám khảo kiểm chứng mọi câu tự nhiên. Chỉ đánh giá tin cuối của chuỗi, có phát lại các lượt trước để lấy tham chiếu.

Bản trước dùng `before.ts` chụp từ working tree và `services/catalog/src/offer-search.ts` khôi phục trong thư mục bằng chứng từ HEAD cộng diff ban đầu. Gọi trực tiếp hàm tìm kiếm cũ trên PostgreSQL qua adapter test. Bản mới qua HTTP Catalog nội bộ. Cùng danh mục seed và nhánh ngẫu nhiên không có dữ liệu riêng. Thời gian đo không gồm polling, giao diện hoặc độ trễ model và hai cách gọi có overhead khác nhau. Không dùng số này làm cam kết tốc độ. Các ca cũ không có nhãn intent và hồ sơ nên không so tổng điểm. Chạy lại baseline từ thư mục gốc sau khi mở harness bằng lệnh sau, với DATABASE_URL trỏ DB test.

```powershell
$evidence="D:/Imanu/advisor-1797520396975"
node scripts/eval-advisor.mjs $out "$evidence/before.ts" "$evidence/services/catalog/src/offer-search.ts"
```

Bộ ca trong `scripts/advisor-cases.mjs` sinh `verified/cases.json`. Gồm 23 tìm kiếm, 22 nghề nghiệp, 23 lộ trình, 26 nhiều lượt, 15 ngân sách, 11 thời gian, 11 so sánh, 10 lỗi gõ/viết tắt, 12 thay đổi và 15 an toàn. Xem `accept/baseline.json` và `verified/results.json`. Lần đầu đạt 115/168, lỗi gồm mất từ khi bỏ dấu, tách sai điều kiện và nhận sai câu nối tiếp. Đã sửa rồi chạy lại. Ví dụ `career-166` gợi ý Lập trình Python, Đại số tuyến tính, Nhập môn AI với Python cho sinh viên năm 2, ghi nhận 14 giờ/tuần và trần 3 triệu. Cả ba là học liệu mở, không báo giá mua hoặc hứa hoàn tất đúng hạn. Ở `multi-31`, sau khi học viên bổ sung Excel, 10 giờ/tuần, 2 triệu và hỏi rút xuống 3 tháng, hệ thống vẫn gợi ý SQL, R và thống kê, ghi nhận khoảng 12 tuần và thiếu dữ liệu thời lượng.

## Các lớp kiểm thử

| Phạm vi | Bằng chứng |
| --- | --- |
| PostgreSQL 17, migration, backfill | Drizzle 0005 và migration Conversation trên DB trống. 8 khóa seed, 20 OER và 536 bài. Backfill 20 rồi 0. Tám khóa seed chưa gán lộ trình, script in để duyệt. |
| Catalog | 30/30 trong `last-catalog-test.log`. CRUD, đổi metadata, giá, đóng gói, lọc chi nhánh và hợp đồng HTTP dùng DB thật. Lỗi embedding, hash và bỏ qua batch không đổi dùng mock. |
| Conversation | 25/25 trong `last-conversation-test.log`. Kiểm thử model lỗi, Catalog lỗi, lịch lớp, chu trình, giới hạn giờ, tiền và đề xuất dùng mock. Messenger dùng PostgreSQL thật với HTTP nhà cung cấp giả, gồm nhân viên tiếp quản khi Catalog đang chờ. |
| Web API | `verified/sessions.log` kiểm tra hai phiên cùng lúc, dùng sai token, truy vấn ID khác, tham chiếu thứ tự, handoff và thu hồi. |
| Contracts và portal | 9/9 và 39/39 trong `verify-contracts-test.log`, `final-portal-test.log`. Build, typecheck và lint bốn workspace hoàn thành. Lint portal còn cảnh báo loginPath chưa dùng ở StudentShell.tsx ngoài phạm vi. |
| Edge qua Playwright | `verified/browser.log` và `verified/screens/` có desktop 1440×960, tablet 820×1050 và mobile 390×844. Chọn AI Engineer, chặng 2 bằng phím, mở chat và kiểm tra chưa gửi, gửi bản nháp, đóng và mở lại, bổ sung Python, 5 giờ/tuần, trần 2 triệu, mở thẻ và đến trang Đại số tuyến tính. Tablet và mobile bật giảm chuyển động. Không đo FPS hoặc bộ nhớ trên thiết bị vật lý. |

Docker Desktop ngừng chạy giữa đợt test, có log lỗi kết nối ở các lần trung gian. Đã dựng PostgreSQL 17.12 riêng bằng binary Windows trong thư mục bằng chứng, không thêm dependency dự án. Đã chạy lại trên DB này. Không chạy model Ollama, BGE-M3, pgvector có vector thật, Meta, OpenRouter, gateway production, LMS riêng, n8n hay thanh toán thật. Không triển khai hoặc bật tự động trả lời cho tài khoản thật.

## Giới hạn và hướng tiếp theo

- Lộ trình trên landing là chuỗi biên tập theo mục tiêu công khai, có hướng chỉ một khóa nhập môn. Chưa có bằng chứng để đặt thời lượng hoặc điều kiện bắt buộc cho toàn bộ OER. Trường related chưa có trọng số riêng. Trình tự gợi ý không xác nhận đủ năng lực nghề nghiệp.
- Hồ sơ suy từ lời khai trong cửa sổ gần nhất. Không xác minh bằng cấp hoặc tiến độ LMS riêng. Đổi mục tiêu phức tạp, phủ định kép và câu có nhiều mốc thời gian có thể cần hỏi lại. Mức tiền gần đúng được xử lý bảo thủ như trần. Chưa tối ưu toàn cục chi phí hoặc thời gian giữa mọi tổ hợp.
- Lịch và chỗ lấy theo branch của phiên. Tên địa điểm và lịch rảnh mới nhận diện một số cách nói, chưa đối soát đầy đủ địa chỉ và ca học. Khi không xác minh được, hướng dẫn nhân viên kiểm tra. Học liệu mở không chứng minh có gói tự học thương mại riêng.
- Chat ưu tiên tối đa ba kết quả và phần lộ trình trước mắt. Ảnh chụp và kiểm thử dùng proxy cục bộ. Không chứng nhận môi trường đang phục vụ người dùng, tải lớn, độ chính xác vector hay mọi biến thể tiếng Việt.
- Chưa có căn cứ fine-tune. Trước tiên bổ sung metadata đã duyệt, ca giữ kín có cách diễn đạt khác, đối chiếu tìm kiếm có và không có vector, rồi đo lại model cục bộ nếu đã có sẵn. Chỉ cân nhắc huấn luyện khi sai số còn tập trung vào phân loại và trích xuất sau khi đã tách lỗi truy xuất. Không dùng hội thoại khách hàng để huấn luyện.
- Antigravity CLI được giao soạn năm tình huống đổi ngân sách và phủ định trong sandbox. Kết quả thuộc du lịch, đã loại ví dụ và tự viết ca học tập có kiểm chứng. Không giao chỉnh sửa mã nguồn.

## Danh sách file thay đổi trong phiên

| Thư mục | File |
| --- | --- |
| packages/contracts/src | catalog.ts, conversation.ts, self-registration.ts |
| services/catalog | drizzle/0005_learning_advisor.sql, drizzle/meta/_journal.json, scripts/backfill-advisor.mjs, src/db/schema.ts, src/public-offers.ts, src/offer-embeddings.ts, src/offer-search.ts, src/offer-search.test.ts, src/routes.test.ts |
| services/conversation/src | app.ts, index.ts, learner.ts, local-advisor.ts, messenger-advisor.ts, privacy.ts, learning-advisor.test.ts, local-advisor.test.ts, messenger.test.ts |
| apps/admin-portal/app/landing | CourseCarousel.tsx, Roadmap.tsx, roadmap-stages.ts, relay-landing.css |
| apps/admin-portal/app/chat | ChatWidget.tsx, ChatSandbox.tsx, Messages.tsx, chat.css |
| apps/admin-portal | app/dashboard/courses/CourseModal.tsx, lib/services/courses.ts |
| scripts | advisor-browser.mjs, advisor-cases.mjs, advisor-local.mjs, advisor-sessions.mjs, eval-advisor.mjs |
| docs | ban-giao-learning-advisor.md, acceptance-learning-advisor.md |

Các thay đổi có sẵn của người dùng được giữ trong working tree. Diff ban đầu lưu ở `before.patch`. Không commit hay push.
