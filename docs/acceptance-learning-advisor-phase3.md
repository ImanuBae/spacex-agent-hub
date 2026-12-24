# AI Learning Advisor · Giai đoạn 3 · 18/12/2026

Máy và hai model giữ như [đợt local trước](acceptance-learning-advisor-local.md). Không tải model, gọi API trả phí, fine-tune hay triển khai production. Phí API ngoài của đợt này là 0. Vẫn có chi phí điện và tài nguyên máy. Bằng chứng mới nằm trong `D:/Imanu/advisor-phase3-1797529783712`. Không chia sẻ bản sao DB hoặc bản diff của workspace.

## Thay đổi đã áp dụng

- Catalog kiểm tra khớp tên, kỹ năng, bí danh hoặc định hướng trong tập ứng viên nội bộ. Nếu khớp, trả kết quả SQL hiện hành. Học phí, chi nhánh, tình trạng và ngân sách được lọc lại mỗi lần. Không lưu câu hỏi hoặc phản hồi giữa các phiên. Kỹ năng khớp nguyên cụm được ưu tiên, giúp phân biệt “học máy” với “khoa học máy tính”.
- Các câu còn lại có thể dùng BGE-M3 qua loopback. Trước đây mỗi lần chờ quá 2,2 giây có thể hủy cả thao tác nạp model. Nay sau 1,2 giây trả kết quả từ khóa và cho phép một yêu cầu nền dùng chuỗi cố định để nạp BGE, giới hạn 60 giây. Kiểm tra hủy khi nạp bằng mock. Đã kiểm tra vector thật khi model có sẵn trong RAM.
- Web xử lý đồng thời tối đa ba phiên trong một tiến trình. Khi học viên yêu cầu gặp nhân viên, chuyển ngay trong giao dịch nhận tin. Trước khi ghi kết quả vẫn kiểm tra phiên, phiên bản, quyền sở hữu và chế độ hội thoại. Khi chờ AI trong tab mở, Chatbox lấy tin sau 300, 600, 1200, 2400 ms rồi trở lại 3000 ms. Dừng vòng cũ khi đóng chat, gửi tiếp hoặc thu hồi phiên.
- Hiểu thêm cách viết tiền rút gọn, “rưỡi”, số phút mỗi ngày, khung giờ, thay đổi kỹ năng, trình độ, cách hỏi lịch sự, mục tiêu ghép và bí danh. Bot dựa vào kỹ năng của chặng đầu và thời gian rảnh để gợi ý tự luyện. Qwen3 1.7B chỉ được gọi khi cần phân tích chủ đề dài chưa rõ hoặc chọn hoạt động khi người học yêu cầu bài tập trong lộ trình. Không sinh học phí, link hay mã khóa từ văn bản tự do.
- Đã sao lưu Catalog bằng pg_dump, lưu SHA-256 và phục hồi thử trên PostgreSQL pgvector riêng. Không cần migration schema mới. Backfill kiểm tra mã, tên, mục tiêu và JSONB rỗng kiểu NULL hoặc khớp chính xác bản seed cũ. Giữ nguyên cả bản ghi đã tùy chỉnh chỉ một trường. Trên bản phục hồi sửa thử một khóa, 19 cập nhật rồi 0, khóa đã sửa giữ nguyên. Trên Catalog local 20 cập nhật rồi 0. Không gán giờ học hoặc tiên quyết suy đoán. Đã xác minh 24 vector khác khóa, đủ 24 hash hiện hành, 1024 chiều. Các bí danh dùng để tìm kiếm, không xác nhận chương trình đào tạo nghề.

## Hiệu năng

| Phép đo trên cùng máy | Trước | Sau |
| --- | ---: | ---: |
| Hàm advise, 12 lượt sau làm nóng, p50 / p95 | 2933 / 4159 ms | 15 / 20 ms |
| Số POST Qwen trong 12 lượt trên | 9 | 0 |
| Edge, 6 lượt, trung vị từ bấm Gửi đến hiện trả lời | 3482 ms | 910 ms |
| Edge desktop, lượt đầu / điều chỉnh | 3811 / 3605 ms | 1087 / 1416 ms |
| Edge mobile | 3488 / 3444 ms | 910 / 873 ms |
| Edge tablet | 3475 / 3412 ms | 910 / 888 ms |

