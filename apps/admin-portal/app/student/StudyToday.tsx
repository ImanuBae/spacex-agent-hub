"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { StudyCommand, StudyDay, StudyItem, StudyView } from "@spacex/contracts";
import { StudentPanel } from "./StudentUI";
import "./study.css";

type Study = {
  data?: StudyView; error?: string; busy: boolean;
  send: (command: StudyCommand) => Promise<StudyView | undefined>; refresh: () => void;
};
const Context = createContext<Study | null>(null);
export function useStudy() {
  const context = useContext(Context);
  if (!context) throw new Error("Missing study context");
  return context;
}

export function StudyProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [data, setData] = useState<StudyView>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const pendingRefresh = useRef(false);
  const sequence = useRef(0);
  const writing = useRef(false);
  const send = useCallback(async (command: StudyCommand) => {
    if (writing.current) {
      if (command.kind === "view") pendingRefresh.current = true;
      return;
    }
    const mutation = command.kind !== "view";
    const id = ++sequence.current;
    if (mutation) {
      writing.current = true;
      setBusy(true);
    }
    try {
      const response = await fetch("/api/student-library?study", {
        method: "POST", body: JSON.stringify(command), cache: "no-store", headers: { "content-type": "application/json" },
      });
      if (response.status === 401) window.dispatchEvent(new Event("hub:unauthorized"));
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || "Chưa tải được lịch tự học.");
      if (id !== sequence.current) return;
      setError(undefined);
      setData(body.data);
      return body.data as StudyView;
    } catch (e) {
      if (id === sequence.current) setError(e instanceof Error ? e.message : "Đang cập nhật lịch học.");
    } finally {
      if (mutation) {
        writing.current = false;
        setBusy(false);
        if (pendingRefresh.current) {
          pendingRefresh.current = false;
          window.dispatchEvent(new Event("study-updated"));
        }
      }
    }
  }, []);
  const refresh = useCallback(() => {
    const active = Array.from(document.querySelectorAll<HTMLElement>("[data-study-lesson]"))
      .find(node => node.getClientRects().length)?.dataset.studyLesson;
    void send({ kind: "view", active });
  }, [send]);
  useEffect(() => {
    function visible() { if (!document.hidden) refresh(); }
    visible();
    const timer = setInterval(visible, 30000);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    window.addEventListener("study-updated", visible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", visible);
      window.removeEventListener("study-updated", visible);
    };
  }, [refresh, path]);
  return <Context.Provider value={{ data, error, busy, send, refresh }}>
    {path !== "/student" && !path.startsWith("/student/hoc-lieu/") && data?.reminder === "due" &&
      <StudyToday compact />}
    {children}
  </Context.Provider>;
}

export const shortDate = (day: string) => day.split("-").reverse().slice(0, 2).join("/");
export const tasks = (day?: StudyDay) => !day || day.paused ? [] : day.items.filter(i => !i.exempt);
export function lesson(data: StudyView, item: Pick<StudyItem, "courseId" | "lessonId">) {
  const course = data.courses.find(c => c.id === item.courseId);
  const entry = course?.lessons.find(l => l.id === item.lessonId);
  return { title: entry?.title ?? "Bài không còn khả dụng", course: course?.name,
    href: course && entry ? "/student/hoc-lieu/" + encodeURIComponent(course.code) + "/" + entry.id : undefined };
}

export function StudyError() {
  const { error, refresh } = useStudy();
  return error && <p role="alert" className="sp-study-error">Đang cập nhật · {error} <button className="sp-button" onClick={refresh}>Tải lại</button></p>;
}

