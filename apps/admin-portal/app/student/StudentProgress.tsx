"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { dayKey } from "../../lib/student-portal";
import { useStudent } from "./StudentShell";
import StudyCharts from "./StudyCharts";
import LearningInsights from "./LearningInsights";
import PortalOrbitLayer from "../ui/PortalOrbitLayer";
import { usePortalGsapMotion } from "../ui/usePortalGsapMotion";
import { ResourceState, StudentEmpty, StudentHeading, StudentPanel } from "./StudentUI";
import { useLibrary, useStudentClock } from "./portal-data";
import { useDeviceLearning } from "./learning-device";
import type { StudyCourse } from "./StudentLearning";

export function learningRows(courses: StudyCourse[], data: ReturnType<typeof useDeviceLearning>["data"]) {
  return courses.filter(course => course.lessonIds.length).map(course => {
    const record = course.progress?.version ? course.progress : data[course.courseCode];
    const completed = course.lessonIds.map(id => record?.lessons[id]).filter(lesson => lesson?.completed);
    return { course, record, completed };
  });
}

export function LearningActivity({ rows, days = 7 }: { rows: ReturnType<typeof learningRows>; days?: number }) {
  const today = useStudentClock();
  const byDay = new Map<string, number>();
  for (const { completed } of rows) {
    for (const lesson of completed) {
      if (typeof lesson?.completedAt !== "number" || !Number.isFinite(lesson.completedAt)) continue;
      const key = dayKey(new Date(lesson.completedAt));
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
  }
  const chart = Array.from({ length: days }, (_, index) => {
    const day = dayKey(new Date(today - (days - index - 1) * 86400000));
    return { day, count: byDay.get(day) ?? 0 };
  });
  const max = Math.max(1, ...chart.map(item => item.count));
  return <>
    <p className="sp-muted">Số bài đã đánh dấu học xong</p>
    <div className="sp-week" data-days={days} aria-label="Hoạt động tự học">
      {chart.map(({ day, count }, index) => <div key={day} className="sp-week-day" title={`${day}: ${count} bài`} aria-label={`Ngày ${day}, ${count} bài`}>
        {days < 10 && <strong>{count}</strong>}
        <div><span style={{ height: `${Math.max(2, count / max * 100)}%` }} data-current={count > 0} /></div>
        <small>{days < 10 || index % 5 === 0 || index === days - 1 ? day.slice(8) : ""}</small>
      </div>)}
    </div>
    <details className="sp-study-data">
      <summary>Bảng hoạt động tự học</summary>
      <div className="sp-study-table"><table><thead><tr><th>Ngày</th><th>Bài đã học</th></tr></thead>
        <tbody>{chart.map(row => <tr key={row.day}><th>{row.day.split("-").reverse().join("/")}</th><td>{row.count}</td></tr>)}</tbody>
      </table></div>
    </details>
  </>;
}

export default function StudentProgress() {
  const { account } = useStudent();
  const { data } = useDeviceLearning(account.id);
  const library = useLibrary<StudyCourse[]>();
  const [filter, setFilter] = useState("");
  const all = learningRows(library.data ?? [], data);
  const rows = all.filter(r => !filter || r.course.courseCode === filter);
  const [days, setDays] = useState(7);
  const total = rows.reduce((count, row) => count + row.course.lessonIds.length, 0);
  const done = rows.reduce((count, row) => count + row.completed.length, 0);
  const progressRef = useRef<HTMLDivElement>(null);
  usePortalGsapMotion(progressRef, ".sp-stats-progress > .sp-stat, .sp-detail-grid > .sp-panel, .sp-stack-panel");
  return <div ref={progressRef} className="sp-stitch-progress">
    <span className="sp-v5-eyebrow">CỔNG HỌC VIÊN V5 · TIẾN ĐỘ &amp; KỸ NĂNG</span>
    <StudentHeading title="Tiến độ học tập" subtitle="Theo dõi các bài tự học đã đánh dấu học xong." />
    <ResourceState error={library.error} retry={library.reload} loading={!library.data} />
    {all.length > 0 && <div className="sp-filters">
      <label>Khóa học<select value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">Tất cả khóa học</option>
        {all.map(r => <option key={r.course.courseCode} value={r.course.courseCode}>{r.course.courseName}</option>)}
      </select></label>
      <div className="sp-view" role="group" aria-label="Khoảng thời gian">
        {[7,30].map(n => <button key={n} className="sp-button" aria-pressed={days === n} onClick={() => setDays(n)}>{n} ngày</button>)}
      </div>
    </div>}

    {library.data && !rows.length && <StudentEmpty title="Chưa có bài tự học được cấp cho bạn" icon="progress"><Link className="sp-text-link" href="/student/hoc-lieu">Xem học liệu →</Link></StudentEmpty>}
    {rows.length > 0 && <>
      <div className="sp-stats sp-stats-progress">
        <div className="sp-stat"><span>Bài tự học đã đánh dấu</span><strong>{done}/{total}</strong></div>
        <div className="sp-stat"><span>Tiến độ tự học</span><strong>{Math.round(done / total * 100)}%</strong></div>
        <div className="sp-stat"><span>Bài còn lại</span><strong>{total-done}</strong></div>
      </div>
      <div className="sp-detail-grid">
        <StudentPanel title="Hoạt động tự học" className="portal-orbit-host" backdrop={<PortalOrbitLayer variant="student" />}>
          <LearningActivity rows={rows} days={days} />
        </StudentPanel>
        <StudentPanel title="Tiến độ theo khóa">
          {rows.map(({ course, completed, record }) => {
            const next = course.lessonIds.find(id => !record?.lessons[id]?.completed);
            return <Link className="sp-progress-row" key={course.courseCode}
              href={`/student/hoc-lieu/${course.courseCode}` + (next ? "/" + next : "")}>
              <span className="sp-text-link">{course.courseName}</span>
              <strong>{completed.length}/{course.lessonIds.length} bài</strong>
              <progress value={completed.length} max={course.lessonIds.length} aria-label={course.courseName} />
            </Link>;
          })}
        </StudentPanel>
      </div>
      <StudyCharts days={days} filter={filter} />
    </>}
    <LearningInsights filter={filter} />
    <StudentPanel className="sp-stack-panel" title="Đánh giá của khóa học">
      <p className="sp-muted">Tiến độ do bạn đánh dấu. Kết quả quiz tự luyện hiển thị sau khi nộp và không thay đổi tiến độ.</p>
      <div className="sp-actions"><Link className="sp-text-link" href="/student/bai-tap">Bài tập →</Link><Link className="sp-text-link" href="/student/bai-thi">Kiểm tra & bài thi →</Link></div>
    </StudentPanel>
  </div>;
}
