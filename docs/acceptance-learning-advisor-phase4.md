# Giai đoạn 4 · Hội thoại và hướng nghiệp · 18/12/2026

Bằng chứng trong `D:/Imanu/advisor-phase4-1797531159934`. Tất cả dữ liệu kiểm thử là tổng hợp. Dùng Catalog, PostgreSQL và hai model Ollama cũ trên máy. Không tải model, dùng API tính phí, fine-tune hay gửi tin thật. Phí API ngoài là 0. Không cần migration, chạy lại seed hay cập nhật dữ liệu thương mại.

## Trải nghiệm

- Có thể bắt đầu bằng một câu hỏi mở về việc mình thích làm. Bot dùng hoạt động làm tín hiệu tìm hướng học, hỏi thêm khi chưa có mục tiêu. Một sở thích không chứng minh năng lực nghề nghiệp.
- Khi so sánh hai hướng, bot phân biệt công việc, sở thích phù hợp và đánh đổi. Người học có thể chọn theo thứ tự, đổi ý, bổ sung thời gian hoặc kỹ năng và hỏi tại sao bắt đầu ở một khóa cụ thể. Câu hỏi nối tiếp được giải quyết trong cửa sổ lịch sử của phiên. Không thêm hồ sơ nhận dạng hoặc kho hội thoại.
- Khi người học xin dự án, bot đưa ra bài tự luyện riêng, tiêu chí tự kiểm tra, gợi ý thu nhỏ bài khi ít thời gian và lưu ý nội dung này nằm ngoài đề cương. Học liệu, giá và thứ tự khóa vẫn do Catalog quyết định. Không suy ra trình độ nghề, việc làm hoặc mức lương từ số khóa.
- Khi gặp câu chỉ nêu giờ làm việc, bot hỏi số giờ còn dành được cho việc học. Lời cảm ơn đơn thuần không làm phát sinh truy vấn khóa mới. Vẫn ưu tiên handoff và kiểm tra phạm vi.
- Ví dụ đã thử trên Edge gồm chọn AI Engineer, chuyển sang so sánh Data Analyst với Data Science, chọn hướng hai, giữ 5 giờ/tuần và 2 triệu, hỏi lý do học khóa đầu, xin dự án và kết thúc bằng lời cảm ơn. Dự án Data Science đề nghị dự báo nhu cầu theo tuần từ dữ liệu giả lập, so với dự báo dùng tuần trước và dùng các tuần cuối để đánh giá.

## Phạm vi triển khai

| Tệp | Trách nhiệm |
| --- | --- |
| `services/catalog/src/career-guides.ts` | Hướng dẫn biên tập cho tám hướng và tín hiệu sở thích. Thêm hoặc sửa lời khuyên sâu ở đây, sau đó build lại Catalog. |
| `packages/contracts/src/catalog.ts`, `services/catalog/src/routes.ts` | Schema chặt cho lời khuyên, gợi ý từ sở thích trong API nội bộ. Chỉ đính kèm hướng có trong tập khóa được trả về, tách khỏi nội dung khóa học. |
| `services/conversation/src/{learner,local-advisor,career-advice}.ts` | Hội thoại, chọn hướng, xác định tham chiếu và dựng câu trả lời. Hướng mới có thể sử dụng lộ trình theo metadata ngay, phần tư vấn nghề chuyên biệt cần thêm nội dung biên tập. |
| `services/catalog/src/offer-search.test.ts`, `services/conversation/src/learning-advisor.test.ts` | Kiểm tra ca phủ định, sở thích mơ hồ, lựa chọn, chuyển chủ đề, lịch làm việc và phản hồi khi không có hướng phù hợp. |
| `scripts/advisor-browser.mjs`, `scripts/advisor-blind.mjs` | Playwright mở rộng và tạo, khóa, chấm hội thoại mù. |

Các quy tắc hội thoại và hướng nghiệp chạy trên máy. Qwen không tự viết thông tin nghề hoặc thương mại. Luồng Qwen trước đây vẫn hoạt động cho mục tiêu dài khó tách hoặc chọn cách tự luyện theo schema. Không thay provider, n8n hoặc cấu hình live. Không dùng agy vì chưa xác minh được đường chạy hoàn toàn local.

## Phương pháp kiểm thử mù