Bài đo hàm dùng bốn câu lặp ba vòng sau một vòng khởi động, p50/p95 theo thứ hạng gần nhất, gọi trực tiếp Catalog local với cấu hình Qwen. Cả bốn là yêu cầu có thể giải quyết từ dữ liệu. Phần giảm lớn đến từ tránh suy luận không cần thiết. So sánh `warm/bench.log` với `after/final-bench.log`. Lần đo cũ khi BGE gặp lỗi tải có p50 5930 ms, không dùng làm mốc so sánh. Một lần gọi ngay khi dịch vụ đang khởi động thất bại, đã đo lại sau khi kiểm tra đủ 25 gói.

Đo Edge bằng Playwright ở 1440×960, 390×844 và 820×1050. Mốc trước thay đổi nhịp lấy tin đã dùng backend cải tiến. Lần đo sau đầu tiên có trung vị 1159 ms, lần cuối 910 ms. Xem `before-browser.log`, `after-browser.log`, `final-browser.log`, `final-ui/`. Đã kiểm tra chọn chặng, không tự gửi, đóng mở giữ lịch sử, đổi kỹ năng và giờ học rồi mở Đại số tuyến tính, thu hồi phiên thử. Số mẫu nhỏ, tải CPU và thời điểm polling thay đổi giữa các lượt.

Trong `final-models.log`, pgvector thật chạy 241 ms. Hai lần gọi Qwen thật gồm trích Python trong 1763 ms và lượt xin bài tập trong 4975 ms. Hai lượt AI Engineer trước đó mất 43 và 30 ms tại hàm tư vấn. Học viên đổi từ 14 xuống 5 giờ/tuần, giữ trần 3 triệu và bỏ Python cơ bản. Không hứa hoàn thành trong một thời hạn khi thiếu dữ liệu. Truy vấn “kỹ thuật dự đoán bằng dữ liệu” và “xây dựng trang mạng” hiện dẫn đầu bằng Thống kê ứng dụng và khóa Web. 43/43 nhãn kỹ năng truy xuất đúng khóa trong Top 3 bằng SQL, kiểm tra nhất quán metadata, không tính là điểm hiểu ngôn ngữ.

## Đánh giá tiếng Việt

| Bộ | Mốc trước | Chấm đầu sau thay đổi | Hồi quy cuối |
| --- | ---: | ---: | ---: |
| 168 ca đã có | 168/168 ở đợt trước | 167/168 | 168/168 |
| 42 ca mới cố định trước khi sửa | 30/42 | 38/42 | 42/42 |
| 12 hội thoại bổ sung chưa dùng ở lần sửa đầu | Chưa đo | 8/12 | 12/12 |

42 ca dùng chuỗi tin và tiêu chí riêng. Dữ liệu đã đối chiếu bằng deep equality với bản trước sửa sau khi định dạng lại tệp, xem `canonical.log`. Lần chấm đầu cho kết quả ý định 39/42, điều kiện 14/14, Top 3 đạt 33/36, nhiều lượt 9/11, đối chiếu dữ liệu 42/42. Bốn lỗi liên quan “giả thuyết”, lời dẫn “cho mình xin”, đổi mục tiêu có “bỏ qua” và giảm ngân sách. Bộ 12 ca riêng lần đầu đạt ý định 9/12, điều kiện 12/12, Top 3 đạt 9/12. Có lỗi coi câu chỉ thời gian hay trình độ như chủ đề mới và bỏ mất mục tiêu. Hai lần chấm độc lập nhiều lượt đều dưới 90%. Tổng hợp hồi quy cuối 222 chuỗi khác nhau, 339 lượt, 222/222 đạt sau sửa. Không coi đó là độ chính xác trên dữ liệu chưa gặp.

