# Hướng dẫn môi trường, cài đặt và cơ sở dữ liệu PostgreSQL — SpaceX Agent Hub

Tài liệu này hướng dẫn đầy đủ từ bước chuẩn bị môi trường, khởi tạo **PostgreSQL 17 + pgvector** (cả qua **Docker** lẫn **PostgreSQL cài trực tiếp trên Windows + pgAdmin 4**), nạp file SQL toàn bộ 12 database đã kiểm chứng **0 lỗi**, khởi chạy stack bằng Docker Compose, seed dữ liệu mẫu, import workflow n8n, cấu hình 4 model ML (M1–M4) & quản trị quyền đồng ý (M5), và xử lý các lỗi thường gặp.

> **Bảo mật:** Tài liệu không chứa bất kỳ khóa bí mật, mật khẩu thật hay dữ liệu cá nhân nào. Mọi secret được sinh riêng trên từng máy bằng `node scripts/init-deploy-env.mjs`.

---

## 1. Kiến trúc tổng quan

SpaceX Agent Hub (`https://spacex.ap.vn`) gồm:

- **Frontend / BFF:** `apps/admin-portal` (Next.js App Router, React, TypeScript) phục vụ Trang công khai (`/`, `/khoa-hoc`, `/chat`, `/gio-hang`, `/lien-he`), **Cổng học viên** (`/student/*`) và **Cổng quản trị** (`/dashboard/*`).
- **12 dịch vụ backend Node.js 22 (Express + TypeScript):**
  `gateway` (`4000`), `catalog` (`4001`), `identity` (`4002`), `org` (`4003`), `class-schedule` (`4004`), `crm` (`4005`), `automation-bridge` (`4006`), `conversation` (`4007`), `enrollment` (`4008`), `payment` (`4009`), `notification` (`4010`), `reporting` (`4011`).
- **Hạ tầng:**
  - **PostgreSQL 17.11** (`pgvector/pgvector:pg17`) với extension `pgcrypto`, `vector` (`0.8.7` cho `catalog`), `btree_gist` (`1.7` cho `class_schedule`).
  - **RabbitMQ 4** (`rabbitmq:4-management`) cho outbox/inbox sự kiện tin cậy.
  - **n8n 2.46.4** điều phối tự động hóa WF-04 → WF-12.
  - **Caddy 2.10** reverse proxy + TLS tự động trên VPS (`compose.deploy.edge.yml`).
- **ML Runtime (CPU-only, không cần GPU):**
  - **M1 · NLU tiếng Việt** (chạy trong `conversation`) — trích xuất intent/slot hội thoại tư vấn.
  - **M2 · Knowledge Tracing (Rasch v2)** (chạy trong `catalog`) — ước lượng mức thành thạo kỹ năng.
  - **M3a · Duration Estimator** (chạy trong `catalog`) — ước lượng thời lượng học (phút).
  - **M3b · Pace & Reminder Bandit** (chạy trong `catalog`) — đề xuất nhịp học & giờ nhắc tối ưu.
  - **M4 · Course Learning-to-Rank** (chạy trong `catalog`) — xếp hạng khóa học sau lọc cứng SQL.
  - **M5 · Sổ cái quyền đồng ý AI** (lưu tại `crm.crm_ml_consents`) — kiểm quyền trước mỗi lượt suy luận cá nhân hóa M2/M3a/M3b; mọi lỗi/từ chối tự động fallback về quy tắc cũ.

---

## 2. Yêu cầu môi trường

| Thành phần | Phiên bản khuyến nghị | Ghi chú |
| --- | --- | --- |
| Hệ điều hành | Windows 10/11 (x64) hoặc Ubuntu 22.04/24.04 | Docker Desktop dùng chế độ **Linux containers** |
| Node.js | **22+** (đã kiểm trên v24) | Dùng cho portal, service & script khởi tạo |
| npm | **10+** | Quản lý monorepo workspaces |
| Docker & Docker Compose | Docker Engine 24+ / Desktop 4.30+ | Bắt buộc để chạy stack đầy đủ |
| PostgreSQL | **17.x** + `pgvector` | Khuyến nghị dùng image `pgvector/pgvector:pg17` |
| Python | **3.11+** (tùy chọn) | Chỉ cần khi huấn luyện lại mô hình trong `ml/` |
| Git | 2.40+ | Quản lý mã nguồn |

Kiểm tra nhanh trên PowerShell:

```powershell
node -v
npm -v
git --version
python --version
docker --version
docker compose version
```

---

## 3. Cổng mạng & biến môi trường

