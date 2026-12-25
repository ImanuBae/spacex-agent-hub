"use client";

import Link from "next/link";
import { useRef, type Ref } from "react";
import type { ClassEvent, Enrollment } from "../../lib/student-portal";
import { classEvents, courseStatus, dayKey, offerFor, practiceSchedules, registrationCode } from "../../lib/student-portal";
import { dateTime } from "../../lib/services/classes";
import CourseCover from "../khoa-hoc/CourseCover";
import CourseRatingBadge from "../khoa-hoc/CourseRatingBadge";
import HubIcon from "../dashboard/components/HubIcon";
import PortalOrbitLayer from "../ui/PortalOrbitLayer";
import { usePortalGsapMotion } from "../ui/usePortalGsapMotion";
import { useStudent } from "./StudentShell";
import { StudyToday } from "./StudyToday";
import LearningInsights from "./LearningInsights";
import { useDeviceLearning } from "./learning-device";
import { LearningActivity, learningRows } from "./StudentProgress";
import type { StudyCourse } from "./StudentLearning";
import { ResourceState, StudentEmpty, StudentHeading, StudentPanel } from "./StudentUI";
import { useLibrary, useOffers, useSchedules, useStudentClock, useStudentResource } from "./portal-data";
import "../khoa-hoc/courses.css";
import "./student-next-parity.css";

function hasActualRating(value: { ratingAverage?: number | null; ratingCount?: number }) {
  return typeof value.ratingAverage === "number" && Number.isFinite(value.ratingAverage) && value.ratingAverage >= 1 && value.ratingAverage <= 5 && typeof value.ratingCount === "number" && Number.isInteger(value.ratingCount) && value.ratingCount > 0;
}

export function ClassRow({ event, focusedRef }: { event: ClassEvent; focusedRef?: Ref<HTMLElement> }) {
  const { schedule, startsAt, endsAt } = event;
  const href = schedule.practiceCourseCode ? `/student/hoc-lieu/${schedule.practiceCourseCode}` : `/student/khoa-hoc/${schedule.enrollmentId}#student-study`;
  const mode = schedule.mode === "practice" ? "Tự học" : schedule.mode === "online" ? "Trực tuyến" : schedule.roomName ?? "Tại phòng";
  const date = dayKey(startsAt);
  const clock = (value: string) => new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
  return <article className="sp-class-row" ref={focusedRef} tabIndex={focusedRef ? -1 : undefined} data-selected-session={focusedRef ? "true" : undefined}>
    <time className="sp-date-block" dateTime={startsAt}><strong>{date.slice(8)}</strong><span>Tháng {Number(date.slice(5, 7))}</span></time>
    <div><Link href={href}>{schedule.name}</Link>
      <p>{clock(startsAt)} – {clock(endsAt)} · {mode}</p>
    </div>
    {schedule.onlineUrl?.startsWith("https://") && <a className="sp-button" href={schedule.onlineUrl} target="_blank" rel="noreferrer">Vào lớp <span aria-hidden="true">↗</span></a>}
  </article>;
}

