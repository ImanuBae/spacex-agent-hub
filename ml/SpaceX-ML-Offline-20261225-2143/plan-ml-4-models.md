# Kế hoạch kỹ thuật xây dựng 4 model ML

**Trạng thái** · Đề xuất kỹ thuật để chốt trước khi triển khai. Chưa sửa mã ứng dụng, chưa thêm thư viện, chưa huấn luyện model.

Tài liệu này cụ thể hóa kiến trúc, dữ liệu, thuật toán, chỉ số đánh giá và thứ tự triển khai cho cả **4 model ML** phục vụ hệ thống tư vấn và cá nhân hóa lộ trình học của SpaceX Agent Hub. Kế hoạch nối tiếp trực tiếp [kế hoạch lộ trình học cá nhân](plan-lo-trinh-hoc-ca-nhan.md) và [kế hoạch sửa tư vấn & tự động hóa bài tập](plan-testsprite-lo-trinh-bai-tap.md), không thay đổi các quy tắc nghiệp vụ an toàn đang có.

## 1. Nguyên tắc kiến trúc và ranh giới an toàn

1. **Train offline, chạy suy luận nhẹ trên CPU.** Toàn bộ mã huấn luyện Python 3.11 nằm trong thư mục `ml/` (tách ngoài `workspaces` của [package.json](../package.json) để không ảnh hưởng `turbo run check`). Khi chạy thật, các service Node.js nạp artifact đã kiểm chứng bằng `onnxruntime-node` (chỉ bật CPU) hoặc bộ suy luận trọng số JSON thuần TypeScript; không dựng Python HTTP server và không yêu cầu GPU trên VPS.
2. **Ba chế độ `off | shadow | on` và fallback tức thì.** Mỗi model có biến môi trường riêng, mặc định `off`. Timeout suy luận chặt (tối đa 80 ms/lượt). Ở chế độ `shadow`, hệ thống vẫn trả kết quả từ quy tắc hiện có và chỉ ghi log so sánh không chứa dữ liệu cá nhân. Khi artifact lỗi, thiếu file, quá timeout hoặc độ tin cậy thấp, luồng chính tự rơi ngay về quy tắc hiện có (`learner.ts`, `study-rules.ts`, `study-schedule.ts`, `offer-search.ts`).
3. **ML không nắm quyền quyết định dữ liệu sự thật.** Model chỉ trích xuất cấu trúc, ước lượng xác suất thành thạo/thời lượng hoặc xếp hạng lại ứng viên. Máy chủ tiếp tục giữ toàn quyền xác thực học phí, lịch lớp, quyền học, khóa tiên quyết, đánh dấu hoàn thành bài và yêu cầu học viên xác nhận mọi thay đổi lịch học.
4. **Tách bạch `synthetic` / `live` và bảo vệ dữ liệu cá nhân.** Giữ đúng quy ước cột `dataset` trong [0007_insights.sql](../services/catalog/drizzle/0007_insights.sql): dữ liệu mô phỏng chỉ dùng để phát triển, kiểm thử và tạo bản mẫu ban đầu, tuyệt đối không trộn vào báo cáo thật. Không đưa tên, email, số điện thoại, OTP, địa chỉ IP hoặc nội dung ghi chú tự do vào đặc trưng huấn luyện hay log `shadow`. Mọi bảng trạng thái học viên mới phải nối vào quy trình xóa dữ liệu WF-12 (`study_erased_accounts`).
5. **Chỉ bật `on` khi thắng baseline quy tắc.** Mỗi model phải vượt đường cơ sở hiện có trên tập kiểm thử holdout không rò rỉ dữ liệu, giữ nguyên 100% các bộ test hồi quy liên quan và đạt ngưỡng độ trễ CPU mục tiêu trước khi chuyển từ `shadow` sang `on`.

## 2. Kiến trúc thư mục, runtime CPU và vòng đời artifact

### 2.1. Bố cục mã nguồn dự kiến

```text
ml/                         # Python 3.11 — ngoài npm workspaces, chỉ chạy offline
  pyproject.toml            # Phụ thuộc train/export cố định phiên bản
  shared/
    manifest.py             # Đọc/ghi & ký SHA-256 cho manifest.json
    export_pg.py            # Xuất dữ liệu read-only từ PostgreSQL (dataset='live', ẩn danh)
    metrics.py              # Hàm đánh giá chuẩn & kiểm tra chống leakage
  nlu/                      # Model #1: sinh dữ liệu mẫu, train 1A/1B, export ONNX
  knowledge_tracing/        # Model #2: giả lập persona, ước lượng EM BKT + 1PL-IRT
  pace_reminder/            # Model #3: duration LightGBM + contextual bandit
  course_ranker/            # Model #4: LightGBM LambdaRank
  artifacts/                # Lưu artifact theo <model>/<version>/ (không commit file lớn)

packages/ml-runtime/        # Gói TypeScript nội bộ dùng chung cho Conversation & Catalog
  src/
    manifest.ts             # Xác thực schema manifest.json & SHA-256
    runner.ts               # Quản lý chế độ off | shadow | on, timeout, fallback, metric
    onnx-cpu.ts             # Wrapper nhẹ cho onnxruntime-node (lazy load)
    tree-eval.ts            # Đánh giá cây quyết định JSON (LightGBM) thuần TypeScript
    shadow-log.ts           # Ghi log so sánh ẩn danh PII
```

