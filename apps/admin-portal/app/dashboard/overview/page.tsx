"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { api, dateTime, type Branch } from "../../../lib/services/classes";
import { allPages, stages, type LeadView } from "../../../lib/services/crm";
import { courseService, type Course } from "../../../lib/services/courses";
import { useAuth } from "../../../src/context/AuthContext";
import { directorReportScopeKey } from "../../../lib/director-report-scope";
import { ErrorMessage, Field } from "../components/OperationUI";
import type { StudyInsights } from "@spacex/contracts";
import { useInsights, InsightState } from "../components/InsightUI";
import LearningModelGovernance from "../study-progress/LearningModelGovernance";
import AdminWorkQueue, { LegacyOperationsQueue } from "./AdminWorkQueue";

type Summary = {
  confirmed: string; received: string; refunded: string; unassignedReceived: string;
  leads: string | null; auditWrites: string | null; capacity: string | null; seats: string | null;
  conversations: string | null; responses: string | null; averageResponseMs: string | null; aiReplies: string | null;
  projectedAt: string | null; coveredDays: number; periodDays: number;
};
const calendarDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Saigon", dateStyle: "short" });
const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat("vi-VN");
const numberOrMissing = (value: string | null | undefined) => value == null ? "Chưa có dữ liệu" : integer.format(BigInt(value));
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });

function period(month: string, today: string) {
  const [year, ordinal] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, ordinal, 0)).toISOString().slice(0, 10);
  return { start: month + "-01", end: last < today ? last : today };
}

export default function OverviewPage() {
  const { user, loading } = useAuth();
  const scope = directorReportScopeKey(user);
  if (!scope) return loading ? <p role="status">Đang xác minh phạm vi báo cáo…</p> : <p role="alert">Không có phạm vi báo cáo được xác minh.</p>;
  return <OverviewContent key={scope} />;
}

function OverviewContent() {
  const { user } = useAuth();
  const today = calendarDay.format(new Date()), currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth), [branch, setBranch] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [branches, setBranches] = useState<Branch[]>([]), [branchError, setBranchError] = useState<unknown>();
  const [loaded, setLoaded] = useState<{ key: string; result?: Summary; error?: unknown }>();
  const range = period(month, today);
  const query = new URLSearchParams({ ...range, ...(branch ? { branchId: branch } : {}) }).toString();
  const requestKey = query + "/" + attempt;
  useEffect(() => {
    let active = true;
    api<Branch[]>("branches").then(({ data }) => {
      if (active) { setBranches(data); setBranchError(null); }
    }, error => { if (active) setBranchError(error); });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    let active = true;
    api<Summary>("reports?" + query).then(({ data }) => {
      if (active) setLoaded({ key: requestKey, result: data });
    }, () => {
      if (active) setLoaded({ key: requestKey, error: new Error("Không tải được báo cáo. Hãy thử lại.") });
    });
    return () => { active = false; };
  }, [query, requestKey]);
  const current = loaded?.key === requestKey ? loaded : undefined, report = current?.result;
  const center = user?.role === "center_director";
  const canReadWorkQueue = center || user?.role === "branch_director";
  const reload = () => setAttempt(value => value + 1);

  return <div className="ops admin13-overview admin-v5-overview">
    <header className="admin-v5-intro">
      <div className="admin-v5-intro-scope">
        <span className="admin-v5-badge admin-v5-badge-gold">{center ? "Giám đốc trung tâm" : "Giám đốc chi nhánh"}</span>
        <span className="admin-v5-badge admin-v5-badge-info">{center ? "Toàn trung tâm" : "Chi nhánh được cấp"}</span>
      </div>
      <h1 id="view-heading"><span className="admin-v5-heading-desktop">Hàng chờ công việc &amp; phân tích tổng hợp</span><span className="admin-v5-heading-mobile">Việc cần xử lý</span></h1>
      <p className="admin-v5-subcopy">Ưu tiên việc cần xử lý theo đúng vai trò và phạm vi chi nhánh trước khi xem chỉ số tổng hợp.</p>
    </header>

    {canReadWorkQueue && <>
      <AdminWorkQueue />
      <section className="admin-v5-legacy" aria-label="Đối soát và đăng ký hiện có">
        <h2>Đối soát và đăng ký hiện có</h2>
        <LegacyOperationsQueue center={center} branch={branch} branches={branches} />
      </section>
    </>}
    <section className="ops-panel" aria-labelledby="report-heading" aria-busy={!current}>
      <div className="ops-heading"><div><h2 id="report-heading">Báo cáo đăng ký và thanh toán</h2><p className="muted">Số liệu tổng hợp theo phạm vi truy cập · Giờ Việt Nam</p></div>
        <button type="button" onClick={reload} disabled={!current}>Làm mới báo cáo</button></div>
      <div className="ops-filters">
        <Field name="report-month" label="Tháng báo cáo"><input type="month" id="report-month" value={month} min="2000-01" max={currentMonth}
          onChange={event => { if (event.target.validity.valid && /^\d{4}-\d{2}$/.test(event.target.value)) setMonth(event.target.value); }} /></Field>
        <Field name="report-branch" label="Chi nhánh"><select id="report-branch" value={branch} onChange={event => setBranch(event.target.value)}>
          <option value="">{center ? "Toàn trung tâm" : "Chi nhánh được cấp"}</option>
          {branches.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          {center && <option value="unassigned">Chưa gán chi nhánh</option>}
        </select></Field>
      </div>
      <p className="muted">Kỳ {range.start.split("-").reverse().join("/")} – {range.end.split("-").reverse().join("/")}</p>
      <ErrorMessage error={branchError} />
      <ErrorMessage error={current?.error} retry={reload} />
      {!current && <p role="status">Đang tải báo cáo…</p>}
      {report && report.coveredDays === 0 && <p role="status">Chưa có kỳ đã tổng hợp. Hãy tải lại sau khi dữ liệu được đối chiếu.</p>}
      {report && report.coveredDays > 0 && <>
        <div className="admin13-metrics" aria-label="Chỉ số đăng ký và thanh toán">
          {(branch === "unassigned" ? [["Tiền chưa gán chi nhánh", currency.format(BigInt(report.unassignedReceived))]] : [
            ["Đơn đã xác nhận", integer.format(BigInt(report.confirmed))],
            ["Tiền đã nhận", currency.format(BigInt(report.received))],
            ["Tiền đã hoàn", currency.format(BigInt(report.refunded))],
            ...(center && !branch ? [["Tiền chưa gán chi nhánh", currency.format(BigInt(report.unassignedReceived))]] : []),
          ]).map(([label, value]) => <article key={label} className="admin13-metric">
            <h3>{label}</h3><p>{value}</p>
          </article>)}
        </div>
        {branch !== "unassigned" && <dl className="admin13-metrics" aria-label="Chỉ số vận hành">
          {[
            ["Lead mới", numberOrMissing(report.leads)],
            ["Tỷ lệ lấp lớp", report.capacity && Number(report.capacity) > 0
              ? percent.format(Number(report.seats) / Number(report.capacity)) : "Chưa có lớp trong kỳ"],
            ["Phản hồi đầu tiên của nhân viên", report.averageResponseMs == null
              ? "Chưa có phản hồi" : integer.format(Math.round(Number(report.averageResponseMs) / 1000)) + " giây"],
            ["Phản hồi AI đã giao", numberOrMissing(report.aiReplies)],
            ["Hoạt động ghi audit CRM", numberOrMissing(report.auditWrites)],
          ].map(([label, value]) => <div key={label} className="admin13-metric"><dt>{label}</dt><dd className="font-semibold">{value}</dd></div>)}
        </dl>}
        <p className="muted" role="status">Đã tổng hợp {report.coveredDays}/{report.periodDays} ngày{report.projectedAt && <> · Cập nhật {dateTime(report.projectedAt)}</>}</p>
      </>}
    </section>
    {branch !== "unassigned" ? <OverviewStudyAggregate range={range} branch={branch} center={center} /> : <section className="ops-panel"><h2>Phân tích tổng hợp (Chỉ đọc)</h2><p className="muted">Chỉ số học tập không áp dụng cho dòng tiền chưa gán chi nhánh.</p><Link className="ops-link" href="/dashboard/study-progress">Mở tiến độ học tập →</Link></section>}
    <CurrentActivity />
  </div>;
}

