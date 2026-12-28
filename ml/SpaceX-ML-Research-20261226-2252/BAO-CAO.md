# Kết quả huấn luyện bốn model SpaceX Agent Hub

**Ngày 26/12/2026, giờ Việt Nam.** Đã train cả bốn nhóm. Chưa có bản nào đủ bằng chứng để triển khai cho học viên. Đợt này chỉ lưu kết quả trên ổ D, giữ nguyên các dịch vụ trên VPS.

| Thành phần | Bằng chứng ngoài hệ thống | Kết luận theo [kế hoạch](../../docs/plan-ml-4-models.md) |
|---|---|---|
| M1, hiểu tiếng Việt | Trên cùng 88 câu thử, Macro-F1 ý định tăng từ 0,7225 lên 0,8718. F1 trích xuất tăng từ 0,5085 lên 0,6102. | Chưa đạt 0,92 và 0,88. Chưa có tập hội thoại thật được gán nhãn độc lập. |
| M2, dự đoán câu trả lời | AUC 0,7275 và Brier 0,2030 trên 99.896 lượt trả lời EdNet của 1.092 người học. | Vượt ngưỡng AUC 0,72 và Brier thấp hơn các đối chứng trên nguồn ngoài. Chưa xác minh mức độ thành thạo từng kỹ năng ở SpaceX. |
| M3A, thời lượng | MAE xem video 51,85 giây so với 83,28 giây của trung bình chung. | Giảm 37,74% so với trung bình, chỉ 2,26% so với trung vị theo video. Thiếu thời lượng học chủ động do hệ thống xác nhận. |
| M3B, nhịp và giờ nhắc | Sai số dự báo số ngày có hoạt động tuần tới giảm 14,26%. Thử nghiệm chọn giờ nhắc chỉ có dữ liệu mô phỏng. | Chưa đủ dữ liệu thật để đo tác động của nhắc học. |
| M4, xếp hạng khóa học | Trên 24.000 lượt dự báo đăng ký theo tháng, NDCG@3 tăng 21,92% và MRR tăng 18,77% so với đối chứng mạnh nhất. | Vượt ngưỡng tăng 8% cho cả hai chỉ số trên MOOCCubeX. Chưa có kiểm định với truy vấn, điều kiện đăng ký và danh sách khóa thật của SpaceX. |

## M1 cần cải thiện khả năng nhận ra mục tiêu học