### 2.2. Chuẩn `manifest.json` cho mỗi artifact

Mỗi phiên bản model xuất ra gồm file trọng số (`model.onnx` hoặc `weights.json`) kèm một tệp `manifest.json` với các trường bắt buộc:

| Trường | Ý nghĩa |
|---|---|
| `modelName` | Một trong `nlu`, `knowledge-tracing`, `duration-estimator`, `pace-reminder-bandit`, `course-ranker` |
| `version` | Chuỗi phiên bản bất biến (ví dụ `1.0.0-synthetic`) |
| `dataset` | `synthetic` hoặc `live` (ghi rõ nguồn để chặn nhầm lẫn khi triển khai) |
| `trainedAt` | Mốc thời gian UTC hoàn tất huấn luyện |
| `sha256` | Mã băm tệp trọng số; `packages/ml-runtime` từ chối nạp nếu không khớp |
| `featureSchemaVersion` | Phiên bản hợp đồng đặc trưng; sai phiên bản sẽ tự fallback |
| `runtime` | `onnx` hoặc `json-weights` |
| `metrics` | Kết quả đo trên tập holdout (F1, AUC, Brier, MAE, NDCG@3, IPS...) |
| `thresholds` | Ngưỡng tự tin tối thiểu (`minConfidence`, `abstainThreshold`...) |

### 2.3. Tổng hợp 4 model trên runtime Node.js CPU

| Model | Service tích hợp | Runtime đề xuất | Cỡ artifact dự kiến | Mục tiêu p95 CPU | Fallback tức thì |
|---|---|---|---|---|---|
| **#1 · NLU tiếng Việt** | `services/conversation` | `onnx` CPU (1A: TF-IDF char/word tuyến tính + bộ gắn nhãn chuỗi; 1B: PhoBERT/XLM-R ONNX INT8) | 1A: `< 10 MB` · 1B: `40–120 MB` | 1A: `< 5 ms` · 1B: `≤ 60 ms` | [learner.ts](../services/conversation/src/learner.ts) |
| **#2 · Knowledge Tracing (BKT/IRT)** | `services/catalog` | `json-weights` (suy luận Bayes thuần TypeScript) | `< 50 KB` | `< 1 ms` | Luật 2 lần quiz sai trong [study-rules.ts](../services/catalog/src/study-rules.ts) |
| **#3 · Pace & Reminder Optimizer** | `services/catalog` | `json-weights` (cây LightGBM + ma trận LinUCB) | `< 500 KB` | `< 5 ms` | Chia theo bài/ngày trong [study-schedule.ts](../services/catalog/src/study-schedule.ts) và luật 70%/90%, nhắc 20:00 trong [study-rules.ts](../services/catalog/src/study-rules.ts) |
| **#4 · Course Learning-to-Rank** | `services/catalog` | `json-weights` (cây LightGBM LambdaRank) | `< 500 KB` | `< 5 ms` | Điểm SQL + `pgvector` trong [offer-search.ts](../services/catalog/src/offer-search.ts) |

> **Lưu ý kiến trúc:** Với #3 và #4, ưu tiên xuất cây LightGBM sang `json-weights` để chạy bằng `tree-eval.ts` thuần TypeScript (cỡ < 500 KB, không cần native binary, p95 < 5 ms). Chỉ cần `onnxruntime-node` cho Model #1 (đặc biệt ở nhánh 1B Transformer INT8).

## 3. Thiết kế kỹ thuật chi tiết từng model

### 3.1. Model #1 — NLU tiếng Việt (Intent + Slot Extraction)

