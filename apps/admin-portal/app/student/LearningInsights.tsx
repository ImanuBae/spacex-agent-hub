"use client";

import Link from "next/link";
import { readStudyGuidance, type StudyInsightView } from "../../lib/study-insight-view";
import { useStudy } from "./StudyToday";
import { StudentPanel } from "./StudentUI";
import "./learning-insights.css";

// Layout adapted from Stitch V5 screens 22–23; all values come from StudyView.
export function LearningInsightsView({ data, error, retry, filter = "" }: {
  data?: StudyInsightView; error?: string; retry: () => void; filter?: string;
}) {
  if (error) return <StudentPanel title="Kỹ năng và kế hoạch học" className="sp-stack-panel">
    <p role="alert">Chưa tải được thông tin học tập. <button className="sp-button" onClick={retry}>Thử lại</button></p>
  </StudentPanel>;
  if (!data) return <StudentPanel title="Kỹ năng và kế hoạch học" className="sp-stack-panel">
    <p role="status">Đang tải thông tin học tập.</p>
  </StudentPanel>;
  const suggestion = data.suggestion;
  const guidance = readStudyGuidance(data.guidance);
  const scopedCourses = data.courses.filter(c => !filter || c.code === filter);
  const candidate = (review: NonNullable<NonNullable<StudyInsightView["guidance"]>["review"]> | NonNullable<NonNullable<StudyInsightView["suggestion"]>["review"]> | undefined) => {
    const course = review && scopedCourses.find(c => c.id === review.courseId);
    const lesson = course?.lessons.find(l => l.id === review?.lessonId && l.done && l.skills?.includes(review!.skill));
    return review && course && lesson ? { review, course, lesson } : undefined;
  };
  const pending = suggestion?.kind === "review" ? candidate(suggestion.review) : undefined;
  const hint = candidate(guidance?.review);
  const sameTarget = !!(pending && hint && pending.review.courseId === hint.review.courseId &&
    pending.review.lessonId === hint.review.lessonId && pending.review.skill === hint.review.skill);
  const chosen = pending ?? hint;
  const review = chosen?.review, course = chosen?.course, lesson = chosen?.lesson;
  const hasReview = !!(review && course && lesson);
  const pendingReview = !!pending;
  const modelReview = (!!hint && (!pending || sameTarget)) && guidance?.review?.source === "model";
  const mastery = modelReview ? guidance?.review?.mastery : undefined;
  const validMastery = typeof mastery === "number" && Number.isFinite(mastery) && mastery >= 0 && mastery <= 1;
  const masteryPercent = validMastery ? Math.round(mastery * 100) : undefined;
  const minutes = (value: number | undefined) => typeof value === "number" && Number.isFinite(value) && value >= 0;
  const practicedSkills = [...new Set(
    scopedCourses.flatMap(c => c.lessons.filter(l => l.done).flatMap(l => l.skills ?? [])),
  )].filter(skill => !hasReview || skill !== review.skill);
  const extraSkills = practicedSkills.length > 3 ? practicedSkills.length - 3 : 0;
  const skillPreview = practicedSkills.slice(0, 3).join(", ") + (extraSkills > 0 ? ` (+${extraSkills} kỹ năng khác)` : "");
  const sourceBadge = modelReview
    ? { cls: "is-info", label: "✓ Ước lượng từ mô hình" }
    : pendingReview && suggestion?.source === "admin"
      ? { cls: "is-gold", label: "● Đề xuất từ trung tâm" }
      : { cls: "is-neutral", label: "● Gợi ý theo quy tắc quiz" };
  const reviewHref = hasReview
    ? "/student/hoc-lieu/" + encodeURIComponent(course.code) + "/" + encodeURIComponent(lesson.id)
    : undefined;
  const appliedState = data.settings
    ? data.paused
      ? { cls: "is-warn", label: "⏸ Đang tạm dừng" }
      : { cls: "is-ok", label: "✓ Kế hoạch đang áp dụng" }
    : { cls: "is-neutral", label: "○ Chưa lập kế hoạch" };
  const hasEstimate = minutes(guidance?.workload.estimatedMinutes);
  const hasReminder = Boolean(data.settings?.reminder);

  return <section className="sp-learning-insights sp-stack-panel" aria-label="Kỹ năng và kế hoạch học">
    <StudentPanel title="Kỹ năng đã luyện">
      <p className="sp-muted">Tín hiệu ôn tập từ kết quả học tập đã ghi nhận.</p>
      <div className={"sp-v5-skill-item" + (hasReview ? "" : " is-insufficient")} data-testid={hasReview ? "m2-skill-review" : "m2-skill-insufficient"}>
        {hasReview ? <>
          <div className="sp-v5-skill-top">
            <div className="sp-v5-skill-heading">
              <h3>{review.skill}</h3>
              <p className="sp-muted">{course.name} · {lesson.title}</p>
            </div>
            <span className="sp-v5-badge is-warn">↻ Cần ôn lại</span>
          </div>
          <span className={"sp-v5-badge " + sourceBadge.cls}>{sourceBadge.label}</span>
          <details className="sp-v5-details">
            <summary className="sp-v5-summary">Xem lý do tín hiệu</summary>
            <div className="sp-v5-skill-reason">
              <p>{pendingReview && suggestion ? suggestion.reason : "Gợi ý từ bằng chứng học tập được dịch vụ tổng hợp."}</p>
              {pendingReview && suggestion && suggestion.evidence.days > 0 && suggestion.evidence.planned > 0 && (
                <p className="sp-muted">
                  Căn cứ ghi nhận: {suggestion.evidence.done}/{suggestion.evidence.planned} lượt bài trong {suggestion.evidence.days} ngày học đã chốt.
                </p>
              )}
              {!modelReview && <p className="sp-muted">Đây là gợi ý ôn tập theo quy tắc, không phải điểm số hay mức thành thạo.</p>}
            </div>
          </details>
          {validMastery && masteryPercent !== undefined && (
            <div className="sp-v5-mastery">
              <p>Ước lượng mức thành thạo: {masteryPercent}%</p>
              <div
                className="sp-v5-mastery-track"
                role="progressbar"
                aria-valuenow={masteryPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Ước lượng mức thành thạo"
              >
                <div className="sp-v5-mastery-fill" style={{ width: `${masteryPercent}%` }} />
              </div>
            </div>
          )}
          <div className="sp-v5-actions">
            {pendingReview ? <>
              <Link className="sp-button sp-primary" href="/student#hom-nay">Xem và duyệt đề xuất ôn tập →</Link>
              {reviewHref && <Link className="sp-button" href={reviewHref}>Xem bài ôn tập →</Link>}
            </> : reviewHref && (
              <Link className="sp-button" href={reviewHref}>Xem bài ôn tập →</Link>
            )}
          </div>
        </> : <>
          <div className="sp-v5-skill-top">
            <h3>Bằng chứng kỹ năng</h3>
            <span className="sp-v5-badge is-neutral">○ Chưa đủ dữ liệu</span>
          </div>
          <div className="sp-v5-empty-metric">
            <strong>—</strong>
            <p>Chưa có đề xuất ôn tập kỹ năng trong phạm vi đang xem.</p>
          </div>
          <p className="sp-muted">Hoàn thành quiz trong bài học để hệ thống có thêm căn cứ đề xuất. Thiếu dữ liệu không phải điểm thấp hay cảnh báo đỏ.</p>
          <Link className="sp-text-link" href="/student/hoc-lieu">Xem bài học của tôi →</Link>
        </>}
      </div>
      {hasReview && practicedSkills.length > 0 && (
        <div className="sp-v5-skill-item is-insufficient sp-v5-skill-secondary" data-testid="m2-skill-insufficient-extra">
          <div className="sp-v5-skill-top">
            <h3>Kỹ năng đã luyện khác</h3>
            <span className="sp-v5-badge is-neutral">○ Chưa đủ dữ liệu</span>
          </div>
          <div className="sp-v5-empty-metric">
            <strong>—</strong>
            <p>{skillPreview}</p>
          </div>
          <p className="sp-muted">Chưa có tín hiệu thành thạo từ dịch vụ; thiếu dữ liệu không phải điểm thấp hay cảnh báo đỏ.</p>
        </div>
      )}
      {!validMastery && <p className="sp-muted sp-insight-footnote">Mức thành thạo và thời điểm bằng chứng chưa được dịch vụ cung cấp.</p>}
    </StudentPanel>
    <StudentPanel title="Kế hoạch học & thời lượng dự kiến">
      <p className="sp-muted">Theo dõi kế hoạch đã lưu. Xem trước thay đổi tại lịch tự học.</p>
      <div className="sp-v5-plan-split">
        <div className="sp-v5-plan-box is-applied">
          <span className={"sp-v5-badge " + appliedState.cls}>{appliedState.label}</span>
          <strong>{data.settings ? data.settings.limit + " bài/ngày" : "Chưa có nhịp học"}</strong>
          {data.settings && <span className="sp-muted">Phiên bản lịch v{data.version} · Toàn bộ lịch tự học</span>}
        </div>
        <div className="sp-v5-plan-box is-estimate">
          <span className={"sp-v5-badge " + (hasEstimate ? "is-warn" : "is-neutral")}>
            {hasEstimate ? "≈ Thời lượng ước tính" : "○ Chưa có thời lượng hợp lệ"}
          </span>
          <strong>{hasEstimate ? guidance!.workload.estimatedMinutes + " phút cho bài còn lại" : "Quy tắc hiện tại: theo bài/ngày"}</strong>
          <span className="sp-muted">{hasEstimate ? "Ước tính từ dịch vụ; thời gian học thực tế có thể khác." : "Thời lượng ước tính chưa được dịch vụ cung cấp."}</span>
        </div>
      </div>
      {guidance && <div className="sp-v5-skill-reason">
        <p>Bài còn lại hôm nay: {guidance.workload.remainingLessons}</p>
        {minutes(guidance.workload.videoMinutes) && <p>Tổng thời lượng video đã công bố: {guidance.workload.videoMinutes} phút</p>}
        {guidance.pace.planned > 0 && <p>Nhịp học {guidance.pace.source === "model" ? "từ mô hình" : "theo quy tắc"}: {guidance.pace.done}/{guidance.pace.planned} lượt bài trong {guidance.pace.validDays} ngày đã chốt.</p>}
        {guidance.pace.suggestedLimit !== undefined && guidance.pace.suggestedLimit > 0 && (
          <p className="sp-v5-suggested-line">Nhịp học gợi ý: {guidance.pace.suggestedLimit} bài/ngày · Chưa tự áp dụng vào lịch.</p>
        )}
      </div>}
      {data.settings ? <>
        <p className="sp-muted sp-v5-forecast">Dự kiến hoàn tất theo lịch: {data.forecast?.finish ? data.forecast.finish.split("-").reverse().join("/") : "Chưa xác định"}.</p>
        {suggestion && suggestion.kind !== "review" && <div className="sp-v5-skill-reason">
          <p>{suggestion.reason}</p>
          {suggestion.evidence.planned > 0 && <p>{suggestion.evidence.done}/{suggestion.evidence.planned} lượt bài trong {suggestion.evidence.days} ngày học đã chốt.</p>}
          <Link className="sp-text-link" href="/student#hom-nay">Xem và duyệt đề xuất nhịp học →</Link>
        </div>}
      </> : <p className="sp-v5-forecast">Chọn ngày rảnh, số bài mỗi ngày và giờ nhắc để bắt đầu theo dõi nhịp học.</p>}
      <div className="sp-actions sp-v5-plan-actions"><Link className="sp-button sp-primary" href="/student/lich-hoc#tu-hoc">{data.settings ? "Xem trước và điều chỉnh kế hoạch" : "Lập lịch tự học"} →</Link></div>
      <div className="sp-v5-consent-box">
        <div className="sp-v5-consent-head">
          <strong>Tùy chọn nhắc học</strong>
          <span className={"sp-v5-badge " + (hasReminder ? "is-ok" : "is-neutral")}>
            {hasReminder ? "✓ Đang bật" : "○ Đã tắt"}
          </span>
        </div>
        <span>Nhắc học · giờ Việt Nam: <strong>{data.settings?.reminder ?? "Đã tắt"}</strong></span>
        {guidance?.suggestedReminder && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(guidance.suggestedReminder) && (
          <div className="sp-v5-suggested-reminder">
            <span>Giờ nhắc được đề xuất: {guidance.suggestedReminder} · Bạn tự chọn tại cài đặt.</span>
          </div>
        )}
        <Link className="sp-text-link" href="/student/cai-dat#student-notice-settings">Thay đổi hoặc dừng nhắc học →</Link>
        <Link className="sp-text-link" href="/student/cai-dat#student-ml-consent">Quản lý quyền đồng ý mô hình gợi ý (M2/M3) →</Link>
      </div>
      <p className="sp-muted sp-insight-footnote">Đề xuất chỉ thay đổi lịch sau khi bạn đồng ý.</p>
    </StudentPanel>
  </section>;
}

export default function LearningInsights({ filter }: { filter: string }) {
  const { data, error, refresh } = useStudy();
  return <LearningInsightsView data={data} error={error} retry={refresh} filter={filter} />;
}