Các ca do cùng người triển khai soạn bằng dữ liệu tổng hợp, tách khỏi prompt, không có đánh giá viên bên ngoài. Chấm qua profile và kết quả cuối, có phát lại hội thoại, đối chiếu mã gói công khai, giá, điều kiện có nhãn và hành vi. Chạy với Catalog thật và BGE khi cần, không gọi Qwen trong các bộ chấm. Xem `warm`, `after`, `rerun-followups`, `final-0`, `final-1`, `final-followups`. Chưa chứng minh đạt 90% nhiều lượt trên bộ mù mới sau sửa. Nên tiếp tục thu thập câu tổng hợp được người khác gắn nhãn trước khi cân nhắc fine-tuning.

## Kiểm tra và tệp

- Catalog 32/32, Conversation 33/33, Portal 39/39. Build, lint, typecheck ba workspace đạt. Các test service gồm PostgreSQL riêng, mock model và kênh gửi. Lần đầu DB test chưa có bảng, đã chạy migration đúng DB test và chạy lại. Test song song cố ý chặn một câu trả lời, kiểm tra phiên khác vẫn trả lời, chuyển nhân viên ngay, không ghi lại phản hồi cũ. Không gửi tin ra ngoài. Không chạy lại toàn bộ n8n, thanh toán hay OTP trong giai đoạn này.
- `services/catalog/scripts/backfill-advisor.mjs`, `services/catalog/src/offer-search{,.test}.ts`.
- `services/conversation/src/{app,learner,local-advisor,learning-advisor.test,messenger.test}.ts`.
- `apps/admin-portal/app/chat/ChatSandbox.tsx`, `scripts/{advisor-browser,check-advisor-local,benchmark-advisor,advisor-holdout,advisor-followups,eval-advisor}.mjs`.
- `docs/ban-giao-learning-advisor.md` và báo cáo này. Chỉ kiểm tra trợ giúp agy, không giao thêm việc vì chưa xác minh được chế độ không dùng API ngoài.

## Chạy lại

Dùng bản build mới, khởi động theo [hướng dẫn local](acceptance-learning-advisor-local.md). Nếu cần backfill lại trên DB local đã sao lưu, chạy `node --env-file=.env scripts/backfill-advisor.mjs` từ services/catalog. Index nền tự cập nhật. Khi dịch vụ đã sẵn sàng, chạy các lệnh dưới đây từ thư mục gốc trong một terminal khác.

```powershell
$d="D:/Imanu/advisor-eval-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
New-Item -ItemType Directory -Path $d
node scripts/check-advisor-local.mjs
node --env-file=services/conversation/.env scripts/benchmark-advisor.mjs
node scripts/advisor-browser.mjs "$d/ui" --local
$env:ADVISOR_LOCAL_CATALOG="1"
foreach ($suite in "0","1","followups") {
  $env:ADVISOR_HOLDOUT=$suite
  New-Item -ItemType Directory -Path "$d/$suite"
  node --env-file=services/conversation/.env scripts/eval-advisor.mjs "$d/$suite"
  if ($LASTEXITCODE) { throw "Failed $suite" }
}
Remove-Item Env:ADVISOR_HOLDOUT,Env:ADVISOR_LOCAL_CATALOG
```

Với test workspace, đặt CATALOG_TEST_DATABASE_URL và MESSENGER_TEST_DATABASE_URL vào hai DB test đã migrate riêng biệt như hướng dẫn nghiệm thu trước. Dừng phiên dùng .next và dist trước khi build lại.

```powershell
$env:NEXT_TELEMETRY_DISABLED="1"
foreach ($svc in "catalog","conversation","admin-portal") {
  foreach ($task in "build","lint","typecheck","test") {
    npm -w "@spacex/$svc" run $task
    if ($LASTEXITCODE) { throw "Failed $svc $task" }
  }
}
```
