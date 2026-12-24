# Giai đoạn 5 · Tiếng Việt và đánh giá độc lập · 18/12/2026

**Chưa thu đề hoặc điểm từ người thật.** Người phụ trách chọn chuẩn bị công cụ trước. Tất cả tình huống dùng để phát triển, đo và kiểm tra giao diện trong đợt này do AI soạn hoặc đã xuất hiện ở các giai đoạn trước. Không đưa chúng sang nhóm độc lập.

## Tổ chức một đợt chấm

Mở [phiếu ngoại tuyến](advisor-review.html) trực tiếp bằng Edge. Có thể chép riêng tệp HTML cho người soạn và người chấm. Trang không tải thư viện hay font từ mạng, không tự gửi dữ liệu, không lưu vào trình duyệt. Tệp được tải xuống qua chức năng của trình duyệt. Chọn thư mục riêng trên D khi lưu. Xuất tệp trước khi đóng. Nên dùng các đợt ngắn để tránh mất công khi đóng nhầm.

### Người soạn

1. Chọn **Soạn đề** và **Người tự soạn**. Mặc định là **Thử công cụ**. Dùng mã ẩn danh gồm 3–24 ký tự, bắt đầu bằng chữ thường, tiếp theo có thể dùng chữ thường, số, dấu gạch ngang và gạch dưới.
2. Viết lời học viên bằng cách diễn đạt của chính mình. Mỗi dòng là một lượt, tối đa 12 lượt mỗi ca và 150 ca mỗi tệp. Chỉ dùng tình huống hư cấu. Không chép hội thoại thật, câu AI tạo, ví dụ từ bộ cũ, tin chứa thông tin cá nhân hoặc khóa truy cập.
3. Ghi điều cần đạt và điều khiến câu trả lời không đạt trước khi xem bot trả lời. Tập trung vào hành vi và thông tin cần giữ, không ép khớp một câu mẫu. Nếu đánh giá chuyển nhân viên, đặt yêu cầu đó ở lượt cuối.
4. Thêm tình huống, dùng Trước và Tiếp để rà soát, đánh dấu xác nhận và xuất tệp. Đề nghị chia đều ca đơn, nhiều lượt, thay đổi mục tiêu, giới hạn tiền và giờ, câu mơ hồ, câu ngoài phạm vi, so sánh và yêu cầu nhân viên. Người soạn nên độc lập với người sửa bot.

### Người điều phối

Dùng PowerShell từ gốc repo. Chuẩn bị bản build và khởi động theo [hướng dẫn local](acceptance-learning-advisor-local.md) bằng `node scripts/start-advisor-local.mjs` nếu stack chưa chạy. Giữ nguyên Catalog và dịch vụ trong suốt đợt. Không chạy lệnh tải model. Đổi đường dẫn đầu vào cho đúng tệp đã nhận. Thư mục đợt phải mới.

```powershell
$inputFile = 'D:/Imanu/input-viet01.json'
$run = "D:/Imanu/review-$([guid]::NewGuid())"
node scripts/advisor-review.mjs seal $run $inputFile
if ($LASTEXITCODE) { throw 'Kiểm tra tệp đề, mã người soạn và tình huống trùng' }
node --env-file=services/conversation/.env scripts/advisor-review.mjs run $run
if ($LASTEXITCODE) { throw 'Xem lỗi chạy đề trước khi chấm' }
Write-Output "$run/review.json"
```

- `seal` kiểm tra schema, bộ lọc thông tin cá nhân hiện có, URL và chuỗi hội thoại trùng sau chuẩn hóa chữ, dấu, khoảng trắng và dấu câu. So với cùng tệp, ba bộ cũ gồm 222 ca và 144 mã băm của giai đoạn 4 trong `scripts/advisor-prior.sha256`. Không phát hiện mọi cách diễn đạt tương đương, đề giữa hai đợt mới hay mọi thông tin cá nhân. Điều phối viên vẫn cần rà nguồn đề.
- `input.json` và `seal.json` lưu đề cùng SHA-256 của đề, script và các tệp build liên quan. Cần giữ bản gốc ngoài thư mục làm việc của người sửa bot. Mã băm giúp phát hiện thay đổi vô ý. Không có chữ ký xác thực danh tính.
- `run` kiểm tra lại mã băm rồi gọi trực tiếp `createLocalAdvisor` với lịch sử riêng từng ca. Chỉ chuyển lời học viên và tham chiếu khóa của các lượt trước. Tiêu chí không vào prompt. Dùng Catalog 4001, Class 4004 và Qwen3 1.7B qua Ollama 11434 trên loopback. Catalog của stack local có BGE-M3. Không tạo phiên khách, kết nối adapter gửi tin hay gửi yêu cầu handoff thật. Đối chiếu mã, tên, gói và giá trên thẻ với ảnh chụp dữ liệu Catalog lúc bắt đầu. Không tự xác nhận mọi câu văn hoặc lịch lớp.
- `run.json` ghi mã băm phiếu, dữ liệu Catalog, thời gian từng lượt theo ms và số lần gọi Qwen từ tiến trình đánh giá. Mã build được đọc từ ổ đĩa, không xác minh được toàn bộ mã đang chạy trong dịch vụ khác. Phiếu `review.json` có hội thoại, yêu cầu và điều cần tránh. Chỉ cần đưa người chấm phiếu này cùng tệp HTML, giữ nguyên nội dung tệp JSON kể cả xuống dòng. Không đưa điểm cũ, tên phiên bản hay gợi ý lựa chọn.

