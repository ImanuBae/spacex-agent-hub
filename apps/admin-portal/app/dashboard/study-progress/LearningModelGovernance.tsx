import type { InsightsFilter, StudyInsights } from "@spacex/contracts";
import { InsightPanel, number, percent } from "../components/InsightUI";
import "./learning-model-governance.css";

// Read-only secondary layout from Stitch V5 screens 24–25; no model-control surface.
export default function LearningModelGovernance({ report, dataset }: {
  report: StudyInsights; dataset: InsightsFilter["dataset"];
}) {
  return <div className="learning-model-governance" data-testid="learning-model-governance"><InsightPanel
    title="Phân tích tổng hợp kỹ năng & mức tham gia"
    note="Chỉ đọc · Số liệu theo kỳ và mẫu số trong phạm vi quyền báo cáo hiện hành.">
    <div className="v5-governance-strip">
      <span className="v5-model-badge">{dataset === "synthetic" ? "Dữ liệu mô phỏng" : "Dữ liệu thực tế"}</span>
      <span className="v5-model-badge">Chỉ đọc · Theo quyền hiện tại</span>
      <span className="v5-model-badge">Trạng thái ML chưa được báo cáo</span>
    </div>
    <div className="v5-cohort-grid">
      <article className="v5-cohort-card"><h3>Kỹ năng và đánh giá</h3>
        <div className="v5-stat-line"><span>Nguồn hiện có</span><strong>Quy tắc ôn tập từ quiz</strong></div>
        <div className="v5-stat-line"><span>Trạng thái mô hình</span><span>Chưa được dịch vụ báo cáo</span></div>
        <div className="v5-stat-line"><span>Chất lượng kiểm định</span><span>Chưa có số đo kỹ năng</span></div>
      </article>
      <article className="v5-cohort-card"><h3>Nhịp học và nhắc học</h3>
        <div className="v5-stat-line"><span>Hoàn thành đúng lịch</span><strong>{percent(report.totals.completionRate)}</strong></div>
        <div className="v5-stat-line"><span>Mẫu số trong kỳ</span><span>{number(report.totals.done)}/{number(report.totals.planned)} lượt bài</span></div>
        <div className="v5-stat-line"><span>Trạng thái mô hình</span><span>Chưa được dịch vụ báo cáo</span></div>
        <small>Chỉ số vận hành · Lịch đã lưu và đề xuất theo quy tắc</small>
      </article>
    </div>
    <details className="insight-data"><summary>Quản trị đề xuất học tập</summary><div className="v5-drilldown-box">
      <p>Trung tâm gửi đề xuất trong phạm vi được cấp. Học viên xác nhận trước khi lịch thay đổi.</p>
      <p>Chưa có phiên bản mô hình, chỉ số kiểm định hoặc trạng thái triển khai được dịch vụ cung cấp.</p>
      <p>Chất lượng dự đoán cần bộ đánh giá riêng do dịch vụ xác nhận.</p>
    </div></details>
  </InsightPanel></div>;
}
