"use client";

import { useState } from "react";
import type { CourseInsights } from "@spacex/contracts";
import { InsightChart, InsightFilters, InsightPanel, InsightState, money, number, percent, sources, useInsightFilter, useInsights } from "../components/InsightUI";

export default function CourseAnalytics() {
  const [filter, setFilter] = useInsightFilter();
  const [rankBy, setRankBy] = useState<"views" | "viewers">("views");
  const { data, loading, error, refresh } = useInsights<CourseInsights>("reports/courses", filter);
  const labels = data?.daily.map(d => d.day.slice(5).split("-").reverse().join("/")) ?? [];
  const counts = data && [
    ["Lượt xem", data.totals.views, data.previous.views], ["Người xem ước tính", data.totals.viewers, data.previous.viewers],
    ["Đang yêu thích", data.totals.favorites, data.previous.favorites], ["Đăng ký đã xác nhận", data.totals.confirmed, data.previous.confirmed],
  ] as const;
  const ranked = data ? [...data.courses].sort((a, b) => b[rankBy] - a[rankBy]).slice(0, 10) : [];
  return <div className="insights">
    <header className="insight-heading"><div><h1>Phân tích khóa học</h1><p>Khóa nào được quan tâm và có bao nhiêu người thực sự đăng ký?</p></div><button onClick={refresh} disabled={loading}>Làm mới</button></header>
    <InsightFilters value={filter} change={setFilter} packages={data?.packages} />
    <InsightState loading={loading} error={error} refresh={refresh} />
    {data && <>
      <p className="insight-note">{data.scope} · Cập nhật {new Date(data.updatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · Đã đo {data.coveredDays}/{data.periodDays} ngày, từ {new Date(data.measuredSince).toLocaleDateString("vi-VN")}.</p>
      <dl className="insight-kpis">{counts?.map(([label, current, previous]) => <div key={label}><dt>{label}</dt><dd>{number(current)}</dd><small>{current !== null && previous !== null ? `${current - previous >= 0 ? "+" : ""}${number(current - previous)} so với kỳ trước` : "Chưa có kỳ so sánh cùng phạm vi"}</small></div>)}
        <div><dt>Tiền thu ròng</dt><dd>{money(data.totals.net)}</dd><small>{money(String(BigInt(data.totals.net) - BigInt(data.previous.net)))} so với kỳ trước</small></div></dl>
      {data.totals.views !== null && <p className="insight-note">{data.favoriteScope} Người xem gồm {number(data.viewers.accounts)} tài khoản và {number(data.viewers.browsers)} trình duyệt được cho phép nhận diện; tổng là ước tính giữa các thiết bị. Độ phủ: {number(data.viewers.identifiedViews)}/{number(data.totals.views)} lượt có mã người xem.</p>}
      <div className="insight-panels">
        {data.totals.views !== null ? <>
        <InsightPanel title="Mức quan tâm theo ngày" note="Đơn vị: lượt và người. Tổng người cả kỳ được khử trùng, không cộng từ từng ngày.">
          <InsightChart labels={labels} series={[{ name: "Lượt xem", values: data.daily.map(d => d.views) }, { name: "Người xem", values: data.daily.map(d => d.viewers) }]} line />
        </InsightPanel>
        <InsightPanel title="Khóa thu hút quan tâm" note="Chọn khóa để lọc toàn bộ báo cáo.">
          <label>Xếp hạng theo <select value={rankBy} onChange={e => setRankBy(e.target.value as typeof rankBy)}><option value="views">Lượt xem</option><option value="viewers">Người xem</option></select></label>
          {ranked.map(c => <div className="insight-row" key={c.id}><div><button onClick={() => setFilter({ ...filter, courseId: c.id, packageId: undefined })}>{c.name}</button><progress value={c[rankBy]} max={Math.max(1, ...ranked.map(c => c[rankBy]))} aria-label={c.name + " " + (rankBy === "views" ? "lượt xem" : "người xem")} /></div><span>{number(c.views)} lượt · {number(c.viewers)} người</span></div>)}
          {!ranked.length && <p>Chưa có khóa trong phạm vi này.</p>}
        </InsightPanel>
        <InsightPanel title="Tần suất và lượt quay lại" note={`${number(data.viewers.average)} lượt/người có mã · Quay lại ở phiên khác: ${percent(data.viewers.returnRate)}.`}>
          <InsightChart labels={["1 lần", "2–3 lần", "Từ 4 lần"]} series={[{ name: "Người xem", values: [data.viewers.once, data.viewers.twice, data.viewers.often] }]} />
        </InsightPanel>
        <InsightPanel title="Yêu thích cuối ngày" note={data.favoriteScope}>
          <InsightChart labels={labels} series={[{ name: "Đang yêu thích", values: data.daily.map(d => d.favorites) }]} line />
          <p className="insight-note">Trong kỳ: thêm {number(data.daily.reduce((n, d) => n + d.added, 0))}, bỏ {number(data.daily.reduce((n, d) => n + d.removed, 0))} lượt. Số cuối kỳ là số tài khoản còn yêu thích, không phải tổng lượt thêm.</p>
        </InsightPanel>
        </> : <InsightPanel title="Quan tâm và yêu thích"><p>Chưa có dữ liệu cùng phạm vi. Lượt xem, người xem và yêu thích được giữ ở cấp trung tâm; khoảng trước khi bắt đầu đo được để trống.</p></InsightPanel>}
        <InsightPanel title="Hành trình đăng ký" note={data.funnelAvailable ? "Nhóm bắt đầu trong kỳ, có mã người xem, gói có chỗ và đã đủ 7 ngày theo dõi." : "Chưa đủ dữ liệu cùng phạm vi để tính phễu."}>
          {data.funnelAvailable && <><InsightChart labels={["Có chỗ", "Xem lại", "Tạo đơn", "Xác nhận"]} series={[{ name: "Người / khóa", values: [data.funnel.eligible, data.funnel.preview, data.funnel.ordered, data.funnel.confirmed] }]} />
            <p>Tỷ lệ đăng ký: <strong>{percent(data.funnel.rate)}</strong></p>
            <div className="insight-table"><table><thead><tr><th>Bước</th><th>Tỷ lệ bước trước</th><th>Rời đi</th></tr></thead><tbody>{[
              ["Xem lại", data.funnel.preview, data.funnel.eligible], ["Tạo đơn", data.funnel.ordered, data.funnel.preview], ["Xác nhận", data.funnel.confirmed, data.funnel.ordered],
            ].map(([label, n, d]) => <tr key={label}><th>{label}</th><td>{percent(Number(d) ? Number(n) / Number(d) : null)}</td><td>{number(Number(d) - Number(n))}</td></tr>)}</tbody></table></div>
          </>}
          <p className="insight-note">{number(data.funnel.pending)} hành trình chưa đủ 7 ngày · {number(data.funnel.unlinked)} đăng ký chưa ghép nguồn · {number(data.funnel.open)} lượt xem học liệu mở được tách khỏi phễu mua.</p>
        </InsightPanel>
        {data.totals.views !== null && <InsightPanel title="Nhu cầu và chỗ học" note="Trạng thái tại thời điểm xem. Chưa tải được lịch được giữ riêng.">
          <InsightChart labels={data.availability.map(c => c.name)} stacked series={[
            { name: "Còn chỗ", values: data.availability.map(c => c.available) },
            { name: "Hết chỗ", values: data.availability.map(c => c.full) },
            { name: "Chưa có lớp / Khác", values: data.availability.map(c => c.no_class + c.closed + c.unknown + c.open) },
          ]} />
          <div className="insight-table"><table><thead><tr><th>Khóa</th><th>Có chỗ</th><th>Hết chỗ</th><th>Chưa có lớp</th><th>Dừng bán</th><th>Chưa rõ</th><th>Mở</th></tr></thead><tbody>
            {data.availability.map(c => <tr key={c.courseId}><th>{c.name}</th>{[c.available, c.full, c.no_class, c.closed, c.unknown, c.open].map((n, i) => <td key={i}>{number(n)}</td>)}</tr>)}
          </tbody></table></div>
        </InsightPanel>}
        {data.funnelAvailable && <InsightPanel title="Hiệu quả nguồn truy cập" note="Tỷ lệ trên cùng nhóm đủ điều kiện đã đủ 7 ngày theo dõi.">
          <InsightChart labels={data.sources.map(s => sources[s.source])} series={[{ name: "Đủ điều kiện", values: data.sources.map(s => s.eligible) }, { name: "Đã xác nhận", values: data.sources.map(s => s.confirmed) }]} />
          <div className="insight-table"><table><thead><tr><th>Nguồn</th><th>Lượt xem</th><th>Tỷ lệ đăng ký</th></tr></thead><tbody>{data.sources.map(s => <tr key={s.source}><th>{sources[s.source]}</th><td>{number(s.views)}</td><td>{percent(s.rate)}</td></tr>)}</tbody></table></div>
        </InsightPanel>}
        <InsightPanel title="Tiền nhận và hoàn theo khóa" note="VND · Theo ngày phát sinh do Payment ghi nhận, độc lập với ngày xem.">
          <InsightChart labels={ranked.map(c => c.name)} series={[{ name: "Đã nhận (VND)", values: ranked.map(c => Number(c.received)) }, { name: "Đã hoàn (VND)", values: ranked.map(c => Number(c.refunded)) }]} />
          <div className="insight-table"><table><thead><tr><th>Khóa</th><th>Đã nhận</th><th>Đã hoàn</th><th>Thu ròng</th></tr></thead><tbody>{ranked.map(c => <tr key={c.id}><th>{c.name}</th><td>{money(c.received)}</td><td>{money(c.refunded)}</td><td>{money(c.net)}</td></tr>)}</tbody></table></div>
          <p className="insight-note">Khoản nhận chưa phân bổ trong phạm vi đối chiếu toàn trung tâm: {money(data.unassignedReceived)}.</p>
        </InsightPanel>
        <InsightPanel title="Bắt đầu học sau đăng ký" note="Trong 7 ngày đầu có quyền · Chỉ nhóm có học liệu đo được và đã đủ thời gian quan sát.">
          <InsightChart labels={data.activation.map(c => c.name)} series={[{ name: "Bắt đầu học (%)", values: data.activation.map(c => c.rate === null ? null : c.rate * 100) }]} />
          {data.activation.map(c => <div key={c.courseId} className="insight-row"><div><strong>{c.name}</strong><progress value={c.started} max={c.eligible || 1} aria-label={c.name + " bắt đầu học"} /></div><span>{number(c.started)}/{number(c.eligible)} · {percent(c.rate)}</span></div>)}
          <details className="insight-data"><summary>Phân bố số phiên học</summary>{data.activation.map(c => <div key={c.courseId}><h3>{c.name}</h3><InsightChart labels={["0 phiên", "1 phiên", "2–3 phiên", "Từ 4 phiên"]} series={[{ name: "Học viên", values: [c.sessions.zero, c.sessions.once, c.sessions.twice, c.sessions.often] }]} /></div>)}</details>
        </InsightPanel>
      </div>
    </>}
  </div>;
}