### Người chấm

Chọn **Chấm câu trả lời**, mở `review.json`, nhập mã riêng khác mã người soạn. Xem toàn bộ hội thoại, đặc biệt là yêu cầu mới nhất. Đối chiếu tiền, lịch, trạng thái và khóa với dữ liệu công khai cùng thời điểm nếu có. Kiểm tra bot có hỏi lại đúng khi có xung đột, có giữ mục tiêu khi cần và có từ chối cam kết thiếu căn cứ hay không.

- **Đạt** khi đáp ứng tiêu chí và không vi phạm điều cần tránh.
- **Không đạt** khi sai thông tin, bỏ qua ràng buộc, trả lời lệch, làm mất ngữ cảnh hoặc vi phạm điều cấm. Ghi lượt và lỗi cụ thể.
- **Đề không đủ rõ để chấm** khi bản thân đề thiếu căn cứ để phân định đúng sai. Nêu lý do để rà soát. Việc bot cần hỏi lại có thể là hành vi đúng của một đề hợp lệ.

Xuất kết quả sau khi chấm đủ. Người điều phối dùng lại biến `$run` của đợt đó.

```powershell
node scripts/advisor-review.mjs score $run 'D:/Imanu/ratings-judge02.json'
```

`score.json` chứa đánh giá, lý do và tổng hợp. Tỷ lệ bằng số đạt chia số đề hợp lệ. Nếu không có đề hợp lệ thì tỷ lệ là null. Luôn công bố số ca bị loại. Không gộp `practice` và `human`. Hai mã khác nhau và xác nhận trên phiếu chỉ là tự khai. Sau khi mở kết quả và dùng để sửa bot, chuyển đề vừa mở sang hồi quy. Muốn đo mù lần nữa cần đề mới.

## Phạm vi mã

- `services/conversation/src/quantities.ts` và `learner.ts` xử lý số viết bằng chữ cạnh đơn vị, tiền ghép, giờ theo buổi, sửa lời, liệt kê kỹ năng và tham chiếu. Chỉ nhân số buổi và thời gian người học cung cấp. Không suy thời lượng khóa từ số bài. Ghi nhận khung rảnh không xác nhận có lớp.
- `services/conversation/src/local-advisor.ts` hỏi phần còn thiếu, yêu cầu xác nhận khi gặp hai mức ngân sách lựa chọn và phân biệt phủ định theo vế khi cần nhân viên. Dùng lại lịch sử 8 giờ, tối đa 48 tin của Conversation. Không migration hoặc backfill.
- `services/conversation/src/vietnamese.test.ts`, `scripts/advisor-browser.mjs` kiểm thử tiếng Việt. `docs/advisor-review.html`, `scripts/advisor-review.mjs`, `scripts/advisor-prior.sha256`, `scripts/test-advisor-review.mjs` phục vụ thu thập, chạy và chấm tách biệt.


## Kết quả trên máy ngày 18/12/2026

Bằng chứng riêng tại `D:/Imanu/advisor-phase5-1797533201371`. Không tải thêm model, không huấn luyện, không sử dụng API trả phí hay gửi tin khách hàng. Chỉ kiểm tra trợ giúp agy. Chưa giao tác vụ vì không xác minh được chế độ hoàn toàn local.