export function StudyToday({ active, compact = false }: { active?: string; compact?: boolean }) {
  const { data, busy, send, error } = useStudy();
  const router = useRouter();
  const day = data?.days.at(-1);
  const items = tasks(day).sort((a,b) => Number(a.done) - Number(b.done));
  const remaining = items.filter(i => !i.done).length;
  const done = items.length - remaining;
  const next = data && items.length ? lesson(data, items[0]) : undefined;
  const current = next?.href && active && next.href.endsWith("/" + active);
  const prompt = !error && data?.reminder && !(current && remaining === 1) && remaining > 0;
  const shown = useRef("");
  const respond = useCallback(async (choice: "continue" | "later" | "hide" | "shown") => {
    if (!data) return;
    const updated = await send({ kind: "remind", day: data.today, version: data.version, choice, active });
    if (!updated || choice !== "continue" || !updated.reminder || updated.reminder === "later") return;
    if (remaining > 1) { router.push("/student#hom-nay"); return; }
    const item = tasks(updated.days.at(-1)).find(i => !i.done);
    const href = item && lesson(updated, item).href;
    if (href) router.push(href);
  }, [data, active, send, router, remaining]);
  useEffect(() => {
    if (!data || !prompt || data.reminder === "later" || shown.current === data.today || document.hidden || busy) return;
    shown.current = data.today;
    void respond("shown");
  }, [data, prompt, busy, respond]);
  if (error && !compact) return <StudyError />;
  if (!data || (compact && !prompt)) return null;
  if (!data.settings) return active || !data.courses.length ? null :
    <div className="sp-panel sp-study sp-study-bar">
      <div><h2>Lịch tự học</h2><p>Chọn khóa, ngày rảnh và số bài bạn muốn học mỗi ngày.</p></div>
      <Link className="sp-button sp-primary" href="/student/lich-hoc#tu-hoc">Lập lịch tự học</Link>
    </div>;
  const tomorrow = data.forecast?.days[0];
  const makeup = tomorrow?.items.filter(i => i.kind === "makeup").length ?? 0;
  const notice = prompt && <div className="sp-study-notice" role="status">
    {data.reminder === "later" ? <p>Đã để lại cho buổi sau. {tomorrow && <>
      Ngày {shortDate(tomorrow.day)} có {makeup} bài bù và {tomorrow.items.length - makeup} bài mới.
    </>} {data.forecast?.finish && <>Dự kiến hoàn tất ngày {shortDate(data.forecast.finish)}.</>}</p> : <>
      <p>Bạn đã hoàn thành {done}/{items.length} bài hôm nay. {remaining === 1 ? <>Còn bài “{next?.title}”.</> : <>Còn {remaining} bài.</>}</p>
      <div className="sp-actions">
        <button className="sp-button sp-primary" disabled={busy} onClick={() => void respond("continue")}>
          {remaining === 1 ? "Học tiếp" : "Xem danh sách"}
        </button>
        <button className="sp-button" disabled={busy} onClick={() => void respond("later")}>Để buổi sau</button>
        <button className="sp-button" disabled={busy} onClick={() => void respond("hide")}>Ẩn hôm nay</button>
      </div>
    </>}
  </div>;
  if (compact) return <div className="sp-study">{notice}</div>;
  return <StudentPanel className="sp-study" title="Mục tiêu hôm nay" href="/student/lich-hoc#tu-hoc" label="Chỉnh lịch">
    {data.paused ? <p>Lịch tự học đang tạm dừng.</p> : !items.length ? <p>Không có lịch tự học hôm nay.</p> :
      <details id={active ? undefined : "hom-nay"} open={!active || remaining === 1}>
        <summary><strong>{done}/{items.length} bài · {Math.round(done / items.length * 100)}%</strong> <span>Tạm tính</span>
          <progress value={done} max={items.length} aria-label="Mục tiêu hôm nay" /></summary>
        <ol>{items.map(item => {
          const entry = lesson(data, item);
          return <li key={item.id}>
            <div>{entry.href ? <Link className="sp-text-link" href={entry.href}>{entry.title}</Link> : entry.title}
              <small>{entry.course}</small></div>
            {item.kind === "review" ? <button className="sp-button" disabled={busy} onClick={() => void send({
              kind: "review", itemId: item.id, operationId: crypto.randomUUID(), completed: !item.done, version: data.version,
            })}>{item.done ? "Bỏ xác nhận ôn" : "Xác nhận đã ôn"}</button> : <span>{item.done ? "Đã xong" : item.kind === "makeup" ? "Học bù" : "Bài mới"}</span>}
          </li>;
        })}</ol>
      </details>}
    {items.length > 0 && !remaining && <p role="status">Bạn đã hoàn thành mục tiêu hôm nay.</p>}
    {notice}
    {data.suggestion && <div className="sp-study-notice" aria-label="Đề xuất lịch học">
      <p><strong>{data.suggestion.source === "admin" ? "Đề xuất từ trung tâm" : "Gợi ý nhịp học"}</strong> · {data.suggestion.reason}</p>
      {data.suggestion.evidence.planned > 0 && <p>{data.suggestion.evidence.done}/{data.suggestion.evidence.planned} lượt bài trong {data.suggestion.evidence.days} ngày học đã chốt.</p>}
      <p>Dự kiến trước: {data.suggestion.before ? shortDate(data.suggestion.before) : "Chưa xác định"} · Sau: {data.suggestion.after ? shortDate(data.suggestion.after) : "Chưa xác định"}.</p>
      <div className="sp-actions"><button className="sp-button sp-primary" disabled={busy} onClick={async () => {
        const result = await send({ kind: "decide", id: data.suggestion!.id, accept: true, version: data.version });
        if (result && data.suggestion?.kind === "availability") router.push("/student/lich-hoc#tu-hoc");
      }}>{data.suggestion.kind === "availability" ? "Xem lại ngày rảnh" : data.suggestion.kind === "review" ? "Thêm buổi ôn" : `Đồng ý ${data.suggestion.limit} bài/ngày`}</button>
        <button className="sp-button" disabled={busy} onClick={() => void send({ kind: "decide", id: data.suggestion!.id, accept: false, version: data.version })}>Giữ lịch hiện tại</button></div>
    </div>}
    {data.support && <p>Hai buổi gần nhất bạn vẫn còn bài chưa xong. <Link className="sp-text-link" href="/student/lich-hoc#tu-hoc">Xem lại lịch học</Link></p>}
  </StudentPanel>;
}