| Thành phần | Cổng mặc định | Biến / tệp cấu hình |
| --- | ---: | --- |
| Portal production (Docker) | `3130` (`127.0.0.1`) | `PORTAL_PORT`, `PORTAL_ORIGIN` |
| Portal dev (`npm run dev`) | `3000` | `apps/admin-portal/.env.local` |
| Gateway | `4000` | `GATEWAY_URL` |
| Catalog | `4001` | `CATALOG_URL`, `CATALOG_LEARNING_SECRET` |
| Identity | `4002` | `IDENTITY_URL`, `IAM_PRIVATE_KEY_B64` |
| Org | `4003` | `ORG_URL` |
| Class Schedule | `4004` | `CLASS_URL` |
| CRM | `4005` | `CRM_URL`, `ENROLLMENT_CRM_SECRET` |
| Automation Bridge | `4006` | `AUTOMATION_BRIDGE_URL`, `IAM_PUBLIC_KEY_B64` |
| Conversation | `4007` | `CONVERSATION_URL` |
| Enrollment | `4008` | `ENROLLMENT_URL` |
| Payment | `4009` | `PAYMENT_URL`, `PAYMENT_ADAPTER`, `SEPAY_*` |
| Notification | `4010` | `NOTIFICATION_URL`, `NOTIFICATION_OTP_ADAPTER`, `RESEND_API_KEY` |
| Reporting | `4011` | `REPORTING_URL`, `REPORTING_EVENTS_ENABLED` |
| PostgreSQL 17 | `5432` | `infra/.env` (`POSTGRES_PORT`) |
| RabbitMQ / UI | `5672` / `15672` | `infra/.env` (`RABBITMQ_PORT`, `RABBITMQ_UI_PORT`) |
| n8n Editor (nội bộ) | `5680` (`127.0.0.1`) | `-f compose.deploy.editor.yml` |
| Edge HTTP / HTTPS (Caddy) | `80` / `443` | `-f compose.deploy.edge.yml`, `PORTAL_HOST` |

### Sinh tệp `.env` tự động (không ghi tay secret)

```powershell
# Tạo file môi trường deploy riêng (tự sinh khóa IAM Ed25519 & mật khẩu DB/service)
node scripts/init-deploy-env.mjs deploy.env
```

Tệp được tạo tại `.local/deploy/deploy.env`. Trên Linux chạy `chmod 600 .local/deploy/deploy.env`; tuyệt đối **không commit** tệp `.env`.

### Bật cờ ML runtime (tùy chọn)

Mỗi mô hình điều khiển độc lập qua biến môi trường (`off | shadow | on`):

- `ML_MODE_NLU` + `ML_ARTIFACT_DIR_M1` (cho `conversation`)
- `ML_MODE_KNOWLEDGE_TRACING` + `ML_ARTIFACT_DIR_M2` (cho `catalog`)
- `ML_MODE_DURATION_ESTIMATOR` + `ML_ARTIFACT_DIR_M3A` (cho `catalog`)
- `ML_MODE_PACE_REMINDER_BANDIT` + `ML_ARTIFACT_DIR_M3B` (cho `catalog`)
- `ML_MODE_OFFER_RANKER` + `ML_ARTIFACT_DIR_M4` (cho `catalog`)
- `ML_CONSENT_SECRET` (dùng chung giữa `portal`, `catalog`, `conversation`, `crm`)

---

## 4. Cài đặt cơ sở dữ liệu PostgreSQL 17 (Đã kiểm chứng 0 lỗi)

Dự án cung cấp tệp SQL hoàn chỉnh **`infra/sql/spacex-hub-database.sql`** (bản sao: `D:\Downloads\spacex-hub-database.sql`, ~681 KB, không chứa dữ liệu cá nhân hay mật khẩu thật).

### Kết quả kiểm chứng thực tế trên PostgreSQL 17.11 sạch

