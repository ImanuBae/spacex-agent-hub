# M5 · Quản trị quyền đồng ý và kiểm soát suy luận cho 4 model ML

Nhánh triển khai: `feat/ml-m5-governance-20261225` (base: `origin/main` `a7dd6a8`).
Phạm vi: hoàn thiện cơ chế cho phép, thu hồi, chống replay, kiểm tra lại tại thời điểm suy luận và rà soát WF-12 / audit trên sản phẩm thật (không tạo `/ml-preview`, không chạm checkout, Portal Student/Admin V5, Identity RBAC hay các file adapter M1/M2/M3/M4 của nhóm khác).

> **Lưu ý quan trọng:** Toàn bộ model mặc định ở chế độ **`off`**, không tự cấp consent, không đọc/sửa dữ liệu production, và **WF-12 cho ML CHƯA hoàn thành** (xem mục 5).

## 1. Rà soát hiện trạng tại `a7dd6a8`

| Thành phần | Hiện trạng đã rà soát | Khoảng trống trước M5 |
| --- | --- | --- |
| **Identity** (`services/identity`) | `accounts`, `learner_identities (account_id, learner_id, branch_id, enrollment_id)`, `GET /api/v1/auth/learner` trả về `accountId` và `memberships`. | Chưa có WF-12 handler xóa/ẩn danh tài khoản học viên; giữ nguyên RBAC/OTP/session hiện tại. |
| **CRM** (`services/crm`) | `crm_consents` chỉ có `ADMISSIONS`, `MARKETING`, `COURSE_NOTICES`; `crm_people` có `status`, `merged_into`, `version`; `crm_erasure_tombstones`, `crm_erasure_requests`, `crm_audit`, `crm_operations`. | Chưa có sổ cái consent ML riêng; không được tái sử dụng consent marketing/admissions/course_notices làm consent ML. |
| **Catalog** (`services/catalog`) | `study_account_links`, `study_erased_accounts`, `study_events`, `study_plans`, `interest_views`; M2/M3/M4 adapter được khóa sau `NODE_ENV === "test"` và `dataset === "synthetic"`. | Chưa có cổng kiểm tra consent theo đúng học viên/đợt học/model tại runtime; chưa nằm trong `ErasureService` của WF-12. |
| **Conversation** (`services/conversation`) | `chat_sessions` (`revoked_at`, `expires_at`), `conversations` (`branch_id`, `erased_at`), `POST /api/v1/chat/session` yêu cầu `{ consent: true }` (chỉ là đồng ý phiên chat khách). | Chưa có cổng kiểm tra consent ML riêng cho M1; consent phiên chat khách không phải consent ML. |
| **Contracts / Runtime** | `packages/contracts/src/crm.ts` có `ConsentPurpose` cũ; `packages/ml-runtime` có `MODEL_NAMES` (5 key), `manifest.ts`, `runner.ts`. | Chưa có hợp đồng quyền riêng từng model, tách 3 mục đích `ML_PERSONALIZED_INFERENCE`, `ML_DATA_COLLECTION`, `ML_MODEL_TRAINING`. |

## 2. Ma trận quyền riêng từng model và tách bạch mục đích

### 2.1. 5 model key thuộc 4 nhóm (M1–M4)

| Model key | Nhóm | Dịch vụ | Biến môi trường chế độ (mặc định `off`) |
| --- | --- | --- | --- |
| `nlu` | M1 | `conversation` | `ML_MODE_NLU` |
| `knowledge-tracing` | M2 | `catalog` | `ML_MODE_KNOWLEDGE_TRACING` |
| `duration-estimator` | M3a | `catalog` | `ML_MODE_DURATION_ESTIMATOR` |
| `pace-reminder-bandit` | M3b | `catalog` | `ML_MODE_PACE_REMINDER_BANDIT` |
| `course-ranker` | M4 | `catalog` | `ML_MODE_COURSE_RANKER` |

### 2.2. 3 mục đích đồng ý độc lập

- `ML_PERSONALIZED_INFERENCE`: cho phép suy luận cá nhân hóa trên đúng phạm vi `(personId, branchId, enrollmentId, classId, modelKey)`.
- `ML_DATA_COLLECTION`: cho phép thu thập dữ liệu phục vụ ML cho đúng phạm vi trên.
- `ML_MODEL_TRAINING`: cho phép sử dụng dữ liệu vào huấn luyện model cho đúng phạm vi trên.