Dùng Qwen3 1.7B để tạo sáu nhóm câu nối tiếp, mỗi nhóm tám câu. Chỉ gửi mô tả ý định tổng hợp, không gửi tên học viên, lịch sử hay đáp án. Ghép câu nối tiếp với tám định hướng lấy từ Catalog. Không xem câu sinh hoặc điểm trước khi chốt mã. Mỗi tệp seal lưu SHA-256 của bộ câu hỏi và script chấm. So sánh mã nguồn cùng bản build đã khóa trước và sau khi chấm. Các tệp JSON được ghi một lần vào thư mục mới. Bộ chấm gọi trực tiếp hàm tư vấn với Catalog local, có BGE khi cần, không dùng Qwen làm giám khảo. Kiểm tra tin cuối sau khi phát lại câu đầu, dùng từ khóa hành vi, tên hướng, số giờ và đối chiếu mã, tên, giá thẻ khóa với Catalog. Khi không có thẻ, kiểm tra thẻ không đánh giá nội dung văn bản.

Đây là kiểm thử mù về câu cụ thể, có biết trước các nhóm ý định và tiêu chí. Không phải nghiên cứu có người chấm độc lập. Một số câu Qwen sinh bị lặp cách diễn đạt, có tiền tố đánh số hoặc lệch ý định. Không sửa câu hay đáp án sau khi chấm. Không được suy ra tỷ lệ hài lòng hoặc độ chính xác ngoài thực tế từ các con số bên dưới.


### Hai vòng đầu

| Bộ câu hỏi | Phù hợp nghề | Dự án | Lý do | Cảm ơn | So sánh | Quỹ giờ | Tổng |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Vòng 1, trước nâng cấp | 0 | 0 | 0 | 0 | 0 | 6 | 6/48 |
| Vòng 1, chấm mù | 4 | 8 | 2 | 4 | 6 | 0 | 24/48 |
| Vòng 1, chạy lại bản cuối | 8 | 8 | 8 | 8 | 8 | 0 | 40/48 |
| Vòng 2, chấm mù | 8 | 8 | 3 | 7 | 5 | 0 | 31/48 |
| Vòng 2, chạy lại bản cuối | 8 | 8 | 4 | 8 | 8 | 0 | 36/48 |

Mỗi cột hành vi có tám ca. Các bản chạy lại đã biết câu hỏi nên chỉ dùng để kiểm tra hồi quy. Dữ liệu gốc ở thư mục bằng chứng và `round2`, kết quả chạy lại cuối ở `last-replay` tương ứng. Mã băm trước khi mở điểm nằm ở `locked.csv` và `release-lock.csv`.

- Ở cả hai vòng, cả tám câu quỹ giờ do model sinh nói tới lịch làm việc. Bộ chấm đòi đưa số giờ đó vào kế hoạch học. Sáu điểm ở mốc cũ thể hiện việc hiểu nhầm này. Bản mới hỏi người học thực sự dành được bao nhiêu giờ ngoài giờ làm. Giữ nguyên số điểm thô.
- Vòng hai có 48 hội thoại mới so với vòng một, 44 câu nối tiếp mới và khác nhau sau chuẩn hóa. Bốn ca trong nhóm lý do chỉ yêu cầu tránh nhắc lại danh sách. Không dùng bốn câu này làm bằng chứng về khả năng giải thích. Khi loại 12 nhãn sai rõ ràng để chẩn đoán, điểm mù vòng hai là 31/36. Đây là phân tích sau khi mở đề, không thay thế 31/48.
- Sau vòng một đã sửa các ca tên hướng có chữ “và”, chúc cuối cuộc trò chuyện, hỏi khóa đầu có bắt buộc không. Sau vòng hai đã bổ sung tham chiếu giữa hai hướng, phân biệt “hay hơn” với từ “hay” giữa hai lựa chọn, xử lý “trò chuyện” trong lời cảm ơn và yêu cầu không lặp lại danh sách. Kiểm thử bổ sung từng phát hiện sai mục tiêu ở câu “Bên này hay hơn bên kia ở điểm gì?”, đã sửa rồi chạy lại.


### Vòng ba