- **Điểm tích hợp & phạm vi:** Bọc quanh `profile(turns)` ở [learner.ts](../services/conversation/src/learner.ts) và `advise()` ở [local-advisor.ts](../services/conversation/src/local-advisor.ts). Model NLU chịu trách nhiệm hiểu ngữ cảnh tiếng Việt đời thường (sai chính tả, không dấu, viết tắt, đảo ngữ, gộp nhiều ý); giữ nguyên [quantities.ts](../services/conversation/src/quantities.ts) để chuẩn hóa chính xác số tiền/thời gian sang số nguyên và giữ nguyên bộ lọc bảo vệ `requestsStaff` cho phủ định và chống prompt injection.
- **Hợp đồng đầu vào/đầu ra:**
  - *Đầu vào:* Chuỗi tin nhắn đã qua `redact()` (tối đa 4 lượt gần nhất, cắt gọn mỗi lượt, không gửi ID người dùng hay dữ liệu riêng tư) + trạng thái phiên tối thiểu (chỉ `hasPreviousOffers`, `hasActiveGoal`).
  - *11 nhãn `intent`:* `search`, `roadmap`, `career`, `compare`, `detail`, `adjust`, `schedule`, `handoff`, `social`, `clarify`, `out_of_scope`.
  - *10 nhóm nhãn BIO slot:* `GOAL`, `KNOWN_SKILL`, `MISSING_SKILL`, `REFUSED`, `MODE`, `AVAILABILITY`, `BRANCH`, `LANGUAGE`, `BACKGROUND`, `LEVEL`.
  - *Đầu ra cấu trúc:* `{ intent, intentConfidence, slots[], slotConfidences[], fallbackReason? }`. Cụm slot được hậu xử lý đối chiếu từ điển khóa/kỹ năng trong Catalog trước khi cập nhật hồ sơ phiên.
- **Dữ liệu mô phỏng & nguồn PostgreSQL thật:**
  - *Tập kiểm thử hồi quy cố định:* Khóa cứng các tình huống trong [vietnamese.test.ts](../services/conversation/src/vietnamese.test.ts), [local-advisor.test.ts](../services/conversation/src/local-advisor.test.ts) và [learning-advisor.test.ts](../services/conversation/src/learning-advisor.test.ts) làm bộ test độc lập — **tuyệt đối không đưa vào tập train**.
  - *Dữ liệu `synthetic`:* Sinh 1.500–3.000 câu hội thoại tiếng Việt đa biến thể (có dấu/không dấu, teencode như `ko`/`hok`/`k`, tiếng lóng tiền tệ như `củ`/`tr`/`k`, câu phủ định, đổi ý giữa phiên, hội thoại đa lượt) phủ toàn bộ khóa, kỹ năng, track và chi nhánh hiện có trong Catalog.
  - *Nguồn `live` sau này:* Lấy các lượt `direction='IN'` đã qua ẩn danh PII từ bảng hội thoại sau khi rà soát, gán nhãn thủ công và kiểm tra độ đồng thuận.
- **Thuật toán & suy luận CPU:**
  - *Bản 1A (gọn nhẹ, triển khai nhanh):* Đặc trưng TF-IDF kết hợp char n-gram (3–5) + word n-gram (1–2) trên văn bản chuẩn hóa dấu/không dấu cho bộ phân loại tuyến tính (`intent`) + bộ gắn nhãn chuỗi gọn (CRF / linear token classifier) cho slot; export ONNX `< 10 MB`, p95 `< 5 ms`.
  - *Bản 1B (chuyên sâu tiếng Việt):* Fine-tune đa nhiệm (Intent + BIO Slot) từ nền tảng PhoBERT hoặc XLM-RoBERTa nhỏ, lượng tử hóa INT8 sang ONNX (`40–120 MB`), đặt mục tiêu p95 `≤ 60 ms` trên CPU.
- **Guardrail & Fallback:**
  - Nếu `intentConfidence < thresholds.minIntentConfidence` hoặc câu chứa dấu hiệu `handoff` xung đột phủ định, rơi về luật [learner.ts](../services/conversation/src/learner.ts) và `requestsStaff`.
  - Không bao giờ tự sinh câu trả lời bán hàng, học phí hay lịch khai giảng từ model NLU; toàn bộ dữ kiện lấy từ Catalog.
  - Nếu `intent = clarify` hoặc slot mơ hồ, hỏi lại đúng một thông tin đang thiếu thay vì đoán bừa.
- **Chỉ số đánh giá & cổng bật thật:**
  - 100% pass [vietnamese.test.ts](../services/conversation/src/vietnamese.test.ts), [local-advisor.test.ts](../services/conversation/src/local-advisor.test.ts) và [learning-advisor.test.ts](../services/conversation/src/learning-advisor.test.ts).
  - Trên tập holdout độc lập: Macro-F1 `intent ≥ 0,92`, Entity-F1 `slot ≥ 0,88`.
  - Tỷ lệ nhận nhầm câu phủ định thành `handoff` bằng `0%`.
  - Độ trễ p95 `≤ 60 ms` trên CPU cấu hình tương đương VPS.

