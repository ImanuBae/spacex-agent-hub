# Nguồn và phạm vi sử dụng

Đợt nghiên cứu ngoại tuyến của SpaceX Agent Hub ngày 26/12/2026 lưu dữ liệu trên ổ D. Không phát hành lại dữ liệu hoặc trọng số. Các tệp `data/*.source.json` lưu URL và mã SHA-256. Bản chiếu chỉ lưu trường cần dùng. Khi nguồn thay đổi, phải tách đợt chạy mới.

| Nguồn | Nội dung sử dụng | Giới hạn |
|---|---|---|
| [MASSIVE của Amazon Science](https://huggingface.co/datasets/AmazonScience/massive) của FitzGerald và cộng sự, 2022 | Chỉ lấy tần suất cụm ngày, giờ và địa điểm từ 11.514 câu tiếng Việt thuộc tập train. Bản Parquet `ed58ac42`. | CC BY 4.0. Gán nhãn NLU đa ngôn ngữ, khác phạm vi tư vấn khóa học. |
| [EdNet của Choi và cộng sự](https://github.com/riiid/ednet) và [bản Parquet do mgor lưu](https://huggingface.co/datasets/mgor/EDNet) | Dùng bảng câu hỏi chính thức và hai phần đầu của KT1 ở phiên bản `2e0fb7f2`. Bản ZIP đầy đủ của Google Drive hết hạn mức tải. Hai phần Parquet khớp SHA-256 do kho công bố. | CC BY-NC 4.0, chỉ nghiên cứu phi thương mại. Dùng nhãn đầu tiên trong bộ thẻ của mỗi câu. Học tiếng Anh khác với kỹ năng lập trình. |
| [MOOCCubeX của Yu và cộng sự, THU-KEG, CIKM 2021](https://github.com/THU-KEG/MOOCCubeX) và [đặc tả trường dữ liệu](https://github.com/THU-KEG/MOOCCubeX/blob/main/docs/user-en.md) | M4 giữ thứ tự ẩn danh, mã khóa, ngày đăng ký, loại lượt đăng ký lặp và chỉ lấy chuỗi có ít nhất hai mục ban đầu. M3A tính thời gian phát từ các đoạn xem của 120.000 chuỗi đầu. | Kho dữ liệu phục vụ nghiên cứu. Chưa xác nhận quyền khai thác thương mại. Không lưu hồ sơ gốc hay đưa thông tin cá nhân vào đặc trưng. Số mã đăng ký quan sát được có thể khác số khóa trong danh mục. |
| [Open University Learning Analytics Dataset của Kuzilek, Hlosta và Zdrahal](https://archive.ics.uci.edu/dataset/349/open+university+learning+analytics+dataset) | Dùng đăng ký, độ dài học kỳ và ngày có hoạt động trên môi trường học trực tuyến. | CC BY 4.0. Không sử dụng bảng nhân khẩu học. Không có phân nhóm giờ nhắc hay tỷ lệ ẩn. |
| Catalog của dự án, `GET /api/v1/public-offers` | Danh sách 34 tên khóa học công khai trong `data/catalog-20261226.json`. | Chỉ dùng từ vựng. Không có nhãn ý định học viên. |
| Bộ cũ `../SpaceX-ML-M1-Fit-Expansion-20261225-2334/expanded_fit_utf8.jsonl` | 157 câu mô phỏng đã qua kiểm tra định dạng, xác minh mã băm trước khi đọc. | Không dùng các nhóm câu bị loại, dữ liệu pilot hoặc bộ test trong repo để train. |

Nguồn đã xem nhưng không đưa vào train gồm [ViRe-EduCoQA](https://huggingface.co/datasets/longstnguyen/vire-educoqa) do cần đăng ký quyền nghiên cứu và [dữ liệu nhắc học Duolingo](https://research.duolingo.com/) do kho Harvard trả HTTP 403. Mô tả công khai của Duolingo theo dõi phản ứng trong hai giờ, chưa đáp ứng yêu cầu theo dõi đủ bảy ngày kèm số bài hoàn thành và tỷ lệ ẩn.

## Cách kiểm tra lại

Chạy từ thư mục này trên máy đã dùng để train. Lệnh sau đọc lại mã băm, nạp trọng số, chạy kiểm tra hồi quy của bộ chấm M1 và so sánh điểm M3B với mã TypeScript đã biên dịch trong worktree `prod-v5-motion-ml-on-20261226`. Lệnh ghi lại `runs/verification.json`, không train lại.

```powershell
$env:PYTHONUTF8 = '1'
.\.venv\Scripts\python.exe -B verify.py
```

Các script dùng Python 3.11 và thư viện trong `requirements.txt`. Khi tái lập, dùng thư mục mới có `data`, `runs` và `tmp`, giữ nguyên dữ liệu nguồn đã khóa, mã nguồn và đường dẫn tương đối tới bộ M1 cũ. Chạy lần lượt `m1.py`, `m1.py --v2`, `ednet.py`, `adaptive.py`, `adaptive2.py`, `video.py`, `m3b.py`, `policy.py`, `m4.py`, `m4.py --v2`. Hai tệp `runs/*-first.py` giữ bản mã đã chạy của M1 và M4 vòng đầu. Đối với M4, `m4-replay.log` là lần chạy hoàn tất sau khi sửa đo độ trễ theo danh sách 60 khóa, có kiểm tra mã băm trọng số trùng lần đầu. Các tập đã chấm chỉ dùng để tái lập, không dùng tiếp để chọn tham số.
