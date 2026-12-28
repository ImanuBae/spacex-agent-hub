# Mã train và model đã lưu

Repository chứa mã train, script đánh giá và 15 bộ artifact JSON của ba đợt: baseline, shadow và pilot. Mỗi bộ có manifest cùng trọng số để kiểm tra tính toàn vẹn. Đây là dữ liệu thử nghiệm mô phỏng; các kết quả không xác nhận chất lượng trên học viên thật.

- Mã train chính: SpaceX-ML-Quality-20261226-2329/train.py.
- M3B: SpaceX-ML-Research-20261226-2252/policy.py.
- Mã nghiên cứu và nguồn: SpaceX-ML-Research-20261226-2252/.
- Bộ pilot dùng để lưu trong Docker image: artifacts/pilot-20261227-v1/.
- Baseline và shadow: SpaceX-ML-Quality-20261226-2329/old/ và models/.

Kiểm tra trọng số từ thư mục gốc:

~~~powershell
python ml/verify_artifacts.py
~~~

Mã train dùng thư mục làm việc hiện tại và đường dẫn tương đối giữa các thư mục trong ml/. Giữ nguyên cấu trúc khi khôi phục. Xem requirements.txt của thư mục nghiên cứu để cài dependency Python.

Dữ liệu nghiên cứu gốc, các tập train CSV, môi trường và bằng chứng thực nghiệm được backup riêng trên Google Drive riêng tư. Dữ liệu ngoài repository cần được khôi phục từ gói ml-and-training-data trước khi chạy lại các script phụ thuộc chúng. Không train trực tiếp lên bản trọng số đã lưu vì train.py ghi lại models/.

Các bộ own input nhỏ được giữ cùng source: meta.json, offers.json, m1-second.tsv và expanded_fit_utf8.jsonl. Các nguồn bên ngoài cùng giới hạn sử dụng được ghi trong SOURCES.md. Việc backup riêng không thay đổi các điều kiện đó.

Mặc định ứng dụng vẫn dùng các chế độ ML do cấu hình triển khai quy định. Đưa artifact vào image không tự bật suy luận hay cấp quyền sử dụng dữ liệu.
