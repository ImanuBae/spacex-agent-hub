"use client";

import { useState } from "react";
import LearningModelGovernance from "./LearningModelGovernance";
import type { InsightsFilter, StudyDay, StudyInsights } from "@spacex/contracts";
import { api } from "../../../lib/services/classes";
import { useAuth } from "../../../src/context/AuthContext";
import { directorReportScopeKey } from "../../../lib/director-report-scope";
import { InsightChart, InsightFilters, InsightPanel, InsightState, number, percent, useInsightFilter, useInsights } from "../components/InsightUI";

export default function StudyProgress() {
  const { user, loading } = useAuth();
  const scope = directorReportScopeKey(user);
  if (!scope) return loading ? <p role="status">Đang xác minh phạm vi báo cáo…</p> : <p role="alert">Không có phạm vi báo cáo được xác minh.</p>;
  return <StudyProgressContent key={scope} />;
}

function StudyProgressContent() {
  const { user } = useAuth();
  const [filter, setFilter] = useInsightFilter(), [selected, setSelected] = useState(""), [group, setGroup] = useState("all"), [account, setAccount] = useState("");
  const { data, loading, error, refresh } = useInsights<StudyInsights>("reports/study", filter);
  const day = data?.days.find(d => d.day === selected) ?? data?.days.filter(d => d.planned).at(-1);
  const learners = data?.learners.filter(l => {
    const row = l.days.find(d => d.day === day?.day);
    return group === "support" ? l.support : group === "full" ? !!row?.planned && row.done === row.planned : group === "partial" ? !!row?.done && row.done < row.planned
      : group === "zero" ? !!row?.planned && !row.done : true;
  }) ?? [];
  return <div className="insights">
    <header className="insight-heading"><div><h1>Tiến độ học tập</h1><p>Ai đang theo kịp lịch và cần được hỗ trợ?</p></div><button onClick={refresh} disabled={loading}>Làm mới</button></header>
    <InsightFilters value={filter} change={f => { setFilter(f); setAccount(""); }} study />
    <InsightState loading={loading} error={error} refresh={refresh} />
    {data && <>

      <dl className="insight-kpis"><div><dt>Đạt đủ ở ngày đã chốt gần nhất</dt><dd>{percent(data.totals.fullRate)}</dd><small>{number(data.totals.full)}/{number(data.totals.learners)} học viên có lịch</small></div>
        <div><dt>Hoàn thành đúng lịch trong kỳ</dt><dd>{percent(data.totals.completionRate)}</dd><small>{number(data.totals.done)}/{number(data.totals.planned)} lượt bài ở ngày đã chốt</small></div>
        <div><dt>Cần hỗ trợ</dt><dd>{number(data.learners.filter(l => l.support).length)}</dd><small>Hai ngày học liên tiếp chưa đạt và vẫn còn bài thiếu</small></div></dl>
      <div className="insight-panels">
        <InsightPanel title="Kết quả mỗi ngày" note="Chọn ngày hoặc nhóm để xem học viên. Ngày chưa chốt là tạm tính.">
          <InsightChart labels={data.days.map(d => d.day.slice(5).split("-").reverse().join("/"))} series={[
            { name: "Đạt đủ", values: data.days.map(d => d.full) }, { name: "Một phần", values: data.days.map(d => d.partial) }, { name: "Chưa xong", values: data.days.map(d => d.zero) },
          ]} stacked select={i => { setSelected(data.days[i].day); setAccount(""); }} />
          <p>{day?.day} {day?.provisional && "· Tạm tính"} · Chưa lập lịch: {number(day?.unscheduled)}</p>
        </InsightPanel>
        <InsightPanel title="Tỷ lệ hoàn thành theo lịch" note="Tổng lượt bài đã xong đúng ngày / tổng lượt đã xếp. Ngày không có lịch không được quy thành 0%.">
          <InsightChart labels={data.days.map(d => d.day.slice(5).split("-").reverse().join("/"))} line series={[{ name: "Hoàn thành đúng lịch (%)", values: data.days.map(d => d.provisional || d.rate === null ? null : d.rate * 100) }]} />
          <details className="insight-data"><summary>Chi tiết số bài theo ngày</summary><div className="insight-table"><table><thead><tr><th>Ngày</th><th>Đã xong / Đã xếp</th><th>Tỷ lệ</th></tr></thead><tbody>{data.days.filter(d => d.planned).map(d => <tr key={d.day}><th><button onClick={() => setSelected(d.day)}>{d.day}{d.provisional ? " · Tạm tính" : ""}</button></th><td>{number(d.done)}/{number(d.planned)}</td><td>{percent(d.rate)}</td></tr>)}</tbody></table></div></details>
        </InsightPanel>
        <InsightPanel title="So sánh lớp và khóa" note="Số người đạt đủ / số người có lịch ở ngày đã chốt gần nhất.">
          {data.groups.map(g => <div key={g.id} className="insight-row"><button onClick={() => setFilter({ ...filter, ...(filter.classId ? { courseId: g.id } : { classId: g.id }) })}>{g.name}</button><span>{number(g.full)}/{number(g.learners)} · {percent(g.rate)}</span></div>)}
          {!data.groups.length && <p>Chưa có lịch liên kết với lớp trong phạm vi này. Quyền cấp trực tiếp được giữ riêng.</p>}
        </InsightPanel>
        <InsightPanel title="Học viên và hỗ trợ">
          <label>Nhóm học viên <select value={group} onChange={e => setGroup(e.target.value)}><option value="all">Tất cả</option><option value="support">Cần hỗ trợ</option><option value="full">Đạt đủ</option><option value="partial">Hoàn thành một phần</option><option value="zero">Chưa xong bài nào</option></select></label>
          <div className="insight-table"><table><thead><tr><th>Học viên</th><th>Ngày đang chọn</th><th>Hoàn thành gần nhất</th></tr></thead><tbody>{learners.map(l => {
            const row = l.days.find(d => d.day === day?.day);
            return <tr key={l.accountId}><th><button onClick={() => setAccount(l.accountId)}>{l.name}</button>{l.support && <small> · Cần hỗ trợ</small>}</th><td>{row?.planned ? `${row.done}/${row.planned}` : "Không có lịch"}</td><td>{l.lastCompleted ? new Date(l.lastCompleted).toLocaleDateString("vi-VN") : "Chưa ghi nhận"}</td></tr>;
          })}</tbody></table></div>{!learners.length && <p>Không có học viên trong nhóm này.</p>}
        </InsightPanel>
      </div>
      <LearningModelGovernance
        report={data}
        dataset={filter.dataset}
        filter={filter}
        scopeLabel={user?.role === "center_director" ? "Toàn trung tâm" : "Chi nhánh được cấp"}
      />
      {account && <LearnerDetail key={account} account={account} filter={filter} close={() => setAccount("")} />}
      <p className="insight-note">Cập nhật {new Date(data.updatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · Tiến độ do học viên xác nhận trên máy chủ.</p>
    </>}
  </div>;
}
type Detail = { name: string; version?: number; limit?: number; canSuggest: boolean; days: StudyDay[];
  suggestions: { id: string; status: string; suggestion: { reason: string }; outcome: { done: number; planned: number } | null }[] };
function LearnerDetail({ account, filter, close }: { account: string; filter: InsightsFilter; close: () => void }) {
  const { data, loading, error, refresh } = useInsights<Detail>("reports/study/" + account, filter);
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  return <section className="insight-panel insight-detail" aria-label="Chi tiết học viên"><header className="insight-heading"><h2>{data?.name ?? "Lịch từng ngày"}</h2><button onClick={close}>Đóng chi tiết</button></header>
    <InsightState loading={loading} error={error} refresh={refresh} />
    {data && <>

      {data.days.map(d => <details key={d.day}><summary>{d.day} · {d.closed ? "Đã chốt" : "Tạm tính"} · {d.items.filter(i => i.done && !i.exempt).length}/{d.items.filter(i => !i.exempt).length} bài</summary>
        <ol>{d.items.map(i => <li key={i.id}>Bài {i.lessonId} · {i.exempt ? "Được miễn: " + i.exempt : i.done ? "Đã xong" : "Còn thiếu"} · {i.kind === "review" ? "Ôn tập" : i.kind === "makeup" ? "Học bù" : "Bài mới"}</li>)}</ol>
      </details>)}
      {data.canSuggest && <form className="insight-row" onSubmit={async e => {
        e.preventDefault(); const form = new FormData(e.currentTarget); setBusy(true); setMessage("");
        try { await api(`reports/study/${account}/suggest`, "POST", { filter, version: data.version, limit: Number(form.get("limit")) }); setMessage("Đã lưu đề xuất. Học viên cần đồng ý trước khi lịch thay đổi."); refresh(); }
        catch { setMessage("Chưa lưu được đề xuất. Hãy tải lại lịch và thử lại."); } finally { setBusy(false); }
      }}><label>Đề xuất số bài/ngày <input type="number" name="limit" min="1" max="1000" required defaultValue={data.limit} /></label><button disabled={busy}>Gửi đề xuất cho học viên</button></form>}
      <p role="status">{message}</p>
      {data.suggestions.map(s => <p key={s.id}>{s.suggestion.reason} · {({ pending: "Chờ học viên", accepted: "Đã đồng ý", declined: "Đã từ chối", expired: "Hết hiệu lực" } as Record<string, string>)[s.status]}
        {s.outcome ? ` · Sau 7 ngày học: ${s.outcome.done}/${s.outcome.planned} lượt bài` : ""}</p>)}
    </>}
  </section>;
}