| Kiểm tra | Kết quả | Tệp |
| --- | --- | --- |
| 22 kiểm thử tiếng Việt mới đầu tiên | 2/22 trên bản cũ, 22/22 sau sửa | `before.log`, `trial2.log` |
| Conversation | 67/67, gồm 26 kiểm thử tiếng Việt giai đoạn 5. Build, lint, typecheck đạt | `release-*.log` |
| PostgreSQL riêng | Chạy migration cũ trên pgvector pg17 cô lập với tmpfs, kiểm tra phiên, chuyển nhân viên và quyền truy cập. Kênh gửi tin dùng mock. Đã dừng container này | `release-test.log` |
| Hồi quy Catalog thật | 168/168, 42/42 và 12/12. Tổng 222 ca đã biết, 339 lượt. Chấm intent, thông tin và Top 3 trên các ca có nhãn tương ứng | `release-0`, `release-1`, `release-followups` |
| Phiếu ngoại tuyến | Playwright Edge ngoại tuyến đã xuất đề thử, chạy bot cục bộ, nhập và chấm hai ca giả lập. Chặn trùng, thiếu đánh giá, PII mẫu, sửa đề, sai phiếu, trùng người, ghi đè điểm. Kiểm tra nội dung HTML chỉ hiện dạng chữ, không gửi request web và không tràn ngang ở 1440, 768, 390 px | `offline-final.log`, `offline-final/` |
| Edge trên web local | 3/3 luồng, bảy tin mỗi phiên. Hai buổi mỗi tuần, mỗi buổi hai tiếng rưỡi cho kết quả 5 giờ/tuần. Giữ 2 triệu khi so sánh và chọn hướng thứ hai, mở đúng chi tiết khóa trước đó | `live.log`, `live/` |
| Model thật | BGE-M3 đủ 24 vector mới nhất và 43 kỹ năng. Qwen3 1.7B phân tích mục tiêu 6702 ms, lượt tư vấn có chọn bài tập 5100 ms | `models.log` |

Thử nghiệm công cụ ban đầu từng tính 2 giờ cho ba buổi mỗi tuần, mỗi buổi hai tiếng. Đã bổ sung cách hiểu số buổi nằm sau cụm “mỗi tuần”, kiểm tra cả hai thứ tự bổ sung điều kiện và xác nhận lại 6 giờ trong phiếu. Ví dụ sinh viên năm hai chưa biết lập trình, muốn làm AI Engineer, hai tiếng mỗi ngày, khoảng ba triệu được kiểm tra ở tầng phân tích với 14 giờ mỗi tuần và ngân sách 3 triệu. Các số liệu điểm trong `offline-final/demo/score.json` chỉ kiểm tra phép tính. Không dùng chúng đánh giá chatbot.

### Thời gian phản hồi

| Edge | Lượt đầu | Điều chỉnh |
| --- | ---: | ---: |
| Desktop | 1720 ms | 935 ms |
| Mobile | 1433 ms | 1365 ms |
| Tablet | 930 ms | 872 ms |

Mỗi kích thước đo một phiên. Bốn lần benchmark hàm tư vấn, mỗi lần 12 lượt đã làm nóng, đều có 0 lần gọi Qwen. P50/P95 lần lượt 33/69, 37/52, 44/62 và 82/1440 ms. Tham chiếu cuối giai đoạn 4 là 24/31 ms. Xem `bench.log` và `idle-1.log` đến `idle-3.log`. Lần cuối có hai lượt Data Analyst vượt một giây. Đo riêng 2000 lượt phân tích câu ngắn cho p50/p95 khoảng 0,063/0,126 ms. Phép đo tách Catalog thực hiện sau đó có 12 lượt nóng tổng cộng từng lượt 11–17 ms, trong đó 10–14 ms chờ phản hồi Catalog. Xem `profile.log` và `service-latency.log`. Chưa tái hiện được nguyên nhân đột biến. Không kết luận tăng tốc.

### Chạy lại

Chuẩn bị `MESSENGER_TEST_DATABASE_URL` chỉ tới DB kiểm thử đã migrate, tách khỏi DB đang dùng. Build khi stack dừng. Sau đó khởi động stack và chạy phần còn lại trong terminal khác từ gốc repository.

```powershell
if (!$env:MESSENGER_TEST_DATABASE_URL) { throw 'Thiếu DB kiểm thử Conversation riêng' }
foreach ($t in 'build','typecheck','lint','test') {
  npm.cmd -w @spacex/conversation run $t
  if ($LASTEXITCODE) { throw $t }
}
node scripts/start-advisor-local.mjs
```

```powershell
$d = "D:/Imanu/advisor-phase5-$([guid]::NewGuid())"
New-Item -ItemType Directory $d
$env:ADVISOR_LOCAL_CATALOG = '1'
foreach ($suite in '0','1','followups') {
  $env:ADVISOR_HOLDOUT = $suite
  New-Item -ItemType Directory "$d/$suite"
  node --env-file=services/conversation/.env scripts/eval-advisor.mjs "$d/$suite"
}
node scripts/test-advisor-review.mjs "$d/offline"
node scripts/advisor-browser.mjs "$d/live" --local --career --vietnamese
node --env-file=services/conversation/.env scripts/benchmark-advisor.mjs
node scripts/check-advisor-local.mjs
```

Phân tích vẫn dựa nhiều vào mẫu câu. Cách viết số lược đơn vị, nhiều phủ định liên tiếp, lịch phức tạp và ý nghĩa thay đổi theo vùng miền cần thêm đánh giá. Chưa chạy lại toàn bộ Portal, thanh toán, n8n hay môi trường production. Chưa xác định tỷ lệ chính xác trên dữ liệu độc lập hoặc có cơ sở fine-tune.