Giữ tiêu chí chấm và sửa hướng dẫn tạo đề để nói rõ giờ học và lý do học khóa đầu. Tệp `runner-v1.mjs` trong bằng chứng lưu bộ sinh và chấm của hai vòng cũ, bản trong repository dùng cho vòng ba. Script kiểm tra trùng với ba bộ hồi quy. So sánh thêm với hai vòng trước sau khi mở đề trong `round3/audit.log`. Có 48 chuỗi hai lượt mới và 46 câu nối tiếp mới khác nhau theo chuẩn hóa. Dấu vân tay bộ đề là `9324ac317a4836f51941478f2b23f969c4d54bcd5fa24d7f7af544ade39e9271`. Kiểm tra lại 13 tệp theo `final-lock.csv` trước khi mở kết quả.

| Lần đo | Phù hợp nghề | Dự án | Lý do | Cảm ơn | So sánh | Quỹ giờ | Tổng |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mù vòng 3 | 3 | 6 | 8 | 8 | 8 | 0 | 33/48 |
| Chạy lại sau sửa | 7 | 0 | 8 | 8 | 8 | 0 | 31/48 |

Bộ chấm có cả lỗi cho điểm sai và trừ điểm sai. Vòng ba có tám câu chứa hai số giờ khác nhau. Trước khi mở đề bot lấy số đầu, bộ chấm đòi số sau. Bot cũng từng gợi ý dự án theo hướng cũ dù câu mới có chủ đề khác, được tính đúng ở sáu ca. Chẳng hạn khi học viên chuyển từ Data Science sang dự án web, bot vẫn gợi ý dự báo nhu cầu. Không dùng riêng điểm thô để kết luận chất lượng.

Sau khi mở đề, đã bổ sung hỏi lại khi số giờ mâu thuẫn, hiểu cập nhật có từ “hiện tại”, tránh hứa thu nhập, giữ ngữ cảnh câu hỏi nghề mở và xác nhận khi dự án có chủ đề khác. Chạy lại đã hỏi rõ trong tám ca giờ học và tám ca chủ đề dự án, từ chối đảm bảo thu nhập ở một ca. Các phản hồi này không đạt tiêu chí tự động ban đầu. Đã phân biệt câu hỏi mở “kỹ năng nào” với chủ đề mới và tránh nhầm “đồ họa” với “đó” sau bỏ dấu. Tệp `last-lock.csv` ghi phiên bản chạy lại. Sau các sửa này chưa có bộ mù thứ tư hoặc người chấm độc lập. Không kết luận đạt ngưỡng 90% trên câu mới.

## Chạy lại từ thư mục gốc

Dùng hai database test riêng đã chạy migration Catalog và Conversation theo [hướng dẫn bàn giao](ban-giao-learning-advisor.md). Đặt `CATALOG_TEST_DATABASE_URL` và `MESSENGER_TEST_DATABASE_URL` trong terminal kiểm thử vào đúng các DB đó trước khi gọi test. Khi build lại cần dừng stack local đang dùng dist. Dùng terminal riêng để chạy stack theo [hướng dẫn local](acceptance-learning-advisor-local.md). Chỉ sử dụng model đã có trên máy.

```powershell
if (!$env:CATALOG_TEST_DATABASE_URL -or !$env:MESSENGER_TEST_DATABASE_URL) { throw 'Cần hai DB test đã migrate' }
foreach ($workspace in 'contracts','catalog','conversation') {
  foreach ($task in 'build','typecheck','lint','test') {
    npm.cmd -w "@spacex/$workspace" run $task
    if ($LASTEXITCODE) { throw "$workspace $task" }
  }
}
node scripts/start-advisor-local.mjs
```

Trong terminal khác sau khi stack đã sẵn sàng, dùng thư mục mới cho mỗi lần đo. Sáu lần gọi Qwen local để tạo một bộ mới. Có thể chạy `before` sau `prepare` trước khi sửa mã ở giai đoạn tiếp theo. Chỉ mở câu hỏi và kết quả sau khi khóa bản cần chấm và chạy `after`. Muốn phát lại đề vòng ba thì chép `blind.json` và `seal.json` của vòng đó vào thư mục mới thay cho bước `prepare`. Với hai vòng đầu cần chép thêm `runner-v1.mjs` vào scripts dưới tên mới và dùng tên đó khi chấm để khớp hash.