| Database | Số bảng | Ghi chú |
| --- | ---: | --- |
| `identity` | 12 | Tài khoản, phiên, khóa học viên, máy & audit |
| `org` | 6 | Seed sẵn **6 chi nhánh** (`HCM`, `Q1`, `TD`, `TB`, `BT`, `Q7`) |
| `catalog` | 20 | Extension `vector 0.8.7`; seed **45 khóa học**, **41 gói học** |
| `class_schedule` | 20 | Extension `btree_gist 1.7`; lớp, buổi học, giữ chỗ, lịch giáo viên |
| `crm` | 18 | Hồ sơ, lead, consent & sổ cái quyền đồng ý AI `crm_ml_consents` |
| `conversation` | 9 | Hội thoại web, Messenger, Zalo & phiên tư vấn |
| `enrollment` | 18 | Đăng ký, xác nhận, quyền học & danh sách chờ |
| `payment` | 21 | Yêu cầu thanh toán, ledger, phân bổ, hóa đơn & hoàn tiền |
| `notification` | 11 | Intent, hộp thư portal, mailbox test & lịch sử gửi |
| `automation_bridge` | 7 | Job điều phối n8n, retry & checkpoint |
| `reporting` | 5 | Bảng tổng hợp báo cáo & kinh doanh khóa học |
| `n8n` | 173 | Schema đầy đủ của n8n 2.46.4 |
| **Tổng cộng** | **320 bảng** | **Exit code `0`, `0` lỗi SQL (`psql -v ON_ERROR_STOP=1`)** |

### Cách A — Chạy PostgreSQL 17 bằng Docker (khuyến nghị, đảm bảo có `pgvector`)

```powershell
# 1. Khởi tạo container PostgreSQL 17 + pgvector mới
docker run -d --name spacex-postgres `
  -e POSTGRES_PASSWORD=postgres `
  -p 5432:5432 `
  -v spacex_pgdata:/var/lib/postgresql/data `
  pgvector/pgvector:pg17

# 2. Chờ PostgreSQL sẵn sàng
docker exec spacex-postgres pg_isready -U postgres

# 3. Nạp toàn bộ 12 database & seed sạch (dừng ngay nếu có bất kỳ lỗi nào)
Get-Content -Raw infra/sql/spacex-hub-database.sql | docker exec -i spacex-postgres psql -U postgres -v ON_ERROR_STOP=1 -q

# 4. Kiểm tra danh sách database và extension pgvector
docker exec spacex-postgres psql -U postgres -c "\l"
docker exec spacex-postgres psql -U postgres -d catalog -c "\dx"
```

> **Lưu ý khi nạp trên Windows PowerShell:** Nếu tệp có ký tự tiếng Việt UTF-8, ưu tiên dùng lệnh pipe trực tiếp qua `cmd`:
> `cmd /c "docker exec -i spacex-postgres psql -U postgres -v ON_ERROR_STOP=1 -q < infra\sql\spacex-hub-database.sql"`

### Cách B — PostgreSQL 17 cài trực tiếp trên Windows (`psql` / pgAdmin 4)

1. Cài **PostgreSQL 17** từ trang chính thức và cài thêm extension **`pgvector`** cho PostgreSQL 17 (cần thiết cho database `catalog`).
2. Thêm thư mục `C:\Program Files\PostgreSQL\17\bin` vào biến môi trường `PATH`.
3. Chạy trên **SQL Shell (`psql`)** hoặc **PowerShell**:
   ```powershell
   $env:PGCLIENTENCODING = "UTF8"
   psql -h 127.0.0.1 -p 5432 -U postgres -v ON_ERROR_STOP=1 -f "D:\Downloads\spacex-hub-database.sql"
   ```
4. **Dùng pgAdmin 4 / DBeaver:** Do tệp sử dụng meta-command `\connect`, `\gexec` của `psql` để tạo đủ 12 database trong 1 lần chạy, bạn nên **import bằng `psql`** (dòng lệnh ở trên), sau đó mở **pgAdmin 4** hoặc **DBeaver** kết nối tới `localhost:5432` (user `postgres`) để xem/truy vấn trực tiếp cả 12 database.

> **Lưu ý quan trọng:** Các mật khẩu mặc định `<db>_dev` trong tệp SQL chỉ dành cho môi trường **local/học tập**. Trên server production, `infra/deploy/init-postgres.sh` tự tạo role bằng mật khẩu ngẫu nhiên từ `.local/deploy/deploy.env` và đã bổ sung tạo sẵn `vector` (`catalog`) cùng `btree_gist` (`class_schedule`).

---

## 5. Khởi chạy toàn bộ hệ thống bằng Docker Compose

```powershell
# 1. Cài dependencies để dùng các script khởi tạo
npm ci

# 2. Sinh tệp môi trường deploy
node scripts/init-deploy-env.mjs deploy.env

# 3. Kiểm tra cấu hình Compose
$project = 'spacex-hub'
$file = '.local/deploy/deploy.env'
$compose = @('--env-file', $file, '-f', 'compose.deploy.yml', '-p', $project)
docker compose @compose config --quiet

# 4. Build image ứng dụng (Portal + 12 service backend)
docker compose @compose build portal

# 5. Khởi động toàn bộ stack và chờ tất cả healthy
docker compose @compose up -d --no-build --wait --wait-timeout 600
docker compose @compose ps

# 6. Seed dữ liệu mẫu (admin, khóa học, lớp Python & học viên demo)
docker compose @compose --profile demo run --rm demo-seed

# 7. Import workflow n8n (WF-04 đến WF-12)
node scripts/install-deploy-workflows.mjs $file $project
```

