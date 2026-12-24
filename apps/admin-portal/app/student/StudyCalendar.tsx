"use client";

import { useState } from "react";
import Link from "next/link";
import type { StudyCourse, StudyPreview, StudySettings, StudyView } from "@spacex/contracts";
import { lesson, shortDate, StudyError, tasks, useStudy } from "./StudyToday";
import { StudentPanel } from "./StudentUI";

function recommend(courses: StudyCourse[], goal: string, known: string[]) {
  const selected = new Map<string, string>();
  const visited = new Set<string>();
  function include(c: StudyCourse, reason: string) {
    if (visited.has(c.id)) return;
    visited.add(c.id);
    for (const code of c.learning?.prerequisites ?? []) {
      const prior = courses.find(p => p.code === code);
      if (prior && prior.lessons.some(l => !l.done)) include(prior, "Khóa tiên quyết của " + c.name);
    }
    for (const skill of c.learning?.requires ?? []) {
      if (known.includes(skill)) continue;
      const prior = courses.find(p => p.id !== c.id && p.learning?.skills?.includes(skill));
      if (prior && prior.lessons.some(l => !l.done)) include(prior, "Bổ sung kỹ năng " + skill);
    }
    selected.set(c.id, reason);
  }
  for (const course of courses) {
    if (course.code === goal) include(course, "Khóa bạn muốn hoàn thành");
    else if (course.learning?.skills?.includes(goal)) include(course, "Rèn kỹ năng " + goal);
  }
  return selected;
}

function Week({ data, preview, draft = false }: { data: StudyView; preview: StudyPreview; draft?: boolean }) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(data.today) + i * 86400000).toISOString().slice(0,10));
  return <>
    <p>{preview.finish ? <>Dự kiến hoàn tất <strong>{preview.finish.split("-").reverse().join("/")}</strong></> :
      preview.total ? "Chưa đủ thời gian có quyền học để xếp hết bài." : "Không còn bài mới cần xếp."}</p>
    {preview.warnings.map(warning => <p className="sp-study-warning" key={warning}>{warning}</p>)}
    <div className="sp-study-week">
      {days.map((date, i) => {
        const items = i === 0 && (!draft || data.settings) ? tasks(data.days.at(-1)) :
          preview.days.find(d => d.day === date)?.items ?? [];
        return <details key={date}>
          <summary>{!i ? "Hôm nay" : shortDate(date)} <strong>{items.length ? items.length + " bài" : "Nghỉ"}</strong></summary>
          <ol>{items.map(item => {
            const entry = lesson(data, item);
            return <li key={item.id}><div>{entry.href ? <Link className="sp-text-link" href={entry.href}>{entry.title}</Link> : entry.title}
              <small>{entry.course}</small></div><span>{item.done ? "Đã xong" : item.kind === "makeup" ? "Học bù" : "Bài mới"}</span></li>;
          })}</ol>
        </details>;
      })}
    </div>
  </>;
}

export function ReminderSettings() {
  const { data, send, busy } = useStudy();
  if (!data?.settings) return <Link className="sp-text-link" href="/student/lich-hoc#tu-hoc">Lập lịch tự học →</Link>;
  return <form className="sp-filters sp-study-settings" key={data.version} onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void send({ kind: "notification", version: data.version, reminder: form.has("enabled") ? String(form.get("time")) : null });
  }}>
    <label>Giờ nhắc tự học<input name="time" type="time" required defaultValue={data.settings.reminder ?? "20:00"} /></label>
    <label><input type="checkbox" name="enabled" defaultChecked={!!data.settings.reminder} /> Nhắc trong cổng học viên</label>
    <button className="sp-button" disabled={busy}>Lưu giờ nhắc</button>
    <StudyError />
  </form>;
}