### 3.2. Model #2 — Knowledge Tracing (BKT + 1PL-IRT gọn nhẹ)

- **Điểm tích hợp & phạm vi:** Thêm mô-đun `services/catalog/src/study-mastery.ts` và bảng mới `study_skill_mastery(account_id, course_id, skill, mastery_prob, observations, updated_at, model_version, dataset)` (nối vào quy trình xóa dữ liệu WF-12 cùng `study_erased_accounts`). Kết quả thành thạo kỹ năng cấp đầu vào cho [study-rules.ts](../services/catalog/src/study-rules.ts) (gợi ý bài ôn chính xác hơn luật cứng 2 lần sai) và cho bài chẩn đoán đầu vào nhẹ ở Đợt 3B của [plan-testsprite-lo-trinh-bai-tap.md](plan-testsprite-lo-trinh-bai-tap.md).
- **Hợp đồng đầu vào/đầu ra:**
  - *Chuỗi sự kiện đầu vào:* `(anon_account, skill_id, question_id, correct, timestamp, source)` đọc từ `study_events` với `kind='quiz'` ([0006_study.sql](../services/catalog/drizzle/0006_study.sql)) và các lượt nộp bài tập Mục 5 (có gắn `source` riêng để phân biệt tự luyện, bài tập giao và bài chẩn đoán).
  - *Hệ nhãn kỹ năng:* Dùng đúng khóa phân cấp thống nhất đang có trong [study-days.ts](../services/catalog/src/study-days.ts) (ví dụ `python.list.index`, `python.condition`, `python.csv`). Câu hỏi chưa gắn nhãn `skill` không cập nhật `study_skill_mastery`.
  - *Đầu ra:* Xác suất nắm vững `mastery_prob` (0..1) theo từng `(course_id, skill)`, cờ `needsReview` dựa trên ngưỡng `thresholds`, và câu hỏi tiếp theo được chọn khi chạy bài chẩn đoán thích ứng (5–7 câu).
- **Dữ liệu mô phỏng & nguồn PostgreSQL thật:**
  - *Dữ liệu `synthetic`:* Mô phỏng 300–500 học viên theo nhiều persona (nền tốt, hổng kỹ năng nền, đoán bừa, bấm nhầm, quên theo thời gian) giải chuỗi câu hỏi có độ khó thật khác nhau; **không** dùng chính phương trình BKT lúc đánh giá để sinh nhãn kiểm thử thuần túy mà bổ sung nhiễu quên, học chéo kỹ năng và sai số hành vi.
  - *Nguồn `live` sau này:* Các sự kiện `quiz` và lượt chấm bài tập Mục 5 có nhãn `skill` chuẩn hóa trên `dataset = 'live'`, đã loại tài khoản bị xóa.
- **Thuật toán & suy luận CPU:**
  - **BKT 4 tham số `(L0, T, S, G)`** ước lượng bằng EM cho từng kỹ năng, giới hạn miền tham số hợp lý (`S ≤ 0,30`, `G ≤ 0,35`) để tránh suy biến nhận diện (degeneracy).
  - **Prior phân cấp theo khóa:** Kỹ năng mới ít dữ liệu kế thừa prior trung bình của khóa để tránh cold-start.
  - **Suy giảm theo thời gian không ôn (`decay_rate`):** Khi lâu không chạm tới kỹ năng, `mastery_prob` giảm dần về ngưỡng an toàn để gợi ý ôn nhắc nhẹ.
  - **1PL-IRT (độ khó câu hỏi `b_q`):** Gắn tham số độ khó từng câu hỏi để bài chẩn đoán đầu vào nhẹ chọn câu có lượng thông tin cao nhất quanh mức năng lực hiện tại (chỉ cần 5–7 câu thay vì hỏi dài).
  - Toàn bộ bước cập nhật trực tuyến chạy thuần TypeScript từ `weights.json` (`< 50 KB`, `< 1 ms`).
- **Guardrail & Fallback:**
  - Học viên vẫn phải xác nhận trước khi chèn bài ôn hoặc đổi lịch học; không tự đánh dấu hoàn thành khóa hay miễn bài bắt buộc từ `mastery_prob`.
  - Khi kỹ năng thiếu tham số trong artifact hoặc số câu hỏi quá ít, rơi về luật 2 lần quiz sai trong [study-rules.ts](../services/catalog/src/study-rules.ts).
  - Khi học viên thực hiện xóa dữ liệu (WF-12), xóa toàn bộ dòng trong `study_skill_mastery` theo `account_id`.
