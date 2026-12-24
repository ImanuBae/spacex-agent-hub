"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { InsightsFilter } from "@spacex/contracts";
import { api, type Branch } from "../../../lib/services/classes";
import { allPages } from "../../../lib/services/crm";
import { courseService, type Course } from "../../../lib/services/courses";
import { useAuth } from "../../../src/context/AuthContext";
import "./insights.css";

export const number = (n: number | null | undefined) => n == null ? "—" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(n);
export const percent = (n: number | null) => n === null ? "Chưa đủ dữ liệu" : number(n * 100) + "%";
export const money = (n: string) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(BigInt(n));
export const sources: Record<string, string> = { home: "Trang chủ", catalog: "Danh mục", search: "Tìm kiếm", advisor: "Tư vấn", direct: "Trực tiếp", unknown: "Chưa rõ nguồn" };
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short" }).format(new Date());
const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
export function useInsights<T>(endpoint: string, filter: InsightsFilter) {
  const [revision, setRevision] = useState(0), [loaded, setLoaded] = useState<{ key: string; data?: T; error?: string }>();
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v !== undefined) as [string, string][]).toString();
  const key = endpoint + "?" + query + "/" + revision;
  useEffect(() => {
    let active = true;
    api<T>(endpoint + "?" + query).then(result => { if (active) setLoaded({ key, data: result.data }); },
      () => { if (active) setLoaded({ key, error: "Chưa tải được báo cáo. Hãy thử lại." }); });
    return () => { active = false; };
  }, [endpoint, query, key]);
  const current = loaded?.key === key ? loaded : undefined;
  return { data: current?.data, error: current?.error, loading: !current, refresh: () => setRevision(r => r + 1) };
}
export function useInsightFilter() {
  return useState<InsightsFilter>(() => ({ start: shift(today(), -29), end: today(), dataset: "live" }));
}
export function InsightFilters({ value, change, packages, study = false }: { value: InsightsFilter; change: (f: InsightsFilter) => void;
  packages?: { id: string; name: string; courseId: string }[]; study?: boolean }) {
  const { user } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]), [branches, setBranches] = useState<Branch[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string; courseId: string; branchId: string }[]>([]), [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([courseService.getAllCourses(), api<Branch[]>("branches"), study ? allPages<typeof classes[number]>("classes") : []]).then(([courses, branches, classes]) => {
      if (active) { setCourses(courses); setBranches(branches.data); setClasses(classes); }
    }).catch(() => { if (active) setError("Chưa tải được một số bộ lọc. Bạn vẫn có thể chọn khoảng ngày và thử tải lại trang."); });
    return () => { active = false; };
  }, [study]);
  const update = (patch: Partial<InsightsFilter>) => change({ ...value, ...patch });
  return <details className="insight-filters" open><summary>Bộ lọc báo cáo · Giờ Việt Nam</summary><div>
    <label>Khoảng ngày<select aria-label="Khoảng ngày" value="" onChange={e => { if (e.target.value) update({ start: shift(today(), 1 - Number(e.target.value)), end: today() }); }}>
      <option value="">Chọn nhanh</option>{[7, 30, 90].map(d => <option key={d} value={d}>{d} ngày gần nhất</option>)}</select></label>
    <label>Từ ngày<input type="date" value={value.start} max={value.end} onChange={e => { if (e.target.validity.valid && e.target.value) update({ start: e.target.value }); }} /></label>
    <label>Đến ngày<input type="date" value={value.end} min={value.start} max={today()} onChange={e => { if (e.target.validity.valid && e.target.value) update({ end: e.target.value }); }} /></label>
    <label>Khóa học<select value={value.courseId ?? ""} onChange={e => update({ courseId: e.target.value || undefined, packageId: undefined, classId: undefined })}>
      <option value="">Tất cả khóa</option>{courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {!study && <label>Gói học<select value={value.packageId ?? ""} onChange={e => update({ packageId: e.target.value || undefined })}><option value="">Tất cả gói</option>
      {packages?.filter(p => !value.courseId || p.courseId === value.courseId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    {!study && <label>Nguồn<select value={value.source ?? ""} onChange={e => update({ source: e.target.value as InsightsFilter["source"] || undefined })}><option value="">Tất cả nguồn</option>
      {Object.entries(sources).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
    <label>Chi nhánh<select value={value.branchId ?? ""} onChange={e => update({ branchId: e.target.value || undefined, classId: undefined })}>
      <option value="">{user?.role === "center_director" ? "Toàn trung tâm" : "Chi nhánh được cấp"}</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    {study && <label>Lớp học<select value={value.classId ?? ""} onChange={e => update({ classId: e.target.value || undefined })}><option value="">Tất cả lớp</option>
      {classes.filter(c => (!value.courseId || c.courseId === value.courseId) && (!value.branchId || c.branchId === value.branchId)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    <label>Nguồn dữ liệu<select value={value.dataset} onChange={e => update({ dataset: e.target.value as InsightsFilter["dataset"] })}><option value="live">Thực tế</option><option value="synthetic">Mô phỏng</option></select></label>
  </div>{error && <p role="status">{error}</p>}</details>;
}
export function InsightPanel({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return <section className="insight-panel"><h2>{title}</h2>{note && <p className="insight-note">{note}</p>}{children}</section>;
}
export function InsightState({ loading, error, refresh }: { loading: boolean; error?: string; refresh: () => void }) {
  return loading ? <p role="status">Đang tổng hợp dữ liệu…</p> : error ? <p role="alert">{error} <button onClick={refresh}>Thử lại</button></p> : null;
}
export function InsightChart({ labels, series, line = false, stacked = false, select }: { labels: string[]; series: { name: string; values: (number | null)[] }[];
  line?: boolean; stacked?: boolean; select?: (index: number) => void }) {
  const svg = useRef<SVGSVGElement>(null), [width, setWidth] = useState(720);
  useEffect(() => {
    if (!svg.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(svg.current); return () => observer.disconnect();
  }, []);
  const peak = Math.max(1, ...(stacked ? labels.map((_, i) => series.reduce((n, s) => n + (s.values[i] ?? 0), 0)) : series.flatMap(s => s.values.filter((v): v is number => v !== null)))), max = Math.ceil(peak / 4) * 4;
  const slot = (width - 68) / Math.max(1, labels.length);
  const x = (i: number) => 48 + (i + 0.5) * slot;
  const y = (n: number) => 156 - n / max * 132;
  const axis = (n: number) => n >= 1e6 ? number(n / 1e6) + "tr" : n >= 1000 ? number(n / 1000) + "k" : number(n);
  return <><div className="insight-legend">{series.map((s, i) => <span key={s.name}><i className={`series-${i}`} />{s.name}</span>)}</div>
    <svg ref={svg} className="insight-chart" viewBox={`0 0 ${width} 188`} role="img" aria-label={series.map(s => s.name).join(", ")}>
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="46" x2={width - 20} y1={y(max * i / 4)} y2={y(max * i / 4)} className="insight-gridline" /><text x="40" y={y(max * i / 4) + 4} textAnchor="end">{axis(max * i / 4)}</text></g>)}
      {series.map((s, si) => line ? <g key={s.name}><path className={`series-${si}`} fill="none" strokeWidth="2" d={s.values.map((v, i) => v === null ? "" : `${i && s.values[i - 1] !== null ? "L" : "M"}${x(i)},${y(v)}`).join(" ")} />
        {s.values.filter(v => v !== null).length === 1 && s.values.map((v, i) => v === null ? null : <circle key={i} className={`series-${si}`} cx={x(i)} cy={y(v)} r="3" />)}</g> :
        s.values.map((v, i) => { if (v === null) return null;
          const offset = stacked ? series.slice(0, si).reduce((n, previous) => n + (previous.values[i] ?? 0), 0) : 0;
          const bar = Math.min(50, slot * .7 / (stacked ? 1 : series.length));
          return <rect key={i} className={`series-${si}`} x={stacked ? x(i) - bar / 2 : x(i) - series.length * bar / 2 + si * bar} y={y(v + offset)}
            width={bar} height={156 - y(v)}><title>{labels[i]} · {s.name}: {number(v)}</title></rect>;
        }))}
      {labels.map((label, i) => <g key={i} role={select ? "button" : undefined} tabIndex={select ? 0 : undefined}
        aria-label={label + ": " + series.map(s => `${s.name} ${number(s.values[i])}`).join(", ")}
        onClick={() => select?.(i)} onKeyDown={e => { if (select && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(i); } }}>
        {select && <rect x={x(i) - slot / 2} y="20" width={slot} height="140" fill="transparent" />}
        {(labels.length <= 4 || i % Math.ceil(labels.length / Math.max(2, Math.floor(width / 95))) === 0 || i === labels.length - 1) && <text x={x(i)} y="178" textAnchor="middle">{label.length > 14 ? label.slice(0, 12) + "…" : label}</text>}
      </g>)}
    </svg>
    <details className="insight-data"><summary>Bảng dữ liệu biểu đồ</summary><div className="insight-table"><table><thead><tr><th>Nhóm</th>{series.map(s => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>
      {labels.map((label, i) => <tr key={i}><th scope="row">{select ? <button onClick={() => select(i)}>{label}</button> : label}</th>{series.map(s => <td key={s.name}>{number(s.values[i])}</td>)}</tr>)}
    </tbody></table></div></details></>;
}