function Editor({ data, close }: { data: StudyView; close: () => void }) {
  const { busy, send } = useStudy();
  const { courses, today, settings } = data;
  const first = courses.find(c => c.lessons.some(l => !l.done)) ?? courses[0];
  const [version] = useState(data.version);
  const [form, setForm] = useState<StudySettings>(() => settings ? {
    ...settings,
    goal: courses.some(c => c.code === settings.goal || c.learning?.skills?.includes(settings.goal)) ? settings.goal : first.code,
    known: settings.known.filter(s => courses.some(c => c.learning?.requires?.includes(s) || c.learning?.skills?.includes(s))),
    courseIds: settings.courseIds.filter(id => courses.some(c => c.id === id)),
  } : {
    start: today, deadline: new Date(Date.parse(today) + 13 * 86400000).toISOString().slice(0,10),
    goal: first.code, courseIds: [...recommend(courses, first.code, []).keys()], known: [],
    limit: 3, weekdays: [1,2,3,4,5], reminder: "20:00",
  });
  const [preview, setPreview] = useState<StudyPreview>();
  const selected = form.courseIds;
  const skills = [...new Set(courses.flatMap(c => c.learning?.skills ?? []))];
  const requires = [...new Set(courses.flatMap(c => [...(c.learning?.requires ?? []), ...(c.learning?.skills ?? [])]))];
  const suggestions = recommend(courses, form.goal, form.known);
  function update(patch: Partial<StudySettings>) {
    setPreview(undefined);
    const next = { ...form, ...patch };
    if (patch.goal || patch.known) next.courseIds = [...recommend(courses, next.goal, next.known).keys()];
    if (patch.courseIds?.length && !courses.some(c => next.courseIds.includes(c.id) &&
      (c.code === next.goal || c.learning?.skills?.includes(next.goal)))) {
      next.goal = courses.find(c => c.id === next.courseIds[0])!.code;
    }
    setForm(next);
  }
  function move(i: number, delta: number) {
    const courseIds = [...selected];
    courseIds.splice(i + delta, 0, ...courseIds.splice(i,1));
    update({ courseIds });
  }
  const sorted = [...courses].sort((a,b) => (selected.includes(a.id) ? selected.indexOf(a.id) : Infinity) -
    (selected.includes(b.id) ? selected.indexOf(b.id) : Infinity));
  const ready = selected.length && form.weekdays.length && form.limit > 0;
  return <form onSubmit={async event => {
    event.preventDefault();
    if (!ready) return;
    const response = await send({ kind: "preview", settings: form, version });
    setPreview(response?.draft);
  }}>
    <fieldset disabled={busy}>
      <div className="sp-filters">
        <label>Mục tiêu<select aria-label="Mục tiêu" value={form.goal} onChange={e => update({ goal: e.target.value })}>
          <optgroup label="Hoàn thành khóa học">{courses.map(c => <option value={c.code} key={c.id}>{c.name}</option>)}</optgroup>
          {skills.length > 0 && <optgroup label="Đạt kỹ năng">{skills.map(s => <option key={s}>{s}</option>)}</optgroup>}
        </select></label>
      </div>
      {requires.length > 0 && <div className="sp-study-checks"><strong>Kỹ năng đã biết</strong>
        {requires.map(s => <label key={s}><input type="checkbox" checked={form.known.includes(s)} disabled={!form.known.includes(s) && form.known.length >= 50}
          onChange={e => update({ known: e.target.checked ? [...form.known, s] : form.known.filter(k => k !== s) })} /> {s}</label>)}</div>}
      <h3>Thứ tự khóa học</h3>
      <ol>{sorted.map(c => {
        const i = selected.indexOf(c.id);
        return <li key={c.id}><label><input type="checkbox" checked={i >= 0}
          onChange={e => update({ courseIds: e.target.checked ? [...selected, c.id] : selected.filter(id => id !== c.id) })} />
          {i >= 0 && " " + (i+1) + ". "} {c.name}
          <small>{c.lessons.filter(l => !l.done).length} bài còn lại · {suggestions.get(c.id) ?? "Tự chọn thứ tự"}</small>
        </label>{i >= 0 && selected.length > 1 && <div className="sp-actions">
          <button className="sp-button" type="button" aria-label={"Đưa lên " + c.name} disabled={!i} onClick={() => move(i,-1)}>↑</button>
          <button className="sp-button" type="button" aria-label={"Đưa xuống " + c.name} disabled={i === selected.length-1} onClick={() => move(i,1)}>↓</button>
        </div>}</li>;
      })}</ol>
      <div className="sp-filters">
        <label>Bắt đầu<input type="date" required min={data.settings?.start && data.settings.start < today ? data.settings.start : today}
          value={form.start} onChange={e => update({ start: e.target.value })} /></label>
        <label>Muốn hoàn tất<input type="date" required min={form.start} value={form.deadline} onChange={e => update({ deadline: e.target.value })} /></label>
        <label>Tối đa mỗi ngày<input type="number" step="1" min="1" required value={form.limit || ""}
          onChange={e => update({ limit: Number(e.target.value) })} /></label>
        {form.reminder !== null && <label>Giờ nhắc<input type="time" required value={form.reminder} onChange={e => update({ reminder: e.target.value })} /></label>}
      </div>
      <div className="sp-study-checks">
        <strong>Ngày rảnh</strong>
        {[1,2,3,4,5,6,0].map(d => <label key={d}><input type="checkbox" checked={form.weekdays.includes(d)}
          onChange={e => update({ weekdays: e.target.checked ? [...form.weekdays,d] : form.weekdays.filter(k => k !== d) })} />
          {d ? " T" + (d+1) : " CN"}</label>)}
        <label><input type="checkbox" checked={form.reminder !== null} onChange={e => update({ reminder: e.target.checked ? "20:00" : null })} /> Nhắc học</label>
      </div>
      {!ready && <p>Chọn ít nhất một khóa, một ngày rảnh và số bài mỗi ngày.</p>}
      {data.settings && <p>Lịch mới áp dụng từ ngày mai. Danh sách hôm nay được giữ nguyên.</p>}
      {preview && <div className="sp-study-notice"><h3>Xem trước 7 ngày</h3><Week data={data} preview={preview} draft /></div>}
      <div className="sp-actions">
        {!preview?.preview ? <button className="sp-button sp-primary" type="submit" disabled={!ready}>Xem trước lịch</button> :
          <button className="sp-button sp-primary" type="button" onClick={async () => {
            if (await send({ kind: "save", settings: form, version, preview: preview.preview! })) close();
          }}>Xác nhận lịch</button>}
        <button className="sp-button" type="button" onClick={close}>Bỏ qua</button>
      </div>
    </fieldset>
  </form>;
}