- **Chỉ số đánh giá & cổng bật thật:**
  - Tập holdout **chia theo `account_id`** (không chia ngẫu nhiên theo dòng để tránh rò rỉ lịch sử cùng học viên).
  - Dự đoán đúng/sai câu hỏi kế tiếp đạt `AUC ≥ 0,72` và `Brier Score` thấp hơn cả baseline trung bình nhóm lẫn luật cứng 2 lần sai.
  - Trên bài chẩn đoán thích ứng 5–7 câu: sai số phân nhóm trình độ (yếu/cơ bản/vững) tốt hơn chọn câu ngẫu nhiên cùng độ dài.
  - Độ trễ p95 `< 1 ms` trong Catalog.

### 3.3. Model #3 — Dự đoán thời lượng học & Tối ưu nhịp học / giờ nhắc

Model #3 gồm hai nhánh nhẹ chạy trong `services/catalog`, khai thác trực tiếp dữ liệu hành vi và kết quả 7 ngày đã thiết kế sẵn trong [0006_study.sql](../services/catalog/drizzle/0006_study.sql) và [0007_insights.sql](../services/catalog/drizzle/0007_insights.sql):

- **Nhánh 3A · Duration Estimator (Ước lượng thời lượng bài học theo người học):**
  - *Điểm tích hợp:* Bổ sung ước lượng `estimated_minutes` cho từng bài trong [study-schedule.ts](../services/catalog/src/study-schedule.ts), hiển thị tổng thời lượng dự kiến mỗi ngày và mở tùy chọn chia lịch theo **phút/ngày** khi đã đủ dữ liệu.
  - *Đặc trưng:* `durationSeconds` của video trong [learning.ts](../packages/contracts/src/learning.ts), độ dài văn bản bài học, số tài liệu đính kèm, độ khó/số kỹ năng gắn nhãn, tốc độ học trung bình quá khứ của học viên và tổng thời gian hoạt động hợp lệ từ `study_events(kind='activity')` (đã loại tua video và khoảng nhàn rỗi).
  - *Thuật toán:* LightGBM Regressor (hàm mất mát Huber để kháng ngoại lệ như mở tab quên tắt), xuất `json-weights` (`< 500 KB`).
- **Nhánh 3B · Pace & Reminder Optimizer (Đề xuất nhịp học & giờ nhắc tối ưu):**
  - *Điểm tích hợp:* Cấp phương án đề xuất nhịp (`-1`, `0`, `+1` bài/ngày) cho [study-rules.ts](../services/catalog/src/study-rules.ts) và gợi ý khung giờ nhắc cá nhân thay cho mặc định `20:00` trong [study.ts](../services/catalog/src/study.ts).
  - *Đặc trưng ngữ cảnh:* Tỷ lệ hoàn thành 7 ngày gần nhất, số ngày học liên tiếp chưa đạt, số bài bù đang tồn, ngày trong tuần, khung giờ học viên thường có hoạt động hợp lệ, tỷ lệ chọn `later`/`hide` gần đây.
  - *Thuật toán & hàm thưởng:* Contextual Bandit (LinUCB hoặc mô hình logistic trọng số nghịch đảo xác suất propensity-weighted) tối ưu trên `study_suggestions.outcome` sau 7 ngày đã chốt ([0007_insights.sql](../services/catalog/drizzle/0007_insights.sql)). **Hàm thưởng chống lạm dụng:** kết hợp `done/planned`, số bài riêng biệt hoàn thành (`unique`) và **trừ điểm nặng khi tỷ lệ `hide` nhắc tăng**, tránh thiên vị phương án chỉ giảm số bài xuống thật thấp để làm đẹp tỷ lệ.
- **Dữ liệu mô phỏng & nguồn PostgreSQL thật:**
  - *Dữ liệu `synthetic`:* Mô phỏng 500 học viên qua 4–6 tuần với các nhóm giờ rảnh khác nhau (sáng/tối/cuối tuần), tốc độ đọc video khác nhau, ngoại lệ bỏ tab và phản ứng mệt mỏi khi nhận nhắc sai giờ.
  - *Nguồn `live` sau này:* `study_events` (`activity`, `reminder`, `response`), `study_days` đã chốt và `study_suggestions.outcome` trên `dataset = 'live'`.
- **Guardrail & Fallback:**
  - Chỉ kích hoạt gợi ý cá nhân hóa từ #3B khi học viên có **ít nhất 5 ngày học hợp lệ** (trước đó dùng mặc định [study-rules.ts](../services/catalog/src/study-rules.ts) và giờ nhắc `20:00`).
  - Mọi phương án đổi nhịp hay đổi giờ nhắc chỉ dừng ở **đề xuất có lý do để học viên xác nhận**; tuyệt đối không tự đổi lịch hay tự sửa hạn bài tập.
  - Khi dữ liệu thời lượng bài thiếu quá nhiều, quay về chia theo số bài/ngày trong [study-schedule.ts](../services/catalog/src/study-schedule.ts).
