# Bộ thu và kiểm định dữ liệu đích cho 4 ML

Tài liệu này dành cho đợt pilot ngoại tuyến, chưa phải bộ dữ liệu train hay đánh giá production. Không lấy dữ liệu cá nhân, không tự tạo nhãn cho người học, không tự gửi thông báo.

## M1 – Hiểu ý định và thông tin trong câu tiếng Việt
- Bộ 66 tình huống đã có ở `space-agent-hub\.local\m1-annotation-pilot-20261226`. Dùng `HUONG-DAN.md` để chuẩn bị phiếu; xem `custodian\HUONG-DAN-PHAN-XU.md` cho bước phân xử thứ ba.
- Người tham gia tự nguyện trả lời bằng cách diễn đạt tự nhiên. Hai người chấm độc lập gán nhãn, không xem dự đoán model hay phiếu của nhau. Người thứ ba giải quyết bất đồng.
- Tách theo nhóm tình huống và người tham gia; không trộn tập đã dùng để đánh giá vào dữ liệu huấn luyện. Pilot 66 là bước hiệu chỉnh rubric, chưa đủ cho mục tiêu ≥500 câu đích có đồng ý và gán nhãn.

## M2 – Mức thành thạo kỹ năng
- Bộ thử 3 câu demo Python và hai phiếu giáo viên trống: `SpaceX-ML-M2-Item-Skill-Pilot-20261226\HUONG-DAN.md`.
- Giáo viên xác nhận mã câu, phiên bản đề và kỹ năng. Không nhập điểm tự dựng hoặc mã người học có thể nhận diện.
- Khi có dữ liệu mục tiêu được phép dùng, cần receipt bài làm đã ghi nhận, mã đợt học, phiên bản render thực từ hệ thống và đối chiếu skill đã duyệt. Không sử dụng kết quả từ dữ liệu demo như năng lực thật.

## M3 – Thời lượng và chính sách nhắc học
- Giao diện thử ghi thời lượng: `m3\reviewed.html`; không tải dữ liệu lên mạng.
- Chỉ dùng với người tự nguyện và mã do người phụ trách cấp. Tổng thời gian chỉ tính khi bấm bắt đầu/tiếp tục và giao diện hiển thị; người tham gia chủ động tạm dừng khi không học.
- JSON xuất ra là bản nháp pilot; xác nhận đóng cục bộ không phải ACK của production. Dữ liệu cần người phụ trách xác minh trước khi dùng.
- M3B cần thử nghiệm nhắc học có đồng ý, phân nhóm hợp lệ, xác suất phân nhóm được lưu và quan sát đủ 7 ngày. Không dùng kết quả trong bộ giả lập làm hiệu quả nhắc học thật.

## M4 – Xếp hạng khóa học
- Giao diện chấm offline: `m4\reviewed_final.html`. Người phụ trách cung cấp slate và metadata đã khóa, hai hash byte gốc và hash canonical riêng; người chấm chỉ xuất phiếu nháp. Kiểm định lại bằng validator trước khi phân xử.
- Bộ kiểm định `SpaceX-ML-Target-Intake-20261226\m4\m4_reviewed.py` yêu cầu danh sách ứng viên đã khóa hash và bằng chứng lọc điều kiện: học phí, lịch, cơ sở và tiên quyết.
- Hai người đánh giá độc lập, không xem nhãn của nhau, đánh giá mức phù hợp 0–3 hoặc không chắc chắn. Không chấm ứng viên không đủ điều kiện; người thứ ba phân xử nếu bất đồng.
- Không coi click/đăng ký là nhãn liên quan đúng. Không dùng thông tin nhận diện người học. Phiếu chấm phải gắn phiên bản Catalog thật được người phụ trách xác minh.
- Ngưỡng pilot không phải ngưỡng chất lượng model. Chỉ đánh giá model trên tập độc lập sau khi nguồn và quyền sử dụng được xác minh.

## Sau pilot
1. Người phụ trách khóa danh sách và phiên bản dữ liệu, xác nhận quyền sử dụng/đồng ý và mục đích sử dụng.
2. Thu dữ liệu và chấm độc lập; kiểm định và phân xử. Không nhập mật khẩu, email, thông tin định danh hoặc dự đoán model vào phiếu.
3. Tách train/dev/test độc lập theo người/nhóm/thời gian và lưu hash. Chỉ chọn ứng viên khi đạt tiêu chí plan và kiểm thử nghiệp vụ.
4. Không thay phiên bản đang chạy khi chưa có bằng chứng đánh giá và điều kiện chuyển phiên bản.

Không có dữ liệu thật hay nhãn học viên được thu trong đợt tạo công cụ này.