export default function StudyCalendar() {
  const { data, busy, send } = useStudy();
  const [editing, setEditing] = useState(false);
  return <div id="tu-hoc"><StudentPanel title="Lịch tự học" className="sp-study">
    <StudyError />
    {!data ? <p>Đang cập nhật lịch tự học…</p> : editing && data.courses.length ? <Editor key={data.version} data={data} close={() => setEditing(false)} /> : <>
      {!data.courses.length ? <p>Chưa có khóa được cấp quyền và lưu tiến độ trên máy chủ.</p> : <>
        {data.settings ? <>
          <p>{data.paused ? "Đang tạm dừng" : "7 ngày tới"} · Tối đa {data.settings.limit} bài/ngày · Hạn {data.settings.deadline.split("-").reverse().join("/")}</p>
          {data.forecast && <Week data={data} preview={data.forecast} />}
        </> : <p>Chọn nhịp tự học riêng. Lịch lớp với giảng viên giữ nguyên.</p>}
        <div className="sp-actions">
          <button className="sp-button sp-primary" onClick={() => setEditing(true)}>{data.settings ? "Đổi lịch" : "Lập lịch tự học"}</button>
          {data.settings && <button className="sp-button" disabled={busy} onClick={() =>
            void send({ kind: "pause", version: data.version, paused: !data.paused })}>{data.paused ? "Tiếp tục lịch" : "Tạm dừng"}</button>}
        </div>
      </>}
    </>}
  </StudentPanel></div>;
}