export default function StudentDashboard() {
  const { account, notices } = useStudent();
  const enrollments = useStudentResource<Enrollment[]>("student/enrollments");
  const offers = useOffers();
  const library = useLibrary<StudyCourse[]>();
  const device = useDeviceLearning(account.id);
  const lessons = learningRows(library.data ?? [], device.data);
  const schedules = useSchedules(enrollments.data);
  const now = useStudentClock();
  const events = classEvents([...(schedules.schedules ?? []), ...practiceSchedules(library.data ?? [])]);
  const upcoming = events.filter(event => Date.parse(event.endsAt) > now);
  const enrolled = enrollments.data ?? [];
  const active = enrolled.filter(row => ["Đang học", "Chờ khai giảng"].includes(courseStatus(row, undefined, now)));
  const complete = enrolled.filter(row => row.currentEntitlement.state === "COMPLETED");
  const catalog = offers.data ?? [];
  const suggestions = catalog.filter(offer => offer.sellable && !enrolled.some(row => row.snapshot.courseId === offer.courseId))
    .filter((offer, index, rows) => rows.findIndex(row => row.courseId === offer.courseId) === index).slice(0, 2);
  const next = upcoming[0];
  const first = lessons.filter(row => row.completed.length < row.course.lessonIds.length)
    .sort((a, b) => (b.record?.at ?? 0) - (a.record?.at ?? 0))[0];
  const lessonDetails = useLibrary<{ lessons: { id: string; title: string }[] }>(first?.course.courseCode, Boolean(first));
  const availableLessons = lessonDetails.data?.lessons.filter(lesson => first?.course.lessonIds.includes(lesson.id) && !first.record?.lessons[lesson.id]?.completed);
  const currentLesson = availableLessons?.find(lesson => lesson.id === first?.record?.last) ?? availableLessons?.[0];
  const courseHref = first && currentLesson
    ? `/student/hoc-lieu/${encodeURIComponent(first.course.courseCode)}/${encodeURIComponent(currentLesson.id)}` : undefined;
  const nextScheduleHref = next
    ? `/student/lich-hoc?${new URLSearchParams({ class: next.schedule.classId, startsAt: next.startsAt })}`
    : "/student/lich-hoc";
  const total = lessons.reduce((count, row) => count + row.course.lessonIds.length, 0);
  const done = lessons.reduce((count, row) => count + row.completed.length, 0);
  const day = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(now);
  const scheduleLoading = !enrollments.error && (!enrollments.data || (enrolled.some(row => row.currentEntitlement.state === "ACTIVE") && !schedules.schedules));
  const loading = (!library.data && !library.error) || scheduleLoading;
  const canExplore = Boolean(library.data && enrollments.data && !scheduleLoading && !schedules.failed && !enrollments.error);
  const primaryTitle = first ? "Tiếp tục học" : next ? "Buổi học tiếp theo" : canExplore ? "Bắt đầu học" : "Việc tiếp theo";
  const dashboardRef = useRef<HTMLDivElement>(null);
  usePortalGsapMotion(dashboardRef, ".sp-dashboard > .sp-panel, .sp-screen05-stats > .sp-stat");

  return <div ref={dashboardRef} className="sp-screen05 sp-stitch-dashboard">
    <div className="sp-welcome"><span className="sp-v5-eyebrow">CỔNG HỌC VIÊN V5 · TIẾN ĐỘ &amp; KỸ NĂNG</span>
      <StudentHeading title={`Chào ${account.name || "bạn"}!`} subtitle={day + " · Tiến độ theo bài học đã xác nhận"}>
        <Link className="sp-button" href="/student/thong-bao"><HubIcon name="bell" size={17} /> Thông báo</Link>
        {first && <Link className="sp-button" href="/khoa-hoc">Khám phá khóa học <HubIcon name="arrow" size={17} /></Link>}
      </StudentHeading>
    </div>

    <div className="sp-dashboard">
      <StudentPanel title={primaryTitle} className="sp-span-8 sp-continue portal-orbit-host" backdrop={<PortalOrbitLayer variant="student" />} href={first ? "/student/khoa-hoc" : undefined} label="Khóa học của tôi">
        {(!first && !next) && <ResourceState error={library.error} retry={library.reload} loading={loading && !enrollments.error} />}
        {!first && !next && !canExplore && !loading && !library.error &&
          <p>Chưa xác định được buổi tiếp theo. Bạn có thể thử tải lại ở mục Lịch sắp tới.</p>}
        {(first || next || canExplore) && <div className="sp-continue-body">
          <div>
            <h3>{first?.course.courseName ?? next?.schedule.name ?? "Khám phá khóa học phù hợp"}</h3>
            {first && hasActualRating(first.course) && <CourseRatingBadge average={first.course.ratingAverage} count={first.course.ratingCount} compact />}
            {first ? <>
              {currentLesson && <p>{currentLesson.title}</p>}
              <div className="sp-continue-progress">
                <p>{first.completed.length}/{first.course.lessonIds.length} bài đã học xong</p>
                <progress value={first.completed.length} max={first.course.lessonIds.length} aria-label="Tiến độ khóa học này" />
              </div>
            </> : <p>{next ? dateTime(next.startsAt) : "Chọn chương trình học và lịch khai giảng phù hợp với bạn."}</p>}
            {(!first || courseHref) && <Link data-testid="student-next" className="sp-button sp-primary" href={courseHref ?? (next ? nextScheduleHref : "/khoa-hoc")}>
              {first ? (first.record?.last || first.completed.length ? "Tiếp tục học" : "Bắt đầu học") : next ? "Xem lịch" : "Khám phá khóa học"} <HubIcon name="arrow" size={16} />
            </Link>}
            {first && !courseHref && <>
              <ResourceState error={lessonDetails.error} retry={lessonDetails.reload} loading={!lessonDetails.data} label="Đang kiểm tra bài học có thể mở…" />
              {lessonDetails.data && <p>Chưa có bài học tiếp theo. <Link className="sp-text-link" href="/student/hoc-lieu">Xem học liệu</Link></p>}
            </>}
          </div>
          {(first || (!next && suggestions[0])) && <CourseCover code={first?.course.courseCode ?? suggestions[0].courseCode} />}
        </div>}
      </StudentPanel>
      <StudentPanel title="Lịch sắp tới" className="sp-span-4 sp-upcoming" href={nextScheduleHref} label="Xem lịch">
        <ResourceState error={enrollments.error} retry={enrollments.reload} loading={scheduleLoading} />
        {schedules.failed > 0 && <ResourceState error={new Error("Một số lịch lớp chưa tải được.")} retry={schedules.retry} />}
        {upcoming.slice(0, 2).map(event => <ClassRow key={event.schedule.classId + event.startsAt} event={event} />)}
        {!scheduleLoading && !enrollments.error && !schedules.failed && !upcoming.length && <StudentEmpty icon="schedule" title="Chưa có buổi học sắp tới" />}
      </StudentPanel>
      <section className="sp-span-12 sp-stats sp-screen05-stats" aria-label="Tóm tắt tình trạng học tập">
      {[
        ["Đang tham gia", enrollments.data ? active.length : "—", "/student/khoa-hoc", "courses"],
        ["Đã hoàn thành", enrollments.data ? complete.length : "—", "/student/tien-do", "progress"],
        ["Tiến độ tự học", total ? Math.round(done / total * 100) + "%" : "—", "/student/tien-do", "grid"],
        ["Buổi học sắp tới", !scheduleLoading && !schedules.failed && !enrollments.error ? upcoming.length : "—", "/student/lich-hoc", "schedule"],
      ].map(([label, value, href, icon]) => <Link className="sp-stat" href={String(href)} key={label}>
        <span><HubIcon name={String(icon)} size={16} />{label}</span><strong>{value}</strong>
      </Link>)}
      </section>
      <StudentPanel title="Bài tập & biên nhận điểm" className="sp-span-12" href="/student/bai-tap">
        <StudentEmpty icon="audit" title="Chưa có dữ liệu bài tập và biên nhận điểm được cung cấp" />
        <Link className="sp-text-link" href="/student/tien-do">Xem dữ liệu tiến độ <HubIcon name="arrow" size={15} /></Link>
      </StudentPanel>
      <div className="sp-span-12 sp-v5-insight-zone"><LearningInsights filter="" /></div>
      <StudentPanel title="Thông báo mới" className="sp-span-12" href="/student/thong-bao">
        <ResourceState error={notices.error} retry={notices.reload} loading={!notices.data} />
        {notices.data?.filter(notice => !notice.readAt).slice(0, 3).map(notice => <Link className="sp-notice-preview" key={notice.id} href={`/student/thong-bao#notice-${notice.id}`}>
          <span className="sp-unread-dot" /><span><strong>{notice.subject}</strong><small>{dateTime(notice.createdAt)}</small></span>
        </Link>)}
        {notices.data && !notices.data.some(notice => !notice.readAt) && <StudentEmpty icon="bell" title="Không có thông báo chưa đọc" />}
      </StudentPanel>
      <StudentPanel title="Khóa học gần đây" className="sp-span-6" href="/student/khoa-hoc">
        <ResourceState error={enrollments.error} retry={enrollments.reload} loading={!enrollments.data} />
        {enrollments.data?.length === 0 && <StudentEmpty icon="courses" title="Bạn chưa đăng ký khóa học nào" />}
        {enrolled.slice(0, 3).map(row => {
          const offer = offerFor(row, catalog);
          return <Link className="sp-course-row" key={row.id} href={`/student/khoa-hoc/${row.id}`}>
            <CourseCover code={offer?.courseCode ?? ""} />
            <span><strong>{offer?.courseName ?? row.snapshot.className ?? row.snapshot.packageName ?? registrationCode(row.id)}</strong>
              <small>{registrationCode(row.id)} · {row.currentEntitlement.remainingSessions} buổi còn lại</small></span>
            {offer && hasActualRating(offer) && <CourseRatingBadge average={offer.ratingAverage} count={offer.ratingCount} compact />}
            <span className="sp-status" data-state={row.currentEntitlement.state}>{courseStatus(row, schedules.schedules?.find(item => item.enrollmentId === row.id), now)}</span>
            <HubIcon name="chevron" size={16} />
          </Link>;
        })}
      </StudentPanel>
      <StudentPanel title="Hoạt động tự học" className="sp-span-6" href="/student/tien-do" label="Xem tiến độ">
        <ResourceState error={library.error} retry={library.reload} loading={!library.data} />
        {lessons.length > 0 ? <LearningActivity rows={lessons} /> : library.data && <StudentEmpty icon="progress" title="Chưa có bài tự học được cấp cho bạn" />}
      </StudentPanel>
      <StudentPanel title="Khóa học đề xuất" className="sp-span-12" href="/khoa-hoc" label="Toàn bộ danh mục">
        <ResourceState error={offers.error} retry={offers.reload} loading={!offers.data} />
        {suggestions.length > 0 ? <div className="sp-recommendations">{suggestions.map(offer => <Link className="sp-course-row" key={offer.packageId} href={`/khoa-hoc/${offer.packageId}`}>
          <CourseCover code={offer.courseCode} /><span><strong>{offer.courseName}</strong><small>{offer.sessionCount} buổi</small></span>
          {hasActualRating(offer) && <CourseRatingBadge average={offer.ratingAverage} count={offer.ratingCount} compact />}
          <HubIcon name="chevron" size={16} />
        </Link>)}</div> : offers.data && <StudentEmpty icon="courses" title="Chưa có khóa học đề xuất" />}
      </StudentPanel>
      <div className="sp-span-12"><StudyToday /></div>
      <div className="sp-span-12"><Link className="sp-text-link" href="/student/yeu-cau">Yêu cầu điều chỉnh và lời mời vào lớp <HubIcon name="arrow" size={16} /></Link></div>
    </div>
  </div>;
}