- **Chỉ số đánh giá & cổng bật thật:**
  - *3A:* Chia holdout theo học viên/thời gian, giảm `MAE` tối thiểu `20%` so với baseline dùng `durationSeconds` thô hoặc trung bình toàn khóa.
  - *3B:* Đánh giá offline bằng IPS/Doubly Robust vượt quy tắc `70%/90%` + nhắc `20:00` cố định, đồng thời **không làm tăng tỷ lệ `hide` nhắc** và không làm giảm số bài `unique` hoàn thành trung bình.
  - Độ trễ p95 `< 5 ms`.

### 3.4. Model #4 — Xếp hạng khóa học (Learning-to-Rank)

- **Điểm tích hợp & phạm vi:** Bước **re-rank top-K ứng viên** (`candidates ≤ 60`) ngay sau truy vấn lọc và tính điểm SQL + `pgvector` trong [offer-search.ts](../services/catalog/src/offer-search.ts). **Giữ nguyên 100% các bộ lọc cứng** (`branchId`, `budget`, `mode`, `sellable`, `listedOffer`); model tuyệt đối không được đưa khóa sai chi nhánh, vượt ngân sách hoặc ngừng bán lên kết quả.
- **Đặc trưng cặp `(query_context, offer)`:**
  - Điểm lexical hiện có (`title_hits`, `goal_hits`, `description_hits`, `exact_title`, `exact_label`, `exact_meta`, `exact_field`).
  - Độ tương đồng ngữ nghĩa `cosine_similarity` từ `catalog_offer_embeddings`.
  - Tỷ lệ `priceVnd / budget.ceiling` (nếu có ngân sách), độ khớp `level` và `deliveryModes`.
  - Trạng thái chỗ trống (`available`, `full`, `no_class`) và thống kê CTR/CVR 30 ngày **đã làm mịn Bayesian** từ `interest_views`, `course_favorites` ([0007_insights.sql](../services/catalog/drizzle/0007_insights.sql)) và đăng ký xác nhận.
  - Đặc trưng tuổi khóa và cờ **exploration boost có giới hạn** để khóa mới vẫn có cơ hội hiển thị, tránh vòng lặp thiên vị khóa cũ.
- **Nhãn liên quan đa mức (`0..3`):** `0` không tương tác; `1` xem chi tiết khóa; `2` thêm yêu thích, quay lại nhiều phiên hoặc xem trước đăng ký; `3` đăng ký đã xác nhận (ưu tiên cao nhất khi học viên thực sự bắt đầu học).
- **Dữ liệu mô phỏng & nguồn PostgreSQL thật:**
  - *Dữ liệu `synthetic`:* Mô phỏng 1.000–2.000 phiên tìm kiếm/xem gói gắn với danh mục thật trong Catalog, có mô phỏng **position bias** (vị trí đầu dễ được click hơn) và **intent noise** (người dùng đổi ý hoặc bỏ qua do hết chỗ).
  - *Nguồn `live` sau này:* Ghép chuỗi sự kiện `interest_views`, `course_favorites`, bản xem trước và đơn xác nhận từ phễu Phase 2 trên `dataset = 'live'` (đã loại bot và nhân viên nội bộ).
- **Thuật toán & suy luận CPU:** LightGBM LambdaRank tối ưu trực tiếp `NDCG@3` và `NDCG@5`, xuất cây `json-weights` (`< 500 KB`), chấm điểm lại top-K ứng viên trong `< 5 ms`.
- **Guardrail & Fallback:**
  - Các kết quả khớp chính xác tên khóa (`exact_title`) luôn giữ ưu tiên hàng đầu để không gây bất ngờ cho người tìm đúng tên khóa.
  - Nếu thiếu thống kê phễu (khóa mới/giờ thấp điểm) hoặc lỗi nạp artifact, trả nguyên thứ tự từ câu truy vấn hiện có trong [offer-search.ts](../services/catalog/src/offer-search.ts).
- **Chỉ số đánh giá & cổng bật thật:**
  - Tập kiểm thử **chia theo thời gian (time-based split)**: huấn luyện trên giai đoạn trước, đánh giá trên giai đoạn sau.
  - `NDCG@3` và `MRR` vượt công thức trọng số tĩnh hiện có **ít nhất 8%**.
  - 100% pass [offer-search.test.ts](../services/catalog/src/offer-search.test.ts) và [local-advisor.test.ts](../services/conversation/src/local-advisor.test.ts).
  - Độ trễ p95 `< 5 ms`.

