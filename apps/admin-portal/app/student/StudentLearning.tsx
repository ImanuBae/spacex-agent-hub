"use client";

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import Link from "next/link";
import { pythonCourseCode, pythonLegacyLessons, type LearningChange, type LearningProgress } from "@spacex/contracts/dist/learning.js";
import { isValidUuid, SQL_VIDEO_PATH } from "@spacex/contracts/dist/lesson-blocks.js";
import { availableSections, lessonFromView, selectionKey, type ReaderSection } from "../../lib/lesson-blocks-reader";
import { LessonBlocksReader } from "./LessonBlocksReader";
import { useLessonRead } from "./use-lesson-read";
import "./lesson-blocks-reader.css";
import type { Lesson } from "../../lib/student-lessons";
import type { LibraryCourse } from "../../lib/student-portal";
import HubIcon from "../dashboard/components/HubIcon";
import CourseCover from "../khoa-hoc/CourseCover";
import CourseRatingBadge from "../khoa-hoc/CourseRatingBadge";
import { library, useLibrary } from "./portal-data";
import { useDeviceLearning } from "./learning-device";
import { useStudent } from "./StudentShell";
import { StudyToday } from "./StudyToday";
import StudentCourseReview from "./StudentCourseReview";
import { ResourceState, StudentEmpty, StudentHeading, StudentPanel } from "./StudentUI";
import StudentQuiz, { type QuizQuestion } from "./StudentQuiz";
import "../khoa-hoc/courses.css";

export type StudyCourse = LibraryCourse & { lessonIds: string[]; progress?: LearningProgress };
type DetailedCourse = StudyCourse & { lessons: Lesson[]; quiz?: QuizQuestion[]; quizRevision?: string };

type LibraryRoute = { code?: string; lessonId?: string };
export default function StudentLearning({ code, lessonId }: LibraryRoute) {
  const { account } = useStudent();
  const id = lessonId && isValidUuid(lessonId) ? lessonId.toLowerCase() : lessonId;
  return <LibrarySession key={JSON.stringify([account.id, code, id])} code={code} lessonId={id} accountId={account.id} />;
}

function LibrarySession(props: LibraryRoute & { accountId: string }) {
  const [denied, setDenied] = useState(false);
  const deny = useCallback(() => setDenied(true), []);
  useEffect(() => {
    window.addEventListener("hub:unauthorized", deny);
    return () => window.removeEventListener("hub:unauthorized", deny);
  }, [deny]);
  // Unmount the library resource as well as the lesson on a rejected session.
  if (denied) return <StudentEmpty title="Bạn không còn quyền đọc bài học này.">
    <Link className="sp-text-link" href="/student/hoc-lieu">Về học liệu</Link>
  </StudentEmpty>;
  return <Library {...props} deny={deny} />;
}