**Ràng buộc cứng:**
- `ADMISSIONS`, `MARKETING`, `COURSE_NOTICES` trong `crm_consents` và `{ consent: true }` ở phiên web chat **không bao giờ** cấp quyền cho bất kỳ mục đích ML nào.
- Quyền `ML_MODEL_TRAINING` hoàn toàn độc lập với `ML_PERSONALIZED_INFERENCE` và `ML_DATA_COLLECTION` (xuất dữ liệu huấn luyện phải có cả `ML_DATA_COLLECTION` lẫn `ML_MODEL_TRAINING`).
- Không chấp nhận phương thức tự động (`AUTO`/`DEFAULT`/`IMPLICIT`); API chỉ nhận `STUDENT_PORTAL` (ở route học viên) hoặc `WRITTEN` / `VERIFIED_REPRESENTATIVE` (ở route nhân viên CRM). `ERASURE_SYSTEM` chỉ dùng nội bộ khi hệ thống ẩn danh CRM.

## 3. Thiết kế backend đã triển khai

### 3.1. Contracts (`packages/contracts/src/ml-governance.ts`)
- Giữ nguyên `packages/contracts/src/crm.ts`.
- Bổ sung `MlModelKey`, `MlModelGroup`, `ML_MODEL_DEFINITIONS`, `MlConsentPurpose`, `MlConsentAction`, `MlConsentCaptureMethod`, `MlConsentLedgerMethod`, `MlConsentScope`, `MlConsentRecordInput`, `StudentMlConsentRecordInput`, `MlConsentQuery`, `MlConsentCheckInput`, `MlConsentDenyReason`, `MlConsentDecision`, `MlConsentEventView`, `MlConsentStateView`.
- Ràng buộc cửa sổ hiệu lực bắt buộc (`validFrom < validUntil`, tối đa 366 ngày), chuỗi `expectedScopeSeq` / `priorEventId` / `grantEventId`, và cấm caller truyền timestamp `at`.

### 3.2. Sổ cái & API trong CRM (`services/crm`) + Gateway (`services/gateway`)
- Migration `services/crm/migrations/0005_ml_consents.sql`:
  - Bảng append-only `crm_ml_consents` (khóa ngoại tới `crm_people`), ràng buộc `UNIQUE(person_id, branch_id, enrollment_id, class_id, model_key, purpose, scope_seq)`.
  - Trigger `BEFORE INSERT` kiểm tra `crm_people` (`FOR UPDATE`, cùng `branch_id`, `kind = 'LEARNER'`), chuỗi `scope_seq` đơn điệu, chặn `GRANT` khi có tombstone/yêu cầu xóa chưa `REJECTED`/đã `GRANT`/sai `person_version`/`ERASURE_SYSTEM`, và buộc `REVOKE` khớp chính xác bản ghi `GRANT` hiện hành.
  - Trigger `BEFORE UPDATE OR DELETE` và `BEFORE TRUNCATE` bảo vệ tính append-only.
  - Không lưu thô `statement_text`, chỉ lưu `statement_version` và `statement_sha256`.
- Endpoints:
  - `POST /internal/crm/ml-consents/check` (yêu cầu `x-ml-consent-secret`, fail-closed, `cache-control: no-store`): đánh giá theo đồng hồ máy chủ CRM, xác minh `head_digest` chuỗi băm, `person_version`, `tombstone`, `PRIVACY_LOCKED`, `expectedGrantEventId`, `expectedScopeSeq`, `expectedHeadDigest`, và cửa sổ `[validFrom, validUntil)`.
  - `GET/POST /api/v1/student/ml-consents` (qua Gateway, xác thực `student`): kiểm tra Identity `/api/v1/auth/learner`; khi `GRANT` kiểm tra Enrollment `/api/v1/student/enrollments/:id` phải `ACTIVE`, đúng học viên/chi nhánh/lớp, chưa hết hạn; khi `REVOKE` vẫn cho phép thu hồi sau khi đợt học kết thúc.
  - `GET/POST /api/v1/crm/people/:id/ml-consents` (nhân viên CRM đúng vai trò/chi nhánh): cấm giả mạo `method = 'STUDENT_PORTAL'`; khi `GRANT` xác minh Enrollment `/api/v1/enrollments/:id/entitlement`.
