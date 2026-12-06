# N8N readiness — hiện hành 20/11/26

Bản bàn giao N8N‑07/08 có runbook Compose, cấu hình edge và quy trình nghiệm thu từ checkout sạch. Theo dõi kết quả chạy lại và các điều kiện còn mở ở [Nghiệm thu N8N‑07/08](acceptance-n8n-07-08.md).

**N8N‑07 đã kiểm lát cắt báo cáo WF‑11 local**. Ba chỉ số đăng ký và dòng tiền đã đối chiếu Enrollment/Payment theo kỳ Asia/Saigon rồi nối Tổng quan. Edge kiểm lỗi tải, thử lại và quyền chi nhánh qua BFF. Bản sao WF‑11 chạy manual, poll và cron trong project riêng. Canonical inactive. [Định nghĩa, API/DB và evidence](acceptance-portal-wf11.md).

Baseline Portal/WF‑11 đã chốt tại checkpoint `e9a6a9200602`. Đối chiếu lại 25 hash trong index và 191 artifact lịch sử. Hai lượt cô lập kiểm preflight mới cùng ca WF‑09 hoàn phần dư và WF‑11 báo cáo nguồn đều PASS. Các kết quả Portal trên Edge được kế thừa từ receipt trước. N8N‑07 giữ PARTIAL. [Checkpoint và receipt](../workflows/n8n/reporting-evidence.json).

**WF‑12 sự cố và replay đã kiểm local.** Bridge ghi cảnh báo duy nhất cho job DEAD và gán nhóm giám đốc trung tâm. Portal kiểm replay qua Gateway/BFF, phiên hết quyền, xung đột version và kết quả sau reload. Replay sau khi Payment đã ghi chứng từ giữ cùng job/operation key và một chứng từ tổng hợp. [Runbook](runbook-wf12.md) · [Index bằng chứng](../workflows/n8n/wf12-evidence.json).