function Library({ code, lessonId, accountId, deny }: LibraryRoute & { accountId: string; deny: () => void }) {
  const device = useDeviceLearning(accountId);
  const resource = useLibrary<StudyCourse[] | DetailedCourse>(code);
  const courses = Array.isArray(resource.data) ? resource.data : undefined;
  const current = !Array.isArray(resource.data) ? resource.data : undefined;
  const last = current?.progress?.version ? current.progress.last : current && device.data[current.courseCode]?.last;
  const wanted = lessonId ?? last;
  const entry = current?.lessons.find(item => item.id === wanted ||
    (wanted && isValidUuid(wanted) && item.id.toLowerCase() === wanted.toLowerCase()));
  const selected = entry ?? (lessonId ? undefined : current?.lessons[0]);
  if (code) return <>
    <Link className="sp-back" href="/student/hoc-lieu">← Học liệu</Link>
    <ResourceState error={resource.error} retry={resource.reload} loading={!current} label="Đang kiểm tra quyền học liệu…" />
    {current && (current.courseCode !== code || (lessonId && !selected)
      ? <StudentEmpty title="Không tìm thấy bài học"><Link href={`/student/hoc-lieu/${encodeURIComponent(code)}`}>Về đề cương</Link></StudentEmpty>
      : <LessonReader key={selected?.id} course={current} entry={selected} device={device} accountId={accountId} deny={deny} />)}
  </>;
  return <>
    <StudentHeading title="Học liệu" subtitle="Bài đọc, video tham khảo và tệp thực hành đã được cấp quyền." />
    <ResourceState error={resource.error} retry={resource.reload} loading={!courses} />
    {courses?.length === 0 && <StudentEmpty icon="folder" title="Bạn chưa được cấp quyền học liệu">
      <Link href="/student/khoa-hoc" className="sp-text-link">Xem khóa học của tôi <HubIcon name="arrow" size={15} /></Link>
    </StudentEmpty>}
    <div className="sp-course-grid">
      {courses?.map(course => {
        const record = course.progress?.version ? course.progress : device.data[course.courseCode];
        const done = course.lessonIds.filter(id => record?.lessons[id]?.completed).length;
        return <article key={course.courseCode} className="sp-course-card">
          <CourseCover code={course.courseCode} />
          <div className="sp-card-info"><h2>{course.courseName}</h2>
            <CourseRatingBadge average={course.ratingAverage} count={course.ratingCount} compact />
            <p>{course.goal}</p>
            {course.lessonIds.length > 0 && <p>{done}/{course.lessonIds.length} bài đã học xong</p>}
            <Link className="sp-button" href={`/student/hoc-lieu/${course.courseCode}`}>
              {record?.last ? "Tiếp tục học" : "Mở học liệu"} <HubIcon name="arrow" size={16} />
            </Link>
          </div>
        </article>;
      })}
    </div>
  </>;
}

