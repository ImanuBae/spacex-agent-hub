# Kết quả cải thiện và triển khai ML

**VPS đã nạp 5/5 bộ trọng số lúc 23:52:21 ngày 26/12/2026, giờ Việt Nam.** M1, M2, M3A, M3B và M4 đều ở chế độ `shadow`. Đã thay các bản mô phỏng cũ đang ở chế độ `on`. Học viên nhận kết quả theo quy tắc trong lúc hệ thống so sánh dự đoán. Không bật lại tự động.

## Dữ liệu và kết quả

| Thành phần | Kết quả | Phạm vi |
|---|---|---|
| M1 | Trên 88 câu của đợt trước, F1 ý định tăng từ 87,18% lên 92,26%, F1 trích xuất từ 61,02% lên 73,53%. Mục tiêu học đúng từ 4/12 lên 6/12. | Bộ đã dùng để phân tích lỗi, không độc lập. |
| M1 | Trên 44 câu mới, F1 ý định 92,68%, F1 trích xuất 75%, đúng 3/4 mục tiêu. Không có dự đoán nhầm sang chuyển nhân viên. | Câu mô phỏng do trợ lý soạn sau khi chốt model, 4 câu mỗi ý định. Mẫu nhỏ, chưa có người chấm thứ hai. |
| M2 | AUC 0,7538 và Brier 0,1977 trên 12.000 tình huống mô phỏng. Trên 2.226 đáp án thuộc tập phát triển ProgFeed, AUC 0,8690, Brier 0,1598. Đối chứng làm trơn theo câu đạt 0,8683 và 0,1768. | Trên ProgFeed, chỉ xét câu đã gặp ở sự kiện trước. Câu hỏi đóng vai trò đại diện kỹ năng. Không so trực tiếp với các mốc EdNet hay ProgFeed cũ vì khác tập và cách tính. |
| M3A | MAE từ 11,66 xuống 2,72 phút trên 14.850 tình huống của 297 bài thuộc 9 khóa tách riêng. Đối chứng tổng thời lượng video đạt 6,09 phút. | Đặc trưng lấy từ 606 bài đã xuất bản. Thời gian học do mô phỏng tạo, có phụ thuộc trực tiếp vào các đặc trưng. Chưa đo sai số với thời gian học thật. |
| M3B | Trong 100.000 lượt mô phỏng, chênh lệch điểm thưởng IPS +0,0652 và DR +0,0641. Theo DR, số bài tăng 0,535 và tỷ lệ ẩn giảm 3,12 điểm phần trăm. | Dùng cùng nhịp học, chỉ so giờ nhắc. Giờ hoàn thành mô phỏng có liên hệ với giờ thích học theo giả định, nên kết quả không chứng minh tác động trên người thật. |
| M4 | Trong 24 truy vấn thử mới, số truy vấn có khóa đích trong danh sách tăng từ 20 lên 24. Đứng đầu tăng từ 19 lên 21. NDCG@3 tăng từ 0,8180 lên 0,9484. MRR tăng từ 0,8125 lên 0,9306. | Tập 24 truy vấn có một đích do trợ lý gán cho mỗi câu, không dùng khi chọn cấu hình. Toàn bộ mức tăng ở tập này đến từ tìm thêm ứng viên. Riêng model xếp lại không thắng SQL sau khi đã mở rộng. |

## Những gì thay đổi

M1 dùng SVM và CRF gọn cho 10.627 câu mô phỏng, có nhận biết ranh giới cụm từ và từ chối liên hệ. Kết quả tách cụm bằng Node.js trùng Python trên 464/464 câu phát triển. Hai bộ 88 và 66 câu đã được dùng để phân tích lỗi, nên kết quả cuối dùng thêm bộ 44 câu. F1 trích xuất vẫn dưới ngưỡng 88%. [Kết quả](final-m1.log) và [chi tiết từng câu mới](unseen-models-result.json).

M2 học từ số câu đúng, sai của đúng kỹ năng và các kỹ năng khác. Đã sửa lỗi lấy 64 lượt đầu, tránh trộn phiên bản câu hỏi và bỏ cách gán kỹ năng lạ vào nhóm Python. [Đối chiếu ProgFeed](diagnostic.json) chỉ chạy tại máy local, dùng dữ liệu chiếu đã có. Không xuất bản trọng số nghiên cứu EdNet hoặc ProgFeed.

M3A dùng số từ trong thân bài, số liên kết đã xuất bản, cấp độ, kỹ năng và video. M3B dùng lại [trọng số mô phỏng của phiên trước](../SpaceX-ML-Research-20261226-2252/runs/m3b-synthetic-weights.json). Khi giờ học thường xuyên luôn trống, [phát lại với đầu vào cũ](constrained-policy.json) không đổi giờ nhắc lần nào. Đợt này tổng hợp khung giờ theo các ngày hoàn thành trong 7 ngày đã qua, chỉ sau khi kiểm tra quyền. Nếu số ngày không đủ hoặc hai khung giờ đồng hạng, giữ nguyên giờ hiện tại. [Thử nghiệm mô phỏng](completion-policy.json) không gửi lời nhắc.