function OverviewStudyAggregate({ range, branch, center }: { range: { start: string; end: string }; branch: string; center: boolean }) {
  const filter = { ...range, dataset: "live" as const, ...(branch ? { branchId: branch } : {}) };
  const report = useInsights<StudyInsights>("reports/study", filter);
  const scopeLabel = center ? "Toàn trung tâm" : "Chi nhánh được cấp";
  return <section className="admin-v5-aggregate" data-testid="admin-aggregate-insights" aria-label="Phân tích tổng hợp kỹ năng và mức tham gia">
    {report.data ? <LearningModelGovernance report={report.data} dataset="live" filter={filter} scopeLabel={scopeLabel} /> :
      <section className="ops-panel" aria-busy={report.loading}>
        <div className="ops-heading"><div><h2>Phân tích tổng hợp kỹ năng &amp; mức tham gia (Chỉ đọc)</h2>
          <p className="muted">Chỉ số tổng hợp theo kỳ và phạm vi báo cáo. Không đưa ra điểm rủi ro cá nhân.</p></div></div>
        <InsightState loading={report.loading} error={report.error} refresh={report.refresh} />
      </section>}
    <nav className="admin-v5-analysis-links" aria-label="Phân tích đào tạo">
      <Link className="ops-link" href="/dashboard/study-progress">Xem tiến độ &amp; quản trị ML →</Link>
      <Link className="ops-link" href="/dashboard/course-analytics">Phân tích khóa học →</Link>
    </nav>
  </section>;
}

function CurrentActivity() {
  const [courses, setCourses] = useState<Course[]>();
  const [leads, setLeads] = useState<LeadView[]>();
  const [courseError, setCourseError] = useState(false), [leadError, setLeadError] = useState(false);
  useEffect(() => {
    let active = true;
    void courseService.getAllCourses().then(value => { if (active) setCourses(value); }, () => { if (active) setCourseError(true); });
    void allPages<LeadView>("crm/leads").then(value => { if (active) setLeads(value); }, () => { if (active) setLeadError(true); });
    return () => { active = false; };
  }, []);
  return <section className="ops-panel"><h2>Tư vấn và khóa học hiện tại</h2>
    <p>{courseError ? "Không tải được danh sách khóa học." : courses ? `${courses.length} khóa học` : "Đang tải khóa học…"}</p>
    <p>{leadError ? "Không tải được dữ liệu CRM." : leads ? `${leads.length} học viên tiềm năng` : "Đang tải học viên tiềm năng…"}</p>
    {leads?.slice(0, 5).map(lead => <article className="n8n06-row" key={lead.id}>
      <div><strong>{lead.contactName}</strong><p className="muted">{courses?.find(course => course.id === lead.courseId)?.name ?? "Chưa xác minh khóa học"}</p></div>
      <span className="status">{stages[lead.stage]}</span>
    </article>)}
  </section>;
}