Sau khi hoàn tất:
- Portal công khai: `http://localhost:3130`
- Danh mục khóa học: `http://localhost:3130/khoa-hoc`
- Chat tư vấn AI (M1 NLU): `http://localhost:3130/chat`
- Cổng học viên: `http://localhost:3130/student/login`
- Cổng quản trị: `http://localhost:3130/login`
- Mở n8n editor nội bộ (tùy chọn): thêm `-f compose.deploy.editor.yml`, truy cập `http://127.0.0.1:5680`.

---

## 6. Chạy môi trường phát triển cục bộ (Local Dev)

```powershell
# 1. Copy env hạ tầng (không ghi đè nếu đã có)
if (!(Test-Path infra/.env)) { Copy-Item infra/.env.example infra/.env }

# 2. Bật PostgreSQL, RabbitMQ, Redis local
docker compose --env-file infra/.env -f infra/docker-compose.yml up -d

# 3. Kiểm tra lint, typecheck, test và build
npm run check

# 4. Chạy toàn bộ portal + service local
npm run dev
```

Mở `http://localhost:3000`.

---

## 7. Kiểm tra sức khỏe & xử lý lỗi thường gặp

### Lệnh kiểm tra nhanh

```powershell
# Kiểm tra trạng thái tất cả container
docker compose @compose ps

# Kiểm tra job db-init kết thúc với mã 0
docker compose @compose ps -a db-init

# Kiểm tra log khi có service chưa healthy
docker compose @compose logs --tail 80 portal catalog identity crm conversation notification

# Kiểm tra trạng thái 4 model ML & sổ cái M5 (khi đã đăng nhập giám đốc)
# GET https://spacex.ap.vn/api/ml-status
```

### Bảng xử lý lỗi thường gặp

| Triệu chứng | Nguyên nhân | Cách khắc phục |
| --- | --- | --- |
| `ERROR: extension "vector" is not available` | Cài PostgreSQL bản chuẩn chưa có `pgvector` | Dùng image `pgvector/pgvector:pg17` hoặc cài gói `pgvector` đúng bản PG 17 |
| `ERROR: relation "offer_history" does not exist` | `pg_dump` đặt `search_path = ''` khi chạy trigger | Dùng đúng file `infra/sql/spacex-hub-database.sql` đã sửa `public.offer_history` |
| `ERROR: syntax error at or near "\connect"` | Chạy file SQL trong pgAdmin Query Tool thay vì `psql` | Chạy bằng lệnh `psql -v ON_ERROR_STOP=1 -f spacex-hub-database.sql` |
| `Another next dev server is already running` | Tiến trình dev cũ chưa tắt | Dừng terminal cũ; không xóa `.next/dev/lock` khi server còn sống |
| Cổng `5432` / `3000` / `3130` bị chiếm | Đang có dịch vụ PostgreSQL hoặc Node khác chạy | Đổi `POSTGRES_PORT` trong `infra/.env` hoặc `PORTAL_PORT` + `PORTAL_ORIGIN` |
| `ML status` trả `401` hoặc `403` | Chưa đăng nhập vai trò giám đốc | Đăng nhập `/login` bằng tài khoản `center_director` hoặc `branch_director` |
| Model M2/M3a/M3b báo `NO_CONSENT` | Học viên chưa cấp quyền đồng ý AI (M5) | Học viên vào `/student/cai-dat` → **Quyền đồng ý AI học tập (M5)** → bấm **Cho phép** |
| Email OTP local không về Gmail | Môi trường local dùng `NOTIFICATION_OTP_ADAPTER=synthetic` | Đọc OTP trong DB: `psql -U postgres -d notification -Atc "SELECT body FROM notification_mailbox ORDER BY created_at DESC LIMIT 1"` |

---

## 8. Tài liệu liên quan trong repository

- [Runbook triển khai Docker Compose & VPS](runbook-trien-khai.md)
- [Cổng học viên & LMS](student-portal.md)
- [Kế hoạch kỹ thuật 4 model ML](plan-ml-4-models.md)
- [Kế hoạch lộ trình học cá nhân](plan-lo-trinh-hoc-ca-nhan.md)
- [Triển khai lộ trình học & thương hiệu SpaceX](deploy-study-brand-2026-12-22.md)