M4 dùng 4.364 truy vấn mô phỏng từ 34 khóa học, thêm mức trùng của kỹ năng và bí danh. Giữ ưu tiên của SQL và các khóa khớp chính xác. Khi danh sách ngắn và không khớp chính xác, thử tìm thêm theo tên và mục tiêu. Các bộ 50 và 34 câu dùng để phát triển. So sánh [trước](result-blind24.json) và [sau](result-blind24-expanded.json) trên 24 câu mới. Ba câu đích chưa đứng đầu là “bài tập python cho người chưa biết gì”, “phân tích thống kê với ngôn ngữ r”, “tính tích phân và chuỗi số”. Các lần phát lại này dùng SQL lexical, không bật embedding.

## Kiểm tra ứng dụng và VPS

- Build TypeScript và ESLint các tệp đã sửa thành công. [PostgreSQL local tách riêng trên ổ D](pg-tests.log) có 340 ca đạt và 1 ca LT04 bỏ qua. Ca đó đòi cơ sở dữ liệu riêng và 16 migration, nhánh hiện tại có 11. Không đổi điều kiện để ép ca này qua.
- [Kiểm tra số học](parity-result.json) đã so 100 mẫu M2, 14.850 mẫu M3A, 300 mẫu M4 giữa Python và Node. Đã xác minh các bản thử nghiệm không nạp để phục vụ ở chế độ `on`.
- [Bằng chứng VPS](VPS.json) gồm dữ liệu trước và sau, mã SHA-256, trạng thái hai dịch vụ và thử nghiệm trong container riêng. P95 chấm điểm tại VPS lần lượt 5,76 ms, 0,28 ms, 0,06 ms, 0,05 ms, 3,00 ms cho M1, M2, M3A, M3B và M4. M4 chấm 60 gói. Các số này không bao gồm thời gian mạng, truy vấn và xác minh quyền.
- Đã xác minh 15 container khác giữ nguyên. Trang chủ và API công khai trả HTTP 200. Danh sách 34 mã gói và giá không đổi. Trong 5 truy vấn kiểm tra qua API sau phát hành, M4 chấm 4, ghi nhận khác biệt ở 2 và áp dụng 0.
- [Phát lại trong container Catalog](prod-replay.json) dùng đúng mã đã nạp và xác minh Class cho 24/24 truy vấn. Kết quả công khai trùng 24/24 lần, không lỗi. [Phát lại trong Conversation](advisor-replay.json) giữ nguyên 8/8 câu trả lời và nguồn, chỉ loại thời điểm đọc nguồn khỏi phép so sánh. Hai câu đi qua M1. Các lượt phát lại chạy trong tiến trình riêng, không gửi tin hay tạo phiên học viên.
- M2, M3A và M3B đã chạy thử với đầu vào mô phỏng trong container thử riêng. Tại thời điểm chụp số liệu, chưa có lượt chấm hữu cơ sau deploy để đánh giá ba nhánh này.

## Điều kiện còn thiếu

Đã kiểm tra sổ đồng ý trên VPS. Chỉ có 3 bản ghi cấp quyền suy luận, chưa có quyền thu thập hoặc huấn luyện. Không dùng lịch sử học viên trên VPS để huấn luyện. Không đưa dữ liệu EdNet hoặc MOOCCubeX lên VPS. [Nguồn và giới hạn từ phiên trước](../SpaceX-ML-Research-20261226-2252/SOURCES.md).

Theo [kế hoạch](../../.worktrees/ml-quality-shadow-20261226/docs/plan-ml-4-models.md), cần tối thiểu 500 lượt hội thoại gán nhãn, 2.000 đáp án của 50 học viên, 300 học viên có ít nhất 5 ngày học đã chốt và 150 kết quả gợi ý, cùng 1.000 phiên có tương tác hợp lệ với danh mục. Nhắc học cần dữ liệu phản ứng sau 7 ngày. Cần kiểm tra xóa dữ liệu WF-12 và bằng chứng chạy song song đủ 14 ngày. Bộ đếm nằm trong bộ nhớ, sẽ đặt lại khi khởi động dịch vụ. Không thiết lập tự động bật model hay tự thu thập dữ liệu.

## Mã nguồn và khôi phục

Mã ứng dụng nằm trong nhánh local `codex/ml-quality-shadow-20261226`, commit `0347ca1`. Chưa push hoặc gộp vào main. [Hướng dẫn vận hành](../../.worktrees/ml-quality-shadow-20261226/docs/ml-shadow-20261226.md) có vị trí bản phát hành và cách kiểm tra, khôi phục. Khôi phục sẽ bật lại các bản mô phỏng cũ theo cấu hình trước đợt này.

Thư mục này giữ [mã huấn luyện](train.py), [trọng số mới](models), [đối chiếu Node](verify.mjs), [kiểm tra NLU](nlu.mjs) và gói thực tế `revision.tgz`. Chạy lại trong thư mục mới với bản sao dữ liệu đầu vào, thư mục `old`, `tmp` và môi trường Python của phiên trước để giữ nguyên bằng chứng này.