- Chống replay `Idempotency-Key`: nếu khóa cũ không còn là `head` hiện hành (ví dụ sau khi đã `REVOKE`), trả `409 ML_CONSENT_REPLAY_OR_STALE_HEAD`, không bao giờ hồi sinh quyền đã thu hồi.
- Tích hợp `anonymizeCrmSubject` trong `services/crm/src/erasure.ts`: tự động ghi `REVOKE` với `method = 'ERASURE_SYSTEM'` cho toàn bộ scope ML đang `GRANT`, xóa `request_hash` trong `crm_operations` của namespace `ml-consent:<personId>`, và ghi audit `crm.ml_consent.erasure_revoked`.

### 3.3. Cổng suy luận thời gian thực (fail-closed)
- `packages/ml-runtime/src/governance.ts`:
  - `createHttpMlConsentVerifier` gọi `/internal/crm/ml-consents/check` với `redirect: "error"`, timeout chặt, kiểm tra echo toàn bộ scope và từ chối nếu thiếu secret/URL/lỗi mạng.
  - `runAuthorizedModel` kiểm tra mode (`off` thoát ngay), UUID scope, artifact đã verify + khớp `modelName`/`dataset`/`featureSchemaVersion` + cờ `liveEnabled` + `isArtifactAllowed`, kiểm tra quyền `ML_PERSONALIZED_INFERENCE` trước khi suy luận, timeout tối đa `80 ms`, và **kiểm tra lại có ghim `(grantEventId, scopeSeq, headDigest)`**:
    - chế độ `on`: kiểm tra lại ngay trước khi trả prediction (nếu bị thu hồi/hết hạn/thay thế trong lúc chạy thì hủy kết quả và trả `fallback()`).
    - chế độ `shadow`: trả `baseline` ngay, kiểm tra lại trước khi chạy suy luận nền trong `setImmediate`.
  - Log quan sát không chứa PII, không chứa văn bản đầu vào hay giá trị dự đoán.
  - Cung cấp cổng độc lập `authorizeDataCollection`, `authorizeModelTraining`, `authorizeTrainingExport`, `verifyTrainingCohortLineage`.
- `services/catalog/src/ml-governance.ts` (không sửa adapter M2/M3/M4):
  - Kiểm tra `study_erased_accounts` trước, sau đó yêu cầu `study_account_links` trả về đúng **1** `learner_id` cho `(account_id, branch_id)` (thiếu hoặc mơ hồ đều fail-closed `IDENTITY_UNVERIFIED`), rồi xác minh `StudyGrant` còn hạn.
- `services/conversation/src/ml-governance.ts` (không sửa adapter M1):
  - Khẳng định `guestSessionConsentGrantsMl() === false`, kiểm tra `conversations.erased_at IS NULL`, `branch_id` khớp và `chat_sessions.revoked_at IS NULL AND expires_at > clock_timestamp()` trước và sau suy luận.

## 4. Rà soát xóa dữ liệu (WF-12) và Audit

- **Audit đã có:**
  - `crm_audit` ghi nhận `crm.ml_consent.read`, `crm.ml_consent.granted`, `crm.ml_consent.revoked`, `crm.ml_consent.erasure_revoked`.
  - `crm_ml_consents` chỉ chứa ID tham chiếu, hash `statement_sha256`, `head_digest` và metadata hiệu lực — không chứa tên/email/SĐT/nội dung chat hay toàn văn statement.
  - Quan sát runtime trong `ml-runtime` / `catalog` / `conversation` chỉ phát enum kết quả/mã lý do, metadata artifact và `elapsedMs`.
