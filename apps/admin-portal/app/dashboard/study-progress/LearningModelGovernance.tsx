import type { InsightsFilter, StudyInsights } from "@spacex/contracts";
import { InsightPanel, number, percent } from "../components/InsightUI";
import "./learning-model-governance.css";

function formatDay(value: string) {
  return value.split("-").reverse().join("/");
}

// Read-only secondary layout from Stitch V5 screens 24–25; no model-control surface.
export default function LearningModelGovernance({ report, dataset, filter, scopeLabel }: {
  report: StudyInsights;
  dataset: InsightsFilter["dataset"];
  filter?: Pick<InsightsFilter, "start" | "end">;
  scopeLabel?: string;
}) {
  const days = report.days ?? [];
  const learners = report.learners ?? [];
  const groups = report.groups ?? [];
  const supportCount = learners.filter(l => l.support).length;
  const closedDays = days.filter(d => !d.provisional);
  const latestDay = closedDays.at(-1) ?? days.at(-1);
  const latestUnscheduled = latestDay?.unscheduled;

  return <div className="learning-model-governance" data-testid="learning-model-governance"><InsightPanel
    title="Phân tích tổng hợp kỹ năng & mức tham gia"
    note="Chỉ đọc · Số liệu theo kỳ và mẫu số trong phạm vi quyền báo cáo hiện hành.">
    <div className="v5-governance-strip">
      <span className={"v5-model-badge " + (dataset === "synthetic" ? "is-warn" : "is-info")}>
        {dataset === "synthetic" ? "● Dữ liệu mô phỏng" : "● Dữ liệu thực tế"}
      </span>
      <span className="v5-model-badge is-ok">✓ Chỉ đọc · {scopeLabel ?? "Theo quyền hiện tại"}</span>
      <span className="v5-model-badge is-neutral">● Trạng thái triển khai chưa được xác minh</span>
      <span className="v5-model-badge is-neutral">✕ Không điểm rủi ro chưa kiểm chứng</span>
      {filter && <span className="v5-model-badge is-info">Kỳ {formatDay(filter.start)} – {formatDay(filter.end)} · ICT</span>}
    </div>
    <div className="v5-cohort-grid">
      <article className="v5-cohort-card">
        <h3>Phân tích học tập tổng hợp</h3>
        <div className="v5-stat-line"><span>Hoàn thành đúng lịch</span><strong>{percent(report.totals.completionRate)}</strong></div>
        <div className="v5-stat-line"><span>Mẫu số trong kỳ</span><span>{number(report.totals.done)}/{number(report.totals.planned)} lượt bài</span></div>
        <div className="v5-stat-line"><span>Đạt đủ ngày đã chốt gần nhất</span><span>{percent(report.totals.fullRate ?? null)} ({number(report.totals.full)}/{number(report.totals.learners)} học viên)</span></div>
        <div className="v5-stat-line"><span>Cần hỗ trợ (quy tắc 2 ngày)</span><span>{number(supportCount)} học viên</span></div>
        <div className="v5-stat-line"><span>Chưa lập lịch (ngày gần nhất)</span><span>{latestUnscheduled !== undefined ? `${number(latestUnscheduled)} · Chưa đủ dữ liệu` : "—"}</span></div>
        <small>Chỉ số vận hành · Lịch đã lưu và đề xuất theo quy tắc (không phải độ chính xác mô hình).</small>
      </article>
      <article className="v5-cohort-card">
        <h3>Trạng thái vận hành mô hình (M1–M4)</h3>
        <div className="v5-model-row">
          <div><strong>M1 · NLU tư vấn hội thoại</strong><small>Fallback quy tắc</small></div>
          <span className="v5-model-badge is-neutral">Chưa được dịch vụ báo cáo</span>
        </div>
        <div className="v5-model-row">
          <div><strong>M2 · Kỹ năng & đánh giá</strong><small>Quy tắc ôn tập từ quiz · Chưa có số đo kỹ năng</small></div>
          <span className="v5-model-badge is-neutral">Chưa được dịch vụ báo cáo</span>
        </div>
        <div className="v5-model-row">
          <div><strong>M3 · Thời lượng & nhịp/nhắc học</strong><small>Quy tắc theo bài/ngày</small></div>
          <span className="v5-model-badge is-neutral">Chưa được dịch vụ báo cáo</span>
        </div>
        <div className="v5-model-row">
          <div><strong>M4 · Xếp hạng khóa học</strong><small>SQL / Từ khóa</small></div>
          <span className="v5-model-badge is-neutral">Chưa được dịch vụ báo cáo</span>
        </div>
        <small>Không có tín hiệu triển khai được dịch vụ xác minh; giao diện không tự bật/tắt mô hình hay suy diễn điểm rủi ro.</small>
      </article>
    </div>
    <details className="insight-data"><summary>Quản trị đề xuất & phân rã tổng hợp (Chỉ đọc)</summary><div className="v5-drilldown-box">
      {groups.length > 0 && (
        <div className="v5-group-breakdown">
          <strong>Phân rã tổng hợp theo nhóm (Không hiển thị danh tính cá nhân)</strong>
          {groups.map(g => (
            <div className="v5-stat-line" key={g.id}>
              <span>{g.name}</span>
              <span>{number(g.full)}/{number(g.learners)} · {percent(g.rate)}</span>
            </div>
          ))}
        </div>
      )}
      <p>Trung tâm gửi đề xuất trong phạm vi được cấp. Học viên xác nhận trước khi lịch thay đổi.</p>
      <p>Chưa có phiên bản mô hình, chỉ số kiểm định hoặc trạng thái triển khai được dịch vụ cung cấp.</p>
      <p>Chất lượng dự đoán cần bộ đánh giá riêng do dịch vụ xác nhận.</p>
    </div></details>
  </InsightPanel></div>;
}