Vòng hai dùng 4.432 câu huấn luyện mô phỏng, 464 câu phát triển và 88 câu thử mới. Bộ thử có 8 câu cho mỗi ý định. Các câu do cùng trợ lý biên soạn, chưa có người chấm độc lập. Từ điển lấy thêm 34 tên khóa công khai và thống kê cụm thời gian, địa điểm từ tập train của [MASSIVE](https://huggingface.co/datasets/AmazonScience/massive). Đây là nguồn từ vựng, không phải 11.514 hội thoại học viên có nhãn.

Bản mới phân loại đúng 77/88 câu. Trong 37 cụm thông tin cần tìm, model xác định đúng cả loại lẫn ranh giới của 18 cụm, dự đoán thừa hoặc sai 4 cụm. Chỉ nhận đúng 4/12 mục tiêu học, 1/4 thông tin nền và 1/3 khung giờ rảnh. Bộ nhận diện tự động ban đầu đếm 5 câu phủ định. Rà soát thủ công bổ sung thành 10 câu. Khi nạp lại trọng số, cả 10 đều không chuyển nhầm cho nhân viên. Câu số 83 hỏi về xổ số bị gán nhầm ý định chuyển nhân viên. Không có tin nhắn nào được gửi.

[Xem điểm M1](runs/m1-v2.json) · [Kết quả theo từng loại thông tin](runs/slot-breakdown.json) · [Bộ thử 88 câu](m1-second.tsv)

## M2 có hai phép đánh giá riêng

Mô hình dự báo đúng sai dùng 725.103 lượt train và 60.935 lượt phát triển. Các nhóm dùng tính thống kê câu hỏi, train, phát triển và kiểm thử tách theo người học và thời gian. Brier của model là 0,2030 so với 0,2361 theo nhóm kỹ năng, 0,2380 theo luật hai lần sai và 0,2170 theo từng câu. Điểm của [EdNet](https://github.com/riiid/ednet) và ProgFeed trong lần nghiên cứu trước đo trên hai bộ câu hỏi khác nhau nên không so trực tiếp.

Ở lần thử chọn câu theo độ khó, trên 2.603 người học, 7 câu cho sai số phân nhóm 45,18% so với 46,40% khi chọn ngẫu nhiên. Khoảng tin cậy của chênh lệch còn chứa 0.

Lần thứ hai ưu tiên câu hỏi phân biệt trình độ tốt, sử dụng 5.667 câu đã hiệu chỉnh. Trên 4.637 người học khác, sai số khi dùng 7 câu là 40,35% so với 41,35% khi chọn ngẫu nhiên. Chênh lệch giảm khoảng 1,00 điểm phần trăm, khoảng tin cậy 95% chưa hiệu chỉnh cho nhiều phép so sánh từ 0,15 đến 1,84 điểm. Với 5 và 6 câu, khoảng tin cậy vẫn chứa 0.

Hai lần thử đều phát lại câu trả lời đã có. Mỗi người có 20 câu làm tập lựa chọn, dùng 30 câu sau làm chỉ báo trình độ. Hai cách chọn dùng cùng cách chấm trong mỗi lần thử. Nhóm ngẫu nhiên chạy với 40 hạt khởi tạo. Kết quả không chứng minh hiệu quả của một bài kiểm tra thích ứng trực tiếp.

[Dự đoán đúng sai](runs/m2.json) · [Thử theo độ khó](runs/m2-adaptive.json) · [Thử theo khả năng phân biệt](runs/m2-adaptive-v2.json)

## M3A và M3B cần dữ liệu khác nhau

M3A dùng 82.931 lượt xem để train, 11.775 lượt để chọn cấu hình và 14.693 lượt xem của 1.603 người để đánh giá. Các mã video đổi theo học kỳ nên lần thử chia qua hai kỳ dừng trước khi huấn luyện. [Quy trình thay thế](video-notes.md) giữ nguyên ngưỡng số mẫu, dùng các giai đoạn kế tiếp của cùng kỳ và tách người xem. Mô hình chỉ ước lượng tổng thời gian phát trong 24 giờ đầu, sau khi tính tốc độ và loại khoảng trùng. Sai số trên tập phát triển khoảng 169 giây, khác nhiều so với tập kiểm thử, nên cần kiểm tra thêm khi đổi học kỳ. Một phép đo khác trên 99.792 lượt làm bài EdNet cho MAE 6,32 giây, giảm 32,39% so với trung vị từng câu.

M3B học từ lịch sử truy cập [OULAD](https://archive.ics.uci.edu/dataset/349/open+university+learning+analytics+dataset). Trên 137.466 tuần của 4.226 người học, dự báo lệch 1,006 ngày thay vì 1,174 ngày khi dùng số ngày của tuần trước. Đó là ngày có hoạt động trên hệ thống, không xác nhận số bài đã hoàn thành.

Thử nghiệm chính sách tách riêng dùng 120.000 tình huống mô phỏng để train, 30.000 để phát triển và 100.000 để chấm. Với 9 lựa chọn, điểm thưởng tăng 0,1114 theo IPS và 0,1145 theo DR so với luật 70%/90% và giờ nhắc 20 giờ. Kết quả mô phỏng cho thấy số bài riêng biệt tăng và tỷ lệ ẩn giảm. Chưa có bằng chứng về tác động thực tế, không dùng kết quả này để đổi lịch học.

[Thời gian xem](runs/m3a-video.json) · [Thời gian làm bài](runs/m3a.json) · [Hoạt động tuần tới](runs/m3b-activity.json) · [Chính sách mô phỏng](runs/m3b-policy.json)

## M4 dự báo đăng ký trong tháng tiếp theo

Từ [MOOCCubeX](https://github.com/THU-KEG/MOOCCubeX), đợt này dùng 9.675.492 dòng đăng ký đã lọc, thuộc 1.198.696 chuỗi. Dữ liệu chỉ giữ mã thứ tự ẩn danh, ngày và khóa. Train tháng 2 đến tháng 7/2020, chọn cấu hình tháng 8 và tháng 9, kiểm tra tháng 10 và tháng 11. Tạo tối đa 60 ứng viên từ lịch sử trước tháng dự báo. Không chèn khóa được chọn vào danh sách sau khi đọc kết quả.

Vòng đầu chưa đạt. Vòng hai bổ sung quan hệ giữa các khóa thường được đăng ký cùng nhau và xu hướng 14, 60 ngày. Khi đánh giá vòng hai, đã loại 9.907 người từng xuất hiện trong tập kiểm tra đầu. NDCG@3 tăng từ 0,06725 lên 0,08199 và MRR từ 0,10840 lên 0,12875. Các tỷ lệ tăng là tương đối. Chỉ 13.050/24.000 danh sách có ít nhất một khóa trùng đăng ký sau đó. Các danh sách bỏ lỡ đều nhận 0 điểm. Tăng độ phủ của bước lấy ứng viên là việc cần làm trước khi kỳ vọng chất lượng xếp hạng cao hơn.

[Vòng đầu](runs/m4.json) · [Vòng hai](runs/m4-v2.json) · [Cách tách dữ liệu](m4-notes.md)

## Điều kiện sử dụng thật

Sổ đồng ý trên VPS tại thời điểm kiểm tra chỉ có ba quyền suy luận, không có quyền thu thập hoặc huấn luyện. Đợt này chỉ đọc số liệu tổng hợp về quyền và danh mục công khai. Các số bên dưới là ngưỡng của dự án, không phải thống kê người dùng hiện tại.

| Nhóm | Dữ liệu đích cần có |
|---|---|
| M1 | Tối thiểu 500 lượt trò chuyện tiếng Việt đã ẩn danh, có quyền sử dụng và nhãn được rà soát độc lập. |
| M2 | Tối thiểu 2.000 lượt trả lời gắn kỹ năng từ 50 người, có phiên bản đề và kết quả đã ghi nhận. |
| M3 | Tối thiểu 300 người có 5 ngày đã chốt, 150 kết quả gợi ý, thời lượng chủ động hợp lệ. Với nhắc học cần xác suất phân nhóm, bằng chứng đã gửi, tỷ lệ ẩn và số bài riêng biệt hoàn thành sau 7 ngày. |
| M4 | Tối thiểu 1.000 phiên tìm kiếm hoặc xem gói có tương tác hợp lệ, danh sách đủ điều kiện tại thời điểm hiển thị và kết quả đã đối chiếu. |

Kế hoạch còn yêu cầu kiểm tra quyền xóa dữ liệu, đo độ trễ trên cấu hình tương đương VPS và chạy song song ở chế độ shadow ít nhất 14 ngày. Phiên này không đổi cấu hình, chưa bắt đầu shadow và không lên lịch tự động. Các mô hình LightGBM, SVM và CRF là bản nghiên cứu cục bộ. Cần chuyển định dạng và kiểm tra đầu vào trước khi dùng trong dịch vụ. Riêng mô hình dự báo M2 đã chiếm 367.566 byte, vượt dự kiến 50 KB trước khi tính thêm bảng tra cứu.

## Kiểm tra kỹ thuật

Đã nạp lại trọng số, đối chiếu mã băm, kiểm tra phép tính cho 9 hành động M3B bằng mã Node.js và từ chối hai đầu vào sai. Độ trễ p95 cục bộ khoảng 3,71 ms với M1, 0,21 ms với M2, 0,12 ms với M3A video và 1,12 ms khi M4 chấm 60 ứng viên. Các phép đo cây chỉ tính thời gian dự đoán trên đặc trưng có sẵn. Bảy tệp kiểm thử của mã hiện có tại commit `e62a636` qua 123/123 ca. Kết quả này chưa kiểm tra tích hợp bộ trọng số mới trên VPS.

[Biên bản kiểm tra](runs/verification.json) · [Log kiểm thử](regression.log) · [Nguồn, giấy phép và cách tái lập](SOURCES.md) · [Quy trình ban đầu](protocol.md) · [Bộ thu thập pilot đã có](../SpaceX-ML-Pilot-Collection-20261226/HUONG-DAN-PILOT.md)