```powershell
$d = "D:/Imanu/advisor-phase4-$([guid]::NewGuid())"
New-Item -ItemType Directory $d
$env:ADVISOR_LOCAL_CATALOG = '1'
foreach ($suite in '0','1','followups') {
  $env:ADVISOR_HOLDOUT = $suite
  New-Item -ItemType Directory "$d/$suite"
  node --env-file=services/conversation/.env scripts/eval-advisor.mjs "$d/$suite"
}
node scripts/advisor-browser.mjs "$d/ui" --local --career
node --env-file=services/conversation/.env scripts/benchmark-advisor.mjs
node scripts/check-advisor-local.mjs
node --env-file=services/conversation/.env scripts/advisor-blind.mjs $d prepare
node --env-file=services/conversation/.env scripts/advisor-blind.mjs $d after
```


## Nghiệm thu bản đang chạy

| Hạng mục | Kết quả | Bằng chứng |
| --- | --- | --- |
| Build, lint, typecheck, Vitest | Contracts 9/9, Catalog 34/34, Conversation 41/41, cả ba workspace đạt | `rc-contracts-*`, `rc-catalog-*`, `last-conversation-*` |
| Database và tích hợp | Migration hiện có chạy trên PostgreSQL pgvector cô lập. Đã chạy ca hai phiên, handoff khi trả lời dở và định tuyến tin với adapter giả lập. Đã dừng container kiểm thử riêng. | Nhật ký test Catalog và Conversation |
| Hồi quy trực tiếp với Catalog local | 168/168, 42/42 và 12/12, tổng 339 lượt, ý định 222/222, trích xuất 168/168, Top 3 174/174, nhiều lượt 49/49 trên các ca có nhãn tương ứng | `last-0`, `last-1`, `last-followups` |
| Edge qua Playwright | 7 tin mỗi phiên, 3/3 luồng tới trang Đại số tuyến tính và gọi thu hồi phiên. Đã lưu 12 ảnh. | `last-ui.log`, `last-ui/` |
| BGE-M3 và Qwen3 1.7B thật | 24/24 vector hiện hành, 1024 chiều, 43 kỹ năng. Qwen phân tích chủ đề mất 3982 ms, lượt tư vấn có chọn bài tập mất 5785 ms. | `last-models.log` |
| Tốc độ hàm advise sau làm nóng | 12 lần đo với 4 câu quen thuộc, không gọi Qwen. p50/p95 là 24/31 ms, giai đoạn 3 là 15/20 ms. Lần đo cuối chậm hơn, mẫu nhỏ và chưa đo tải đồng thời. | `last-bench.log` |
| Kiểm tra cuối | 13 tệp khớp mã băm, git diff --check sạch, trang chủ HTTP 200, API công khai trả 25 gói. | `last-lock.csv` |

| Edge | Lượt đầu | Điều chỉnh |
| --- | ---: | ---: |
| Desktop 1440 × 960 | 1558 ms | 882 ms |
| Mobile 390 × 844 | 1422 ms | 1392 ms |
| Tablet 820 × 1050 | 921 ms | 908 ms |

Số đo Edge gồm hành trình gửi tin và hiển thị ở trình duyệt, một phiên cho mỗi kích thước. Mobile và tablet dùng chế độ giảm chuyển động. Hồi quy trực tiếp không đánh giá chất lượng sinh văn bản tự do. Chưa kiểm thử tải lớn, môi trường thật, luồng n8n, thanh toán và OTP trong giai đoạn 4. Không thay giao diện hoặc build lại Portal trong đợt này.

## Giới hạn và bước tiếp theo

Lời khuyên nghề do biên tập, chưa có dữ liệu thị trường việc làm. Câu tiếng Việt có nhiều chủ đề, bối cảnh mâu thuẫn hoặc tham chiếu xa vẫn có thể cần hỏi lại. Cần bộ câu do người Việt độc lập viết và gắn nhãn trước khi mở, tách ca đổi chủ đề, ca thiếu thông tin và ca cần xác nhận. Chấm thêm độ phù hợp của dự án với yêu cầu mới nhất. Chưa có căn cứ fine-tune từ ba bộ này. Ưu tiên cải thiện phép đo và đánh giá lại bản đã sửa trên đề mới. Không lấy hội thoại thật để huấn luyện.