**Restore local đã diễn tập trên instance sạch.** N8n giải mã được credential test. Bridge tiếp tục job PENDING qua WF‑09 manual, giữ một chứng từ và khớp số tiền/chỗ với nguồn. Đối chiếu xong sau 89,35 giây và kiểm xong replay sau 98,27 giây. [Bài diễn tập và giới hạn](runbook-wf12.md#diễn-tập-backup-và-restore).

**WF‑12 xóa/ẩn danh đã kiểm local theo policy demo.** Lỗi Conversation giữ yêu cầu PROCESSING và chạy lại có thể hoàn tất khi đủ bằng chứng. Enrollment, Payment và bản sao còn retention giữ PROCESSING. Restore bản sao CRM/Conversation cũ áp dụng danh sách loại trừ trước khi mở API. [Runbook](runbook-wf12.md#xóa-và-ẩn-danh-có-bằng-chứng) · [Index](../workflows/n8n/wf12-evidence.json).

**N8N‑07 giữ PARTIAL.** Import theo C12 là ticket riêng. Với Facebook và Zalo, thông tin hiện có chưa đủ xác minh chủ tài khoản, app, quyền hoặc điều kiện webhook. Provider/live cần ủy quyền riêng. Triển khai erasure ngoài fixture tổng hợp cần policy C09 được duyệt và danh mục sao lưu có chủ quản. [Gates C09, C10, C12](product-plan-v3.md#31-c01c12-và-mặc-định-đồ-án).

**N8N-06 ACCEPT_LOCAL**. Đã kiểm WF08–10, Portal nhân viên và học viên, quyền lợi, chỗ, tiền mô phỏng và hai ca SIGKILL. Canonical WF08–10 inactive. [Matrix](acceptance-n8n-06.md), [index](../workflows/n8n/adjustment-evidence.json), [bàn giao](ban-giao-n8n-06.md).

**N8N-05 ACCEPT_LOCAL**. WF04–07 đã nối CRM/Enrollment/Payment/Class và kiểm tổng hợp backend thật. [Matrix](acceptance-n8n-05.md), [index](../workflows/n8n/registration-evidence.json), [bàn giao](ban-giao-n8n-05.md).

<details>
<summary>Snapshot readiness ngày12/11/2026 — giữ nguyên nội dung, TODO và thiếu backend tại thời điểm cũ</summary>

# N8N-05–08 — readiness từ source, 12/11/2026

Phạm vi lượt này: đọc source/contracts và chuẩn bị task; **không triển khai hoặc
activate WF-04–12**. Trạng thái N8N-05–08 vẫn TODO theo
[Product Plan v3](product-plan-v3.md#43-ticket-mới-n8n). Đây không phải nghiệm thu
DB/API của các dependency hoặc cam kết hoàn thành toàn bộ trong một ngày.

## Dependency matrix

| Ticket / workflow | Phần có trong source | Phần còn thiếu để đạt acceptance thật | Task đầu tiên nên giao |
| --- | --- | --- | --- |
| N8N-05 / WF-04–07 | CRM có people/leads/relationships/consent/erasure, Idempotency-Key và version; Catalog có offer/quote/policy; Class có hold/cancel/commit và invariant; Bridge có inbox/job/lease/checkpoint/result; IAM hiện cấp quyền Catalog/Class/Conversation | Chưa có service/contracts nghiệp vụ Enrollment và Payment trong workspace services/contracts hiện hành. CRM chưa nối Conversation/Channel mapping thành command đã xác minh. Chưa có scope/delegation CRM write, Enrollment hoặc Payment; sellable exchange automation vẫn đóng. Chưa có luồng confirmation → enrollment snapshot → hold → QR → matched → commit/reconcile/exception thật | **Đề xuất N8N-05-A:** lát cắt WF-04 từ Conversation đã xác minh sang CRM lead, consent và branch/ownership; bổ sung quyền hẹp, operation lookup/idempotency và API/DB/n8n acceptance. Cần task triển khai riêng; chưa đóng cả N8N-05 bằng lát cắt này |
| N8N-06 / WF-08–10 | Có API Class plan, Enrollment adjustment, Payment synthetic, IAM learner OTP, Notification và Portal. Bản canonical inactive có manifest riêng. | Kiểm chứng chéo Class/Enrollment/Payment/Notification, migration, bù trừ, browser và affected regression được theo dõi theo từng ca | [Matrix expected/actual](acceptance-n8n-06.md), [bàn giao](ban-giao-n8n-06.md) |
| N8N-07 / WF-11–12 | CRM có erasure request và task ghi nhận từng nơi; Bridge có DEAD/replay/lease/recovery; packages/messaging có outbox/inbox | Chưa có Reporting/read model và import mapping/provenance/restore được kiểm. CRM erasure task chưa tự xóa ở Conversation/Enrollment/Payment/Reporting/Backups. Chưa có kết quả xử lý/suppression/retention xuyên các nguồn | Đề xuất chuẩn bị schema projection/checkpoint và erasure target contract; kiểm rebuild/replay trước khi mở import hoặc thao tác xóa. Không báo COMPLETED khi task ngoài CRM chưa có proof |
| N8N-08 / hạ tầng và evidence final | Compose pin image, DB/key/role test riêng, isolation, clean import và inactive execution smoke; registry/manifest và hash evidence | VPS/domain/HTTPS, quyền kênh/provider và chi phí chưa được cấp cho rollout trong nhiệm vụ hiện tại. Chưa chứng minh clean restore đầy đủ DB + credential key + jobs/broker, load/RPO/RTO/SLA và final evidence của N8N-05–07 | Chuẩn bị inventory/restore acceptance và runbook từ source; chỉ triển khai hạ tầng/dịch vụ ngoài local khi có task/quyền/đầu vào tương ứng. Export workflow hoặc giữ volume không là restore PASS |

## Những giới hạn phải giữ khi giao task tiếp

- N8N-05 trong plan phụ thuộc CRM/Enrollment/Payment/Class và N8N-02/03; không
  cần đợi N8N-04 để **chuẩn bị** phần độc lập. Nhưng nhiệm vụ hiện tại chỉ cho
  triển khai N8N-03/04 và rà readiness N8N-05–08, không mở các WF khác.
- IAM `MachineAudience`, `MachineScope`, `DomainOperation` và `JobOperation`
  hiện không có các operation ghi CRM/Enrollment/Payment/Notification/Reporting.
  Thêm workflow JSON không tạo ra quyền hoặc dependency còn thiếu.
- Tái dùng Class confirmation/approval và Bridge fencing như pattern, không
  tuyên bố chúng đã cấp quyền cho domain khác. API nguồn vẫn phải giữ invariant,
  version, idempotency/result lookup và business/audit/outbox đúng transaction.
- Dữ liệu tổng hợp và mail sink/sandbox có nhãn dùng để phát triển; giao dịch,
  gửi tin thật, provider terms/consent và production là các gate riêng.

## Acceptance tối thiểu cho task N8N-05-A được đề xuất

1. API nguồn xác minh conversation/guest hoặc staff session, branch, consent,
   identity mapping và ownership; n8n/LLM không tự khai actor hoặc consent.
2. CRM nhận command bằng quyền hẹp; tạo/nhận lead idempotent theo payload,
   kiểm quyền/version/consent ở boundary thực; lookup đối soát khi timeout.
3. Event redelivery, hai worker, stale/revoke/cross-branch và dependency error
   không tạo hồ sơ/lead hoặc audit/outbox trùng; DB và n8n thật có proof.
4. Caller/Portal liên quan đọc đúng kết quả bền, phân biệt lead với Enrollment;
   không báo đã đăng ký, giữ chỗ hoặc thanh toán. Không thay API nghiệp vụ bằng stub.

Đây là đề xuất để người dùng giao phạm vi triển khai tiếp theo, không là quyền
tự mở WF-04 trong lượt đang làm.

## Source đã đối chiếu

- [Ticket/dependency và acceptance N01–N12](product-plan-v3.md#43-ticket-mới-n8n),
  [đặc tả WF-04–12](n8n-workflows.md#3-đặc-tả-12-workflow).
- [CRM API và giới hạn integration](../services/crm/README.md),
  [CRM contracts](../packages/contracts/src/crm.ts).
- [Class API/invariants](../services/class-schedule/src/app.ts),
  [Class command runbook](../services/class-schedule/README.md).
- [IAM scopes/operations hiện có](../packages/contracts/src/machine.ts),
  [Bridge recovery](../services/automation-bridge/README.md).
- Workspace hiện có services: identity, org, catalog, class-schedule, crm,
  automation-bridge, conversation, gateway. Đã kiểm danh mục source; không chạy
  acceptance Enrollment/Payment/Notification/Reporting hoặc thử gate bên ngoài.

</details>