## 4. Chiến lược dữ liệu mô phỏng và lộ trình nối PostgreSQL thật

### 4.1. Nguyên tắc chống tự lừa trên dữ liệu mô phỏng

- Mọi bộ dữ liệu `synthetic` phải sinh từ **bộ mô phỏng persona độc lập có nhiễu thực tế** (lỗi chính tả, câu phủ định, `slip`/`guess`, bỏ quên tab, position bias, dữ liệu thiếu), **không** dùng chính công thức của model cần đánh giá để tự gán nhãn.
- Đánh giá **luôn** dùng tập holdout tách biệt hoàn toàn: chia theo `account_id` cho bài toán học viên (#2, #3A, #3B), chia theo thời gian cho xếp hạng (#4), và dùng bộ test viết tay có sẵn trong repo cho NLU (#1).
- Gắn cứng `dataset = 'synthetic'` trên mọi bản ghi dữ liệu mô phỏng và trong `manifest.json`; không trộn vào dữ liệu báo cáo kinh doanh/tiến độ của Admin Portal.

### 4.2. Đường ống xuất dữ liệu thật (`ml/shared/export_pg.py`)

Khi triển khai production, script read-only `ml/shared/export_pg.py` trích xuất dữ liệu theo đúng các chốt an toàn:
1. Chỉ đọc từ bản sao read-only hoặc tài khoản chỉ có quyền `SELECT`, lọc cứng `dataset = 'live'`.
2. Loại bỏ toàn bộ tài khoản xuất hiện trong `study_erased_accounts` (tuân thủ WF-12).
3. Băm một chiều `account_id` bằng salt nội bộ trước khi ghi ra file huấn luyện; tuyệt đối không xuất tên, email, SĐT, OTP, IP hoặc nội dung ghi chú tự do.
4. Chạy bộ kiểm tra schema và quét mẫu PII (email/SĐT) trước khi cho phép bước huấn luyện đọc dữ liệu.

### 4.3. Ngưỡng dữ liệu thật tối thiểu trước khi retrain `live`

| Model | Ngưỡng dữ liệu `live` tối thiểu | Thời gian chạy `shadow` trước khi bật `on` |
|---|---|---|
| **#1 · NLU tiếng Việt** | `≥ 500` lượt hội thoại tiếng Việt đã ẩn danh & rà soát nhãn | `≥ 14 ngày` |
| **#2 · Knowledge Tracing (BKT/IRT)** | `≥ 2.000` lượt trả lời câu hỏi gắn nhãn `skill` từ `≥ 50` học viên | `≥ 14 ngày` |
| **#3 · Pace & Reminder** | `≥ 300` học viên có `≥ 5` ngày học chốt + `≥ 150` bản ghi `study_suggestions.outcome` | `≥ 14 ngày` |
| **#4 · Course Learning-to-Rank** | `≥ 1.000` phiên tìm kiếm/xem gói có tương tác phễu hợp lệ | `≥ 14 ngày` |

## 5. Thứ tự triển khai (M0 → M5)

| Đợt | Công việc chính | Điều kiện chuyển bước |
|---|---|---|
| **M0 · Nền tảng dùng chung** | Tạo khung `ml/` (Python 3.11) với `manifest.py`, `export_pg.py`, `metrics.py`; tạo gói `packages/ml-runtime/` hỗ trợ `off \| shadow \| on`, xác thực SHA-256, timeout, fallback và log shadow ẩn danh. | Chạy được `turbo run check` không ảnh hưởng gói cũ; unit test `packages/ml-runtime` kiểm đủ case lỗi file, sai hash, timeout, fallback. |
| **M1 · Model #1 (NLU tiếng Việt)** | Sinh tập dữ liệu mẫu đa biến thể, train & so sánh bản 1A (gọn nhẹ) và 1B (PhoBERT/XLM-R ONNX INT8), tích hợp chế độ `shadow` vào `services/conversation`. | Đạt F1, 0% nhầm `handoff` phủ định, p95 CPU mục tiêu, 100% pass bộ test Conversation hiện có. |
| **M2 · Model #2 (Knowledge Tracing)** | Phối hợp sau Đợt 3A bài tập của [plan-testsprite-lo-trinh-bai-tap.md](plan-testsprite-lo-trinh-bai-tap.md). Thêm migration `study_skill_mastery` (nối WF-12), `study-mastery.ts`, ước lượng BKT/1PL-IRT trên dữ liệu mẫu và nối vào `study-rules.ts` + chẩn đoán đầu vào nhẹ. | `AUC ≥ 0,72` và `Brier` thắng baseline trên holdout theo học viên; test WF-12 xác nhận xóa sạch `study_skill_mastery`. |
| **M3 · Model #3 (Pace & Reminder)** | Huấn luyện LightGBM 3A (ước lượng thời lượng bài) và Bandit 3B (đề xuất nhịp + giờ nhắc tối ưu), xuất `json-weights`, tích hợp cờ `off \| shadow \| on` vào `study-schedule.ts` và `study-rules.ts`. | 3A giảm `MAE ≥ 20%`; 3B thắng IPS/DR so với quy tắc 70%/90% + nhắc 20:00 và không tăng tỷ lệ `hide` nhắc. |
| **M4 · Model #4 (Course LTR)** | Huấn luyện LightGBM LambdaRank từ dữ liệu phễu mô phỏng, xuất `json-weights`, tích hợp re-rank sau lọc cứng trong `offer-search.ts`. | `NDCG@3` và `MRR` tăng `≥ 8%` trên time-split; 100% pass `offer-search.test.ts` và không phá vỡ bộ lọc ngân sách/chi nhánh. |
| **M5 · Benchmark, Shadow & Vận hành** | Đo tải CPU/RAM giả lập giống [compose.deploy.yml](../compose.deploy.yml), kiểm tra rò rỉ PII và WF-12 trên cả 4 model, triển khai `shadow` trên dữ liệu thật, chuẩn hóa lịch retrain định kỳ và quy trình rollback về `off`. | Có báo cáo benchmark p95/p99 + RAM từng container, checklist rollback đã thử nghiệm thành công và log shadow đủ 14 ngày trước khi bật `on` từng model. |

## 6. Quản trị rủi ro kỹ thuật và vận hành

| Rủi ro | Ảnh hưởng | Cách kiểm soát |
|---|---|---|
| **RAM / kích thước image của `onnxruntime-node` + PhoBERT** | Container `conversation` phình lớn hoặc OOM trên VPS CPU nhỏ. | Chỉ nạp `onnxruntime-node` ở `services/conversation` bằng lazy load; mount thư mục `artifacts/` qua volume thay vì nhúng cứng vào image; luôn giữ sẵn bản 1A (`< 10 MB`) làm phương án nhẹ. |
| **Data leakage & đánh giá ảo trên dữ liệu mô phỏng** | Điểm test rất cao nhưng chạy thật sai lệch mạnh. | Khóa tách holdout theo `account_id` (#2, #3) và thời gian (#4); không trộn test viết tay của #1 vào train; tách bạch persona sinh dữ liệu khỏi công thức suy luận. |
| **Thiên vị khóa cũ ở Model #4 (Feedback Loop)** | Khóa mới mở không có lịch sử click nên luôn xếp cuối. | Áp dụng làm mịn Bayesian cho CTR/CVR, thêm exploration boost có trần cho khóa mới và giữ ưu tiên khớp chính xác tên khóa (`exact_title`). |
| **Tối ưu sai mục tiêu ở Model #3 (Reward Hacking)** | Bandit liên tục khuyên giảm số bài/ngày để kéo đẹp tỷ lệ hoàn thành. | Hàm thưởng cộng cả số bài `unique` hoàn thành thực tế, trừ điểm khi tỷ lệ `hide` nhắc tăng và giữ quyền xác nhận cuối cùng ở học viên. |
| **Rò rỉ PII hoặc sót dữ liệu khi xóa WF-12** | Vi phạm nguyên tắc bảo vệ dữ liệu học viên của dự án. | `export_pg.py` lọc `study_erased_accounts` và băm `account_id`; cấm đưa PII vào đặc trưng/log shadow; nối bảng `study_skill_mastery` trực tiếp vào kiểm thử WF-12. |

## 7. Các điểm cần chốt trước khi bắt đầu code Đợt M0

1. **Phạm vi Model #1 (NLU tiếng Việt):** Ưu tiên làm bản gọn **1A** (`< 10 MB`, p95 `< 5 ms`) trước để chạy ổn định rồi mới nâng lên **1B** (PhoBERT/XLM-R INT8), hay train cả **1A và 1B** song song để đối chiếu số liệu ngay ở M1?
2. **Ngân sách RAM cộng thêm trên VPS hiện tại:** Cần chốt mức RAM dư tối đa cho container `conversation` (ví dụ `≤ 256 MB` thì ưu tiên 1A; `≥ 1 GB` thì đủ thoải mái cho 1B ONNX INT8).
3. **Điểm khởi động:** Xác nhận sau khi duyệt tài liệu này có bắt đầu triển khai code **Đợt M0 + M1** (nền tảng `ml/`, `packages/ml-runtime/` và Model #1 NLU chạy song song ở chế độ `shadow`) trước hay không.