function LessonReader({ course, entry, device, accountId, deny }: {
  course: DetailedCourse; entry?: Lesson; device: ReturnType<typeof useDeviceLearning>; accountId: string; deny: () => void;
}) {
  const { state, request, retry, canChange } = useLessonRead(accountId, course.courseCode, entry?.id, deny);
  const view = state.kind === "ready" ? state.view : undefined;
  const active = state.kind === "disabled" || (state.kind === "ready" && state.active);
  const scope = state.kind === "ready" ? state.scopeKey : state.kind;
  const [tab, setTab] = useState<{ scope: string; section: ReaderSection }>();
  const [status, setStatus] = useState("");
  const deviceRecord = device.data[course.courseCode];
  const [updated, setUpdated] = useState<LearningProgress>();
  const progress = updated ?? course.progress;
  const record = progress?.version ? progress : deviceRecord;
  const initialized = useRef(false);
  const session = useRef<string | undefined>(undefined);
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const lesson = view ? lessonFromView(view) : entry;
  const draftDirty = useRef(false);
  const onDirty = useCallback((dirty: boolean) => { draftDirty.current = dirty; }, []);
  const actions = state.kind === "ready" ? state.actions : undefined;
  const sections = lesson ? availableSections(lesson, view, !!course.quiz?.length, actions) : [];
  const selectedTab = tab?.scope === scope && sections.includes(tab.section) ? tab.section : sections[0];
  const base = `/student/hoc-lieu/${course.courseCode}`;
  const done = course.lessons.filter(item => record?.lessons[item.id]?.completed).length;
  const saveOnDevice = device.save;
  const activeId = active ? lesson?.id : undefined;
  const progressVersion = progress?.version;
  const saveProgress = useCallback(async (change: LearningChange) => {
    if (progressVersion === undefined || saving.current) return false;
    saving.current = true;
    setPending(true);
    try {
      const response = await fetch("/api/student-library?course=" + encodeURIComponent(course.courseCode), {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ version: progressVersion, change, sessionId: session.current,
          operationId: change.kind === "video" ? undefined : crypto.randomUUID() }),
      });
      if (response.status === 403) deny();
      if (response.status === 401) window.dispatchEvent(new Event("hub:unauthorized"));
      const body = await response.json();
      if (response.status === 409) {
        const latest = await library<DetailedCourse>(course.courseCode);
        setUpdated(latest.progress);
      }
      if (!response.ok) throw new Error(body.error?.message ?? "Chưa lưu được tiến độ.");
      setUpdated(body.data);
      if (change.kind !== "video") window.dispatchEvent(new Event("study-updated"));
      setStatus("");
      return true;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Chưa lưu được tiến độ.");
      return false;
    } finally {
      saving.current = false;
      setPending(false);
    }
  }, [course.courseCode, progressVersion, deny]);
  useEffect(() => {
    if (!activeId || initialized.current) return;
    if (progressVersion === undefined) {
      initialized.current = true;
      saveOnDevice(course.courseCode, activeId);
      return;
    }
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted || initialized.current) return;
      initialized.current = true;
      session.current = crypto.randomUUID();
      const completed = pythonLegacyLessons.filter(id => deviceRecord?.lessons[id]?.completed)
        .map(id => {
          const at = deviceRecord?.lessons[id]?.completedAt;
          return { id, at: typeof at === "number" && Number.isSafeInteger(at) && at > 0 && at <= Date.now() ? at : undefined };
        });
      if (course.courseCode === pythonCourseCode && progressVersion === 0 && (completed.length || deviceRecord?.last)) {
        void saveProgress({ kind: "import", last: activeId, completed });
      } else {
        void saveProgress({ kind: "open", lessonId: activeId });
      }
    });
    return () => { mounted = false; };
  }, [activeId, course.courseCode, deviceRecord, progress?.last, progressVersion, saveOnDevice, saveProgress]);

  const external = selectedTab === "video" && lesson?.video && "embed" in lesson.video;
  const managed = progressVersion !== undefined;
  useEffect(() => {
    if (!activeId || !managed || external) return;
    const controller = new AbortController();
    let last = performance.now(), signal = last;
    function activity() { signal = performance.now(); }
    function reset() { last = signal = performance.now(); }
    const timer = setInterval(() => {
      const now = performance.now(), seconds = Math.floor((now - last) / 1000);
      last = now;
      if (document.hidden || !session.current || now - signal > 60000 || seconds < 1 || seconds > 30) return;
      void fetch("/api/student-library?activity&course=" + encodeURIComponent(course.courseCode), {
        method: "POST", headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ lessonId: activeId, seconds, sessionId: session.current, operationId: crypto.randomUUID() }),
      }).then(response => {
        if (controller.signal.aborted) return;
        if (response.status === 403) deny();
        if (response.status === 401) window.dispatchEvent(new Event("hub:unauthorized"));
      }).catch(() => undefined);
    }, 20000);
    document.addEventListener("visibilitychange", reset);
    const signals = ["pointerdown", "keydown", "scroll", "playing"];
    signals.forEach(name => document.addEventListener(name, activity, true));
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", reset);
      signals.forEach(name => document.removeEventListener(name, activity, true));
    };
  }, [activeId, course.courseCode, external, managed, deny]);

  if (!entry || !lesson) return <>
    <StudentHeading title={course.courseName} subtitle={course.goal} />
    <StudentEmpty icon="folder" title="Khóa học chưa có bài giảng trong cổng học viên">
      <Link className="sp-text-link" href={`/khoa-hoc/${course.packageId}`}>Xem chương trình công khai →</Link>
    </StudentEmpty>
  </>;
  if (state.kind === "missing") return <StudentEmpty title="Không tìm thấy bài học"><Link href={base}>Về đề cương</Link></StudentEmpty>;
  if (state.kind === "loading" || state.kind === "denied") return <p role="status">Đang kiểm tra quyền đọc bài học…</p>;
  if (state.kind === "error") return <div className="sp-panel" role="alert">
    <p>Chưa xác minh được quyền đọc bài học. Vui lòng thử lại.</p>
    <button className="sp-button" type="button" onClick={retry}>Tải lại</button>
  </div>;
  if (state.kind === "choose") return <StudentPanel title="Chọn quyền học">
    <p>Chọn lượt đăng ký hoặc quyền được cấp để mở đúng phiên bản bài học.</p>
    {state.truncated && <p className="sp-muted">Danh sách chỉ xét 100 lượt đăng ký gần nhất.</p>}
    <div className="sp-lbr-choices">
      {state.choices.map((choice, index) =>
        <button type="button" className="sp-button" key={selectionKey(choice)} onClick={() => request(choice)}>
          {choice.scope === "manual" ? "Quyền học được cấp" : `Lượt đăng ký ${index + 1}`}
        </button>)}
    </div>
  </StudentPanel>;

  const index = course.lessons.indexOf(entry);
  const saved = deviceRecord?.lessons[lesson.id];
  const completed = Boolean(record?.lessons[lesson.id]?.completed);
  const playback = progress?.lessons[lesson.id];
  function save(id: string, patch?: Parameters<typeof device.save>[2]) {
    setStatus(device.save(course.courseCode, id, patch) ? "" : "Không thể lưu trên trình duyệt này.");
  }
  function canLeave() {
    return !draftDirty.current || window.confirm("Bản nháp thực hành sẽ mất khi rời bài. Bạn muốn tiếp tục?");
  }
  function go(event: { preventDefault: () => void }) {
    if (!canLeave()) { event.preventDefault(); return; }
    setTab(undefined);
  }
  function download() {
    if (!lesson?.download) return;
    const url = URL.createObjectURL(new Blob([lesson.download.content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = lesson.download.name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <>
    {!active && <p role="status">Đang xác minh lại quyền học…</p>}
    <div hidden={!active}>
    <StudentHeading title={course.courseName} subtitle="Học liệu tự học" />
    <div className="sp-lesson-layout">
      <section className="sp-panel sp-lesson-content sp-lbr-root" aria-label={lesson.title} data-study-lesson={course.courseCode + "/" + lesson.id}>
        <p className="sp-muted">{lesson.module ?? "Bài đọc & thực hành"} · Bài {index + 1} / {course.lessons.length}</p>
        <h2>{lesson.title}</h2>
        {canChange && <button type="button" className="sp-button" onClick={() => { if (canLeave()) request(); }}>Đổi quyền học</button>}
        <LessonBlocksReader key={scope} view={view} sections={sections} selected={selectedTab}
          session={state.kind === "ready" ? { accountId, actions, selection: state.selection, until: state.until,
            onStale: retry, onDenied: deny, onDirty } : undefined}
          active={active} onSelect={section => setTab({ scope, section })}>
        {selectedTab === "text" && <>
          <p className="sp-lesson-text">{lesson.body}</p>
          {lesson.example && <pre tabIndex={0}><code>{lesson.example}</code></pre>}
          {lesson.practice && <><h3>Thực hành</h3><p>{lesson.practice}</p></>}
        </>}
        {active && selectedTab === "video" && lesson.video && ("protectedAsset" in lesson.video ?
          state.kind === "ready" && state.sqlVideoBinding && <SqlLessonVideo title={lesson.video.title}
            key={state.sqlVideoBinding} binding={state.sqlVideoBinding} selection={state.selection} onRetry={retry} />
          : "embed" in lesson.video ? <div className="sp-lesson-video">
          <iframe src={lesson.video.embed} title={lesson.video.title} allowFullScreen
            allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
          <a className="sp-text-link" href={lesson.video.source} target="_blank" rel="noreferrer">Xem tại CS50P · Video tiếng Anh ↗</a>
        </div> : <LessonVideo key={lesson.video.mediaId} media={lesson.video}
          seconds={playback?.mediaId === lesson.video.mediaId ? playback.seconds : undefined}
          onSave={(mediaId, seconds) => saveProgress({ kind: "video", lessonId: lesson.id, mediaId, seconds })} />)}
        {selectedTab === "quiz" && course.quiz && <StudentQuiz key={course.quizRevision ?? "legacy"} course={course.courseCode} questions={course.quiz} revision={course.quizRevision} onDenied={deny} />}
        {selectedTab === "resources" && <>
          {lesson.resources?.map(item => <a className="sp-text-link sp-block-link" key={item.id ?? item.href} href={item.href} target="_blank" rel="noreferrer">{item.title} ↗</a>)}
          {lesson.download && <button className="sp-button" type="button" onClick={download}>Tải {lesson.download.name}</button>}
          {!lesson.resources?.length && !lesson.download && <p className="sp-muted">Bài học này chưa có tài nguyên bổ sung.</p>}
        </>}
        {selectedTab === "notes" && <label className="sp-note"><span>Ghi chú cá nhân · lưu trên trình duyệt này</span>
          <textarea key={lesson.id} defaultValue={saved?.note ?? ""} maxLength={5000} rows={6} onChange={event => save(lesson.id, { note: event.target.value })} />
        </label>}
        </LessonBlocksReader>
        {status && <p role="alert">{status}</p>}
        <div className="sp-lesson-footer">
          <button className="sp-button" aria-pressed={Boolean(saved?.bookmarked)} onClick={() => save(lesson.id, { bookmarked: !saved?.bookmarked })}>
            {saved?.bookmarked ? "Đã đánh dấu" : "Đánh dấu bài"}
          </button>
          <button className="sp-button sp-primary" aria-pressed={completed} disabled={pending} onClick={() => {
            if (progress) void saveProgress({ kind: "complete", lessonId: lesson.id, completed: !completed });
            else save(lesson.id, { completed: !completed });
          }}>
            {completed ? "Đã học xong" : "Đánh dấu đã học xong"}
          </button>
        </div>
        <div className="sp-lesson-footer">
          {index > 0 && <Link className="sp-text-link" href={`${base}/${course.lessons[index - 1].id}`} onNavigate={go}>← Bài trước</Link>}
          {index + 1 < course.lessons.length && <Link className="sp-text-link" href={`${base}/${course.lessons[index + 1].id}`} onNavigate={go}>Bài tiếp theo →</Link>}
        </div>
      </section>
      <aside className="sp-study-aside">
      <StudyToday active={course.courseCode + "/" + lesson.id} />
      {course.courseId && <StudentCourseReview courseId={course.courseId} courseName={course.courseName} hideAfterReview />}
      <StudentPanel title="Chương trình học">
        <p className="sp-muted">{done}/{course.lessons.length} bài đã học xong</p>
        <progress value={done} max={course.lessons.length} aria-label="Tiến độ tự học" />
        <ol className="sp-lesson-list">
          {course.lessons.map((item, position) => <li key={item.id}>
            <Link href={`${base}/${item.id}`} aria-current={item.id === lesson.id ? "page" : undefined} onNavigate={go}>
              <span>{record?.lessons[item.id]?.completed ? <HubIcon name="check" size={16} /> : position + 1}</span>{item.title}
              {record?.lessons[item.id]?.completed && <span className="sr-only"> · Đã học xong</span>}
              {deviceRecord?.lessons[item.id]?.bookmarked && <HubIcon name="bookmark" size={16} />}
            </Link>
          </li>)}
        </ol>
      </StudentPanel>
      </aside>
    </div>
    </div>
  </>;
}

function SqlLessonVideo({ title, binding, selection, onRetry }: {
  title: string; binding: string; selection: import("@spacex/contracts/dist/lesson-reader.js").LessonSelection; onRetry: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const query = new URLSearchParams({ ...selection, binding });
  if (failed) return <p role="alert">Chưa tải được video. <button type="button" className="sp-button"
    onClick={() => { setFailed(false); onRetry(); }}>Xác minh lại quyền học</button></p>;
  return <video className="sp-native-video" controls playsInline preload="metadata" aria-label={title}
    src={SQL_VIDEO_PATH + "?" + query} onError={() => setFailed(true)} />;
}

function LessonVideo({ media, seconds = 0, onSave }: {
  media: { title: string; source: string; mediaId: string }; seconds?: number;
  onSave: (id: string, seconds: number) => Promise<boolean>;
}) {
  const saved = useRef(seconds);
  function checkpoint(event: SyntheticEvent<HTMLVideoElement>, minDifference: number) {
    const video = event.currentTarget;
    const position = Math.floor(video.currentTime);
    if (!Number.isFinite(video.duration) || !Number.isFinite(position) || Math.abs(position - saved.current) < minDifference) return;
    const before = saved.current;
    saved.current = position;
    void onSave(media.mediaId, position).then(ok => { if (!ok && saved.current === position) saved.current = before; });
  }
  return <video className="sp-native-video" controls preload="metadata" src={media.source} aria-label={media.title}
    onLoadedMetadata={event => {
      const video = event.currentTarget;
      if (seconds > 0 && Number.isFinite(video.duration)) {
        saved.current = Math.min(seconds, Math.max(0, video.duration - 1));
        video.currentTime = saved.current;
      }
    }}
    onTimeUpdate={event => checkpoint(event, 5)}
    onSeeked={event => checkpoint(event, 1)}
    onPause={event => checkpoint(event, 1)}
    onEnded={event => checkpoint(event, 1)} />;
}
