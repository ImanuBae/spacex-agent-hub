"use client";

import Link from "next/link";
import { useState } from "react";
import { lesson, shortDate, StudyError, tasks, useStudy } from "./StudyToday";
import { StudentPanel } from "./StudentUI";

export default function StudyCharts({ days, filter }: { days: number; filter: string }) {
  const { data, error } = useStudy();
  const [selected, setSelected] = useState("");
  const [series, setSeries] = useState("");
  if (error) return <StudyError />;
  if (!data?.settings) return null;
  const courses = data.courses.filter(c => !filter || c.code === filter);
  const course = courses.find(c => c.id === series) ?? courses.find(c => data.settings?.courseIds.includes(c.id));
  if (!course) return <p className="sp-muted">Khóa học chưa có lịch tự học.</p>;
  const include = (item: {courseId: string}) => courses.some(c => c.id === item.courseId);
  const rows = data.days.slice(-days).map(day => {
    const items = tasks(day).filter(include);
    const done = items.filter(i => i.done).length;
    return { ...day, items, done, total: items.length, extra: day.extra.filter(include), point: day.cumulative[course.id] };
  });
  const chosen = rows.find(d => d.day === selected) ?? rows.at(-1);
  if (!chosen) return null;
  const max = Math.max(1, ...rows.map(r => r.total));
  const height = Math.max(1, ...rows.map(r => Math.max(r.point?.actual ?? 0, r.point?.target ?? 0)));
  const x = (i: number) => rows.length === 1 ? 50 : 3 + 94 * i / (rows.length - 1);
  const y = (n: number) => 94 - n * 86 / height;
  const line = (field: "target" | "actual") => rows.map((r,i) => r.point ?
    (rows[i-1]?.point ? "L" : "M") + x(i) + "," + y(r.point[field]) : "").join(" ");
  return <StudentPanel title="Kế hoạch và kết quả" className="sp-study sp-stack-panel">
    <p>Chọn ngày để xem bài đã học, bài còn thiếu và phần học trước. Ngày hôm nay là tạm tính.</p>
    <div className="sp-study-plots">
      <section>
        <h3>Số bài theo ngày</h3>
        <p className="sp-study-legend"><span>Đã xếp</span><span>Đã xong trong lịch</span></p>
        <div className="sp-study-bars">
          {rows.map((r,i) => <button key={r.day} aria-pressed={chosen.day === r.day} onClick={() => setSelected(r.day)}
            aria-label={shortDate(r.day) + (r.total ? " đã xong " + r.done + "/" + r.total : " không có lịch")}>
            <strong>{r.total ? r.done + "/" + r.total : "—"}</strong>
            <span><i style={{height: 100*r.total/max + "%"}} /><i style={{height: 100*r.done/max + "%"}} /></span>
            <small>{rows.length < 10 || i%5===0 || i===rows.length-1 ? shortDate(r.day) : " "}</small>
          </button>)}
        </div>
      </section>
      <section>
        <h3>Tiến độ tích lũy</h3>
        <select aria-label="Khóa học trên đường tích lũy" value={course.id} onChange={e => setSeries(e.target.value)}>
          {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <p className="sp-study-legend"><span>Mục tiêu</span><span>Đã học</span></p>
        <div className="sp-study-line">
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={line("target")} strokeDasharray="5 3" />
            <path d={line("actual")} />
          </svg>
          {rows.map((r,i) => r.point && <button key={r.day} style={{left:x(i)+"%", top:y(r.point.actual)+"%"}}
            aria-label={shortDate(r.day) + " tích lũy " + r.point.actual + " bài, mục tiêu " + r.point.target}
            aria-pressed={chosen.day === r.day} onClick={() => setSelected(r.day)} />)}
        </div>
          <div className="sp-study-axis"><small>{shortDate(rows[0].day)}</small>
            {rows.length > 1 && <small>{shortDate(rows[rows.length-1].day)}</small>}</div>
          <p>{shortDate(chosen.day)} · {chosen.point ? `${chosen.point.actual} bài đã học, mục tiêu ${chosen.point.target} bài` : "Chưa có mục tiêu"}</p>
        {data.forecast?.finish && <p>Dự kiến hoàn tất lộ trình ngày {shortDate(data.forecast.finish)}.</p>}
      </section>
    </div>
    <h3>{shortDate(chosen.day)} · {chosen.total ? chosen.done + "/" + chosen.total + " bài" : "Không có lịch"}{!chosen.closed && " · Tạm tính"}</h3>
    <ol>{[...chosen.items, ...chosen.extra].map(i => {
      const entry = lesson(data, i);
      return <li key={i.courseId + i.lessonId}><div>{entry.href ? <Link className="sp-text-link" href={entry.href}>{entry.title}</Link> : entry.title}</div>
        <span>{"done" in i && "kind" in i ? (i.kind === "makeup" ? "Học bù · " : "") + (i.done ? "Đã xong" : "Còn thiếu")
          : "ahead" in i && i.ahead ? "Học trước" : "Ngoài lịch"}</span></li>;
    })}</ol>
    <details>
      <summary>Bảng số liệu theo ngày</summary>
      <div className="sp-study-table"><table><caption>Tích lũy theo khóa {course.name}</caption>
        <thead><tr><th>Ngày</th><th>Đã xếp</th><th>Đã xong</th><th>Ngoài lịch</th><th>Mục tiêu tích lũy</th><th>Đã học tích lũy</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.day}><th><button className="sp-text-link" onClick={() => setSelected(r.day)}>{shortDate(r.day)}</button></th>
          <td>{r.total || "—"}</td><td>{r.total ? r.done : "—"}</td><td>{r.extra.length}</td><td>{r.point?.target ?? "—"}</td><td>{r.point?.actual ?? "—"}</td></tr>)}</tbody>
      </table></div>
    </details>
  </StudentPanel>;
}
