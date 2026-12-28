# Khôi phục bản lưu dự án

Bản lưu gồm ba phần được kiểm tra riêng: source và artifact ML trong GitHub, image ứng dụng trong GHCR, cùng dữ liệu riêng trong thư mục backup Google Drive của chủ dự án.

## Source và model

~~~powershell
git clone https://github.com/ImanuBae/spacex-agent-hub.git
cd spacex-agent-hub
git checkout archive-20261228-final
npm ci
python ml/verify_artifacts.py
npm run check
~~~

Mã train, baseline, shadow và pilot được giữ trong ml/. Dữ liệu nghiên cứu đầy đủ nằm trong gói backup riêng. Khôi phục ml-and-training-data.tar.gz vào thư mục dự án trước khi tái lập các đợt nghiên cứu. Không train lại vào các thư mục trọng số đã lưu.

## Dữ liệu riêng

Tải toàn bộ các phần backup, backup-index.json và assemble_backups.py từ Drive riêng tư vào cùng một thư mục. Chạy assemble_backups.py để kiểm tra từng phần và ghép lại archive. Script phải kiểm tra checksum toàn bộ archive trước khi giải nén.

Các gói có vai trò khác nhau:

- ml-and-training-data chứa dữ liệu train, kết quả và các đầu vào local.
- pending-worktree-files cùng git-history-and-patches giữ những bản chưa commit và lịch sử cũ.
- local-evidence-and-config giữ bằng chứng và cấu hình local.
- docker-volumes chứa archive từng volume, metadata và cấu hình container.
- docker-images chứa image gốc và bản chụp lớp ghi của các container đang dừng.

Các gói private-environment, worktree-private-config, cấu hình container và image chụp có thể chứa khóa hoặc thông tin đăng nhập. Giữ các tệp đó trong vùng lưu trữ riêng tư. Không commit chúng vào repository.

## Docker

Image GHCR được publish bằng CI sau khi kiểm thử đạt. Chọn tag archive-20261228 hoặc digest được ghi trong backup-index.json. Nếu package cần đăng nhập, dùng tài khoản có quyền đọc package.

~~~powershell
$env:HUB_IMAGE = "ghcr.io/imanubae/spacex-agent-hub:archive-20261228"
$env:HUB_PULL_POLICY = "missing"
docker compose --env-file <tep-env-da-khoi-phuc> -f compose.deploy.yml pull
~~~

Chỉ chạy dịch vụ sau khi khôi phục dữ liệu và cấu hình đúng phạm vi. Không bật lại n8n, lịch gửi tin hoặc các provider thật ngay khi thử restore.

Để kiểm tra volume trên máy khác, tạo volume mới với tên riêng, giải nén bằng tar trên Linux và đối chiếu archive trước khi sử dụng. Archive giữ UID, GID và metadata Linux. Tệp docker-private-volumes.json ghi tên và driver gốc. Tệp docker-private-containers.json cùng container-snapshots.json ghi image, biến môi trường, mount, lệnh chạy và ánh xạ bản chụp.

Một số container cũ từng dùng thư mục D:/sah-submission-026c873. Khi phục hồi ở đường dẫn mới, sửa bind mount theo docker-bind-files.json và vị trí source hiện tại. Không dùng lại đường dẫn cũ mà chưa kiểm tra.

Image riêng của container được lưu trong Docker image archive trên Drive. Dùng docker load để nạp lại khi cần phục hồi đúng trạng thái container cũ, thay vì thay nó bằng image ứng dụng mới.

## Kiểm tra trước khi mở lại hệ thống

- Đối chiếu checksum của source, trọng số và các archive đã ghép.
- Kiểm tra PostgreSQL đọc được database, số lượng bản ghi và các bảng nghiệp vụ.
- Kiểm tra n8n giải mã được credential với đúng khóa cũ.
- Giữ các workflow và tác vụ gửi tin ở trạng thái dừng trong lúc nghiệm thu.
- Đối chiếu số tiền, trạng thái thanh toán, chỗ học và dữ liệu tiến độ trước khi nhận giao dịch mới.

Các bản trên GitHub và GHCR phục vụ việc khôi phục. Việc publish bản lưu không triển khai thay đổi lên VPS.