- **WF-12 cho ML CHƯA HOÀN THÀNH.** Các khoảng trống cụ thể còn tồn tại:
  1. `ErasureService` hiện tại (`CRM`, `CONVERSATION`, `ENROLLMENT`, `PAYMENT`, `REPORTING`, `BACKUPS`) **chưa bao gồm `CATALOG`**; Catalog chưa có bảng `erasure_proofs` hay route `/internal/erasure/:id`.
  2. `services/catalog/src/study-insights.ts` trả về `BLOCKED / SHARED_LEARNER_ACCOUNT` nếu một tài khoản gắn nhiều chi nhánh; chưa có quy trình xóa theo phạm vi chi nhánh an toàn.
  3. Catalog chưa có hook `WF12_RESTORE_EXCLUSIONS` khi restore backup cũ (khác với CRM và Conversation).
  4. `services/identity` chưa có handler WF-12 để thu hồi phiên/ánh xạ khi yêu cầu xóa được xác minh.
  5. Chưa có kho lưu trữ/kiểm chứng danh mục artifact, export huấn luyện, cache và backup có chữ ký số để thu hồi/xóa dẫn xuất và tái huấn luyện từ export sạch sau khi xóa.
  6. Chưa chạy kiểm thử PostgreSQL thật (`services/crm/src/postgres.test.ts` với `0005_ml_consents.sql`) và diễn tập WF-12 end-to-end trong Docker ở phiên này (Docker bị cấm chạy song song vì Codex đang build Portal).

## 5. Điều còn thiếu để bật `shadow` / `on` thực tế trên production

1. **Tích hợp nối dây vào adapter M1/M2/M3/M4** (khi nhóm adapter bàn giao xong): gọi `runConversationAuthorizedNlu` / `runCatalogAuthorizedModel` thay cho các seam test-only hiện tại.
2. **Migration DB thật & kiểm thử PostgreSQL:** chạy `0005_ml_consents.sql` trên staging/CI PostgreSQL và chạy `npm run test:crm:db` (kiểm tra trigger `BEFORE INSERT` / `UPDATE` / `DELETE` / `TRUNCATE` và các assertion `schema_migrations = 5`).
3. **Cấu hình bí mật & biến môi trường:** thiết lập `ML_CONSENT_SECRET` (>= 32 bytes), `CRM_URL`, `ENROLLMENT_URL`, và giữ `ML_MODE_*` ở `off` cho tới khi qua cổng duyệt.
4. **Chính sách pháp lý / statement chính thức & UI đồng ý:** phê duyệt nội dung tuyên bố cho từng model × mục đích (thay vì chuỗi test), bổ sung UI thu thập/thu hồi đồng ý trên Student/Admin Portal (ngoài phạm vi task backend này).
5. **Hoàn thiện WF-12 end-to-end:** bổ sung Catalog vào `ErasureService`, triển khai `erasure_proofs` + `WF12_RESTORE_EXCLUSIONS` cho Catalog/Identity, quy trình kiểm chứng xóa/quarantine artifact + export huấn luyện, và diễn tập backup/restore sau erasure.
6. **Chứng nhận artifact & giám sát:** ký số publisher cho artifact `live`, chạy `shadow` đủ thời gian thu thập (ví dụ 14 ngày theo kế hoạch `plan-ml-4-models.md`), kiểm chứng thắng baseline và chốt runbook rollback về `off` trước khi bật `on` từng model.

## Reviewed integration boundary (local only)

- No approved legal consent statement or current authenticated Identity/Enrollment mapping revision was supplied. The production registry is empty; all new GRANT requests and all potentially allowed internal consent checks remain fail-closed outside disconnected test fixtures. Staff assertion strings alone do not prove written/representative evidence. Withdrawal remains available for exact authorized ledger scope without needing a new policy or active enrollment.
- The internal verifier now locks the CRM person and reads erasure/head inside one transaction, checks a fresh database clock after the lock, and denies even a restored ledger grant when current owner authority is absent. This is not a cross-service atomic revocation fence.
- Catalog/Conversation and shared M5 inference/export wrappers are fixture-only; an environment mode, valid secret, consent-like row, or caller-supplied scope cannot enable actual inference or collection. No live adapter mounted. Genuine subject/session/cohort authority, approved policy and UI, artifact lineage/quarantine/restore and current entitlement check still require implementation and acceptance.
- Production migration was not run. The migration source is unchanged from Anti App's reviewed candidate; existing ledger metadata is not a certificate of lawful processing.