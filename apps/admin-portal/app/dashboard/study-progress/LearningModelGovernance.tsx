"use client";

import { useEffect, useState } from "react";
import type { InsightsFilter, MlSystemStatusResponse, ModelLiveStatusView, StudyInsights } from "@spacex/contracts";
import { InsightPanel, number, percent } from "../components/InsightUI";
import "./learning-model-governance.css";

function formatDay(value: string) {
  return value.split("-").reverse().join("/");
}

const modelMeta: readonly { key: ModelLiveStatusView["modelName"]; label: string; fallback: string }[] = [
  { key: "nlu", label: "M1 · NLU tư vấn hội thoại", fallback: "Fallback quy tắc hội thoại" },
  { key: "knowledge-tracing", label: "M2 · Kỹ năng & đánh giá", fallback: "Quy tắc ôn tập từ quiz" },
  { key: "duration-estimator", label: "M3a · Thời lượng học", fallback: "Quy tắc thời lượng video" },
  { key: "pace-reminder-bandit", label: "M3b · Nhịp học & nhắc học", fallback: "Quy tắc lịch hiện tại" },
  { key: "course-ranker", label: "M4 · Xếp hạng khóa học", fallback: "Thứ tự SQL / Từ khóa" },
];

function statusBadge(entry?: ModelLiveStatusView) {
  if (!entry) return { cls: "is-neutral", text: "Chưa được dịch vụ báo cáo" };
  if (entry.effectiveStatus === "on") {
    return { cls: "is-ok", text: `● Đang bật (ON)${entry.artifactVersion ? ` · ${entry.artifactVersion}` : ""}` };
  }
  if (entry.effectiveStatus === "fallback") {
    return { cls: "is-warn", text: `▲ Fallback quy tắc${entry.lastFallbackReason ? ` (${entry.lastFallbackReason})` : ""}` };
  }
  return { cls: "is-neutral", text: "○ Tắt (OFF)" };
}

// Read-only governance panel from Stitch V5 screens 24–25 backed by live service status (/api/ml-status).
export default function LearningModelGovernance({ report, dataset, filter, scopeLabel }: {
  report: StudyInsights;
  dataset: InsightsFilter["dataset"];
  filter?: Pick<InsightsFilter, "start" | "end">;
  scopeLabel?: string;
}) {
  const [live, setLive] = useState<MlSystemStatusResponse>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/ml-status", { cache: "no-store", signal: controller.signal })
      .then(async res => {
        if (!res.ok) return;
        const json = (await res.json()) as { data?: MlSystemStatusResponse };
        if (json.data) setLive(json.data);
      })
      .catch(() => { /* Keep honest unreported badge if endpoint is unreachable. */ });
    return () => controller.abort();
  }, []);

  const days = report.days ?? [];
  const learners = report.learners ?? [];
  const groups = report.groups ?? [];
  const supportCount = learners.filter(l => l.support).length;
  const closedDays = days.filter(d => !d.provisional);
  const latestDay = closedDays.at(-1) ?? days.at(-1);
  const latestUnscheduled = latestDay?.unscheduled;
  const byKey = new Map((live?.models ?? []).map(m => [m.modelName, m]));
  const onCount = modelMeta.filter(m => byKey.get(m.key)?.effectiveStatus === "on").length;

  return <div className="learning-model-governance" data-testid="learning-model-governance"><InsightPanel
    title="Phân tích tổng hợp kỹ năng & mức tham gia"
    note="Chỉ đọc · Số liệu theo kỳ và trạng thái thực tế từ dịch vụ M0–M5.">
    <div className="v5-governance-strip">
      <span className={"v5-model-badge " + (dataset === "synthetic" ? "is-warn" : "is-info")}>
        {dataset === "synthetic" ? "● Dữ liệu mô phỏng" : "● Dữ liệu thực tế"}
      </span>
      <span className="v5-model-badge is-ok">✓ Chỉ đọc · {scopeLabel ?? "Theo quyền hiện tại"}</span>
      <span className={"v5-model-badge " + (live ? (onCount > 0 ? "is-ok" : "is-warn") : "is-neutral")}>
        {live ? `● Dịch vụ báo cáo: ${onCount}/${modelMeta.length} model ON` : "● Trạng thái triển khai chưa được xác minh"}
      </span>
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
        {live?.governance.reachable && (
          <div className="v5-stat-line">
            <span>M5 · Sổ cái quyền đồng ý</span>
            <span>{live.governance.ledgerTableReady ? `${number(live.governance.activeGrants ?? 0)} đang hiệu lực · ${number(live.governance.policiesCount)} chính sách` : "Chưa sẵn sàng"}</span>
          </div>
        )}
        <small>Chỉ số vận hành · Lịch đã lưu và đề xuất theo quy tắc (không phải độ chính xác mô hình).</small>
      </article>
      <article className="v5-cohort-card">
        <h3>Trạng thái vận hành mô hình (M1–M4)</h3>
        {modelMeta.map(item => {
          const entry = byKey.get(item.key);
          const badge = statusBadge(entry);
          const detail = entry
            ? `Áp dụng: ${number(entry.modelApplied)} · Fallback: ${number(entry.fallbacks)}${entry.lastLatencyMs !== null ? ` · ${entry.lastLatencyMs} ms` : ""}${entry.lastFallbackReason ? ` · ${entry.lastFallbackReason}` : ""}`
            : item.fallback;
          return (
            <div className="v5-model-row" key={item.key}>
              <div><strong>{item.label}</strong><small>{detail}</small></div>
              <span className={`v5-model-badge ${badge.cls}`}>{badge.text}</span>
            </div>
          );
        })}
        <small>
          {live?.unavailableServices.length
            ? `Dịch vụ chưa phản hồi: ${live.unavailableServices.join(", ")}. Mỗi model lỗi tự động fallback riêng về quy tắc cũ.`
            : "Mỗi model hoạt động độc lập; khi lỗi hoặc thiếu dữ liệu/quyền đồng ý, chỉ model đó tự fallback về quy tắc cũ."}
        </small>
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
      <p>Trạng thái hiển thị chỉ phản ánh số liệu trực tiếp từ từng dịch vụ, không giả lập ON hay tự cấp quyền học viên.</p>
    </div></details>
  </InsightPanel></div>;
}
