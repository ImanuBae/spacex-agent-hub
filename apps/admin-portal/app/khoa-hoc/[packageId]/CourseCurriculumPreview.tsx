"use client";

import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import Link from "next/link";
import type { CourseOutlineLesson, CourseOutlineModule } from "@spacex/contracts";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { studentCoursePath } from "../../../lib/student-destination";

const FALLBACK_COURSE_VIDEOS: Record<string, { url: string; duration: number }[]> = {
  "DEMO-PYTHON": [
    { url: "https://cdn.cs50.net/python/2022/x/lectures/0/lecture0-360p.mp4", duration: 6326 },
    { url: "https://cdn.cs50.net/python/2022/x/lectures/2/lecture2-360p.mp4", duration: 4700 },
    { url: "https://cdn.cs50.net/python/2022/x/lectures/6/lecture6-360p.mp4", duration: 5773 },
  ],
  "DEMO-SQL": [
    { url: "https://cdn.cs50.net/sql/2023/x/lectures/0/lecture0-360p.mp4", duration: 5995 },
    { url: "https://cdn.cs50.net/sql/2023/x/lectures/1/lecture1-360p.mp4", duration: 6320 },
    { url: "https://cdn.cs50.net/sql/2023/x/lectures/4/lecture4-360p.mp4", duration: 4760 },
  ],
  "DEMO-POWER-BI": [
    { url: "https://cdn.cs50.net/r/2024/x/lectures/5/lecture5-360p.mp4", duration: 5120 },
    { url: "https://cdn.cs50.net/r/2024/x/lectures/4/lecture4-360p.mp4", duration: 4850 },
    { url: "https://cdn.cs50.net/business/2025/x/lectures/0/lecture0-360p.mp4", duration: 3510 },
  ],
  "DEMO-FIGMA": [
    { url: "https://cdn.cs50.net/web/2020/spring/lectures/6/lecture6-360p.mp4", duration: 6015 },
    { url: "https://cdn.cs50.net/web/2020/spring/lectures/0/lecture0-360p.mp4", duration: 7412 },
    { url: "https://cdn.cs50.net/web/2020/spring/lectures/5/lecture5-360p.mp4", duration: 6685 },
  ],
  "DATA-ANALYSIS": [
    { url: "https://cdn.cs50.net/r/2024/x/lectures/1/lecture1-360p.mp4", duration: 5410 },
    { url: "https://cdn.cs50.net/r/2024/x/lectures/2/lecture2-360p.mp4", duration: 5780 },
    { url: "https://cdn.cs50.net/r/2024/x/lectures/5/lecture5-360p.mp4", duration: 5120 },
  ],
  "Excel-COURSE-1331": [
    { url: "https://cdn.cs50.net/r/2024/x/lectures/1/lecture1-360p.mp4", duration: 5410 },
    { url: "https://cdn.cs50.net/r/2024/x/lectures/2/lecture2-360p.mp4", duration: 5780 },
    { url: "https://cdn.cs50.net/business/2025/x/lectures/0/lecture0-360p.mp4", duration: 3510 },
  ],
  "GRAPHIC-DESIGN": [
    { url: "https://cdn.cs50.net/web/2020/spring/lectures/0/lecture0-360p.mp4", duration: 7412 },
    { url: "https://cdn.cs50.net/web/2020/spring/lectures/6/lecture6-360p.mp4", duration: 6015 },
  ],
};

export function formatClock(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function formatLessonDuration(seconds: number | null | undefined, estimated = false) {
  if (!seconds || seconds <= 0) return "";
  if (!estimated) return formatClock(seconds);
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `~${h} giờ ${m} phút` : `~${h} giờ`;
  }
  return `~${minutes} phút`;
}

function buildFallbackModules(
  courseCode: string,
  outline: CourseOutlineModule[],
  fallbackStages?: { title: string; description: string }[],
): { title: string; items: CourseOutlineLesson[] }[] {
  if (outline.length > 0) {
    return outline.map((module, moduleIndex) => ({
      title: module.title,
      items:
        module.items && module.items.length > 0
          ? module.items
          : module.lessons.map((title, lessonIndex) => ({
              id: `outline-${moduleIndex}-${lessonIndex}`,
              title,
              durationSeconds: 15 * 60,
              durationEstimated: true,
              hasVideo: false,
              previewMode: "locked" as const,
            })),
    }));
  }

  const courseVideos = FALLBACK_COURSE_VIDEOS[courseCode];
  const legacy = studentLessons(courseCode);
  if (legacy?.lessons.length) {
    return [
      {
        title: "Nội dung bài giảng",
        items: legacy.lessons.map((lesson, index) => {
          const direct = courseVideos?.[index];
          const hasEmbed = Boolean(lesson.video && "embed" in lesson.video);
          const previewMode = index === 0 ? "full" : index <= 3 ? "clip" : "locked";
          if (direct) {
            return {
              id: lesson.id,
              title: lesson.title,
              durationSeconds: direct.duration,
              durationEstimated: false,
              hasVideo: true,
              previewMode,
              ...(previewMode === "clip" ? { previewLimitSeconds: 90 } : {}),
              ...(previewMode !== "locked" ? { videoUrl: direct.url, videoTitle: lesson.title } : {}),
            };
          }
          return {
            id: lesson.id,
            title: lesson.title,
            durationSeconds: hasEmbed ? 45 * 60 : 15 * 60,
            durationEstimated: true,
            hasVideo: hasEmbed,
            previewMode,
            ...(hasEmbed && previewMode === "clip" ? { previewLimitSeconds: 90 } : {}),
            ...(hasEmbed && lesson.video && "embed" in lesson.video && previewMode !== "locked"
              ? { videoEmbed: lesson.video.embed, videoTitle: lesson.video.title }
              : {}),
            ...(!hasEmbed && previewMode !== "locked" ? { excerpt: lesson.body } : {}),
          };
        }),
      },
    ];
  }

  if (fallbackStages?.length) {
    return [
      {
        title: "Lộ trình bài giảng",
        items: fallbackStages.map((stage, index) => {
          const direct = courseVideos?.[index];
          const previewMode = index === 0 ? "full" : direct && index <= 3 ? "clip" : "locked";
          return {
            id: `stage-${index}`,
            title: stage.title,
            durationSeconds: direct ? direct.duration : 30 * 60,
            durationEstimated: !direct,
            hasVideo: Boolean(direct),
            previewMode,
            ...(direct && previewMode === "clip" ? { previewLimitSeconds: 90 } : {}),
            ...(direct && previewMode !== "locked" ? { videoUrl: direct.url, videoTitle: stage.title } : {}),
            ...(!direct && index === 0 ? { excerpt: stage.description } : {}),
          };
        }),
      },
    ];
  }

  if (courseVideos?.length) {
    return [
      {
        title: "Video bài giảng tiêu biểu",
        items: courseVideos.map((vid, index) => ({
          id: `video-${index}`,
          title: index === 0 ? "Bài 1 · Giới thiệu và thực hành nền tảng" : `Bài ${index + 1} · Thực hành ứng dụng`,
          durationSeconds: vid.duration,
          durationEstimated: false,
          hasVideo: true,
          previewMode: index === 0 ? "full" : "clip",
          ...(index > 0 ? { previewLimitSeconds: 90 } : {}),
          videoUrl: vid.url,
          videoTitle: `Bài ${index + 1}`,
        })),
      },
    ];
  }

  return [];
}

export default function CourseCurriculumPreview({
  courseCode,
  courseName,
  outline,
  fallbackStages,
  openCourse,
  hasRegistration,
}: {
  courseCode: string;
  courseName: string;
  outline: CourseOutlineModule[];
  fallbackStages?: { title: string; description: string }[];
  openCourse: boolean;
  hasRegistration: boolean;
}) {
  const modules = buildFallbackModules(courseCode, outline, fallbackStages);
  const allLessons = modules.flatMap(module => module.items);
  const previewable = allLessons.filter(lesson => lesson.previewMode !== "locked");
  const defaultLesson =
    previewable.find(lesson => lesson.previewMode === "full") ?? previewable[0] ?? null;

  const [selectedId, setSelectedId] = useState<string | null>(defaultLesson?.id ?? null);
  const [measuredDurations, setMeasuredDurations] = useState<Record<string, number>>({});
  const [currentTime, setCurrentTime] = useState(0);
  const [clipEnded, setClipEnded] = useState(false);
  const [playTrigger, setPlayTrigger] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (playTrigger === 0) return;
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }, [selectedId, playTrigger]);

  if (modules.length === 0) return null;

  const selected = previewable.find(lesson => lesson.id === selectedId) ?? defaultLesson;
  const totalLessons = allLessons.length;
  const freeVideoCount = allLessons.filter(l => l.hasVideo && l.previewMode === "full").length;
  const clipVideoCount = allLessons.filter(l => l.hasVideo && l.previewMode === "clip").length;
  const totalSeconds = allLessons.reduce(
    (sum, lesson) => sum + (measuredDurations[lesson.id] ?? lesson.durationSeconds ?? 0),
    0,
  );
  const allExact = allLessons.every(
    lesson => measuredDurations[lesson.id] !== undefined || !lesson.durationEstimated,
  );

  function selectLesson(lesson: CourseOutlineLesson) {
    if (lesson.previewMode === "locked") return;
    setSelectedId(lesson.id);
    setCurrentTime(0);
    setClipEnded(false);
    setPlayTrigger(n => n + 1);
  }

  function handleLoadedMetadata(lessonId: string, event: SyntheticEvent<HTMLVideoElement>) {
    const duration = event.currentTarget.duration;
    if (Number.isFinite(duration) && duration > 0) {
      setMeasuredDurations(prev =>
        prev[lessonId] === Math.round(duration) ? prev : { ...prev, [lessonId]: Math.round(duration) },
      );
    }
  }

  function enforceClipLimit(event: SyntheticEvent<HTMLVideoElement>) {
    if (!selected || selected.previewMode !== "clip") return;
    const limit = selected.previewLimitSeconds ?? 90;
    const video = event.currentTarget;
    if (video.currentTime >= limit) {
      video.pause();
      video.currentTime = limit;
      setCurrentTime(limit);
      setClipEnded(true);
    } else {
      setCurrentTime(video.currentTime);
      if (clipEnded) setClipEnded(false);
    }
  }

  function replayPreview() {
    const video = videoRef.current;
    setClipEnded(false);
    setCurrentTime(0);
    if (video) {
      video.currentTime = 0;
      void video.play().catch(() => undefined);
    }
  }

  const clipLimit = selected?.previewLimitSeconds ?? 90;
  const selectedMeasured = selected ? measuredDurations[selected.id] : undefined;
  const selectedDurationLabel = selected
    ? formatLessonDuration(
        selectedMeasured ?? selected.durationSeconds,
        selectedMeasured === undefined && Boolean(selected.durationEstimated),
      )
    : "";

  const ctaHref = openCourse
    ? studentCoursePath(courseCode)
    : hasRegistration
      ? "#course-registration"
      : "/lien-he";
  const ctaLabel = openCourse
    ? "Mở toàn bộ học liệu"
    : hasRegistration
      ? "Đăng ký để xem trọn khóa"
      : "Tư vấn đăng ký học";

  return (
    <section
      id="offer-roadmap"
      className="offer-curriculum-section"
      aria-labelledby="offer-roadmap-title"
    >
      <div className="offer-curriculum-head">
        <div>
          <h2 id="offer-roadmap-title">Nội dung khóa học</h2>
          <p className="offer-curriculum-meta">
            {modules.length} phần · {totalLessons} bài học
            {totalSeconds > 0 && ` · Tổng thời lượng ${formatLessonDuration(totalSeconds, !allExact)}`}
            {freeVideoCount > 0 && ` · ${freeVideoCount} video miễn phí`}
            {clipVideoCount > 0 && ` · ${clipVideoCount} clip xem trước đoạn đầu`}
          </p>
        </div>
      </div>

      <div className={selected ? "offer-curriculum-grid" : "offer-curriculum-single"}>
        <div className="offer-syllabus-wrap">
          <ol className="offer-syllabus">
            {modules.map((module, moduleIndex) => {
              const moduleSeconds = module.items.reduce(
                (sum, item) => sum + (measuredDurations[item.id] ?? item.durationSeconds ?? 0),
                0,
              );
              const moduleExact = module.items.every(
                item => measuredDurations[item.id] !== undefined || !item.durationEstimated,
              );
              return (
                <li key={`${module.title}-${moduleIndex}`}>
                  <details open={moduleIndex === 0}>
                    <summary>
                      <span className="syllabus-module-title">
                        {module.title} · {module.items.length} bài
                      </span>
                      {moduleSeconds > 0 && (
                        <span className="syllabus-module-duration">
                          {formatLessonDuration(moduleSeconds, !moduleExact)}
                        </span>
                      )}
                    </summary>
                    <ol className="syllabus-lessons">
                      {module.items.map(lesson => {
                        const measured = measuredDurations[lesson.id];
                        const durationText = formatLessonDuration(
                          measured ?? lesson.durationSeconds,
                          measured === undefined && Boolean(lesson.durationEstimated),
                        );
                        const isSelected = selected?.id === lesson.id;
                        const playable = lesson.previewMode !== "locked";

                        return (
                          <li
                            key={lesson.id}
                            className={`syllabus-lesson-item${isSelected ? " is-active" : ""}${playable ? " is-playable" : ""}`}
                          >
                            {playable ? (
                              <button
                                type="button"
                                className="syllabus-lesson-row"
                                aria-pressed={isSelected}
                                onClick={() => selectLesson(lesson)}
                              >
                                <span className="syllabus-lesson-main">
                                  <span className="syllabus-lesson-icon" aria-hidden="true">
                                    {lesson.hasVideo ? "▶" : "📄"}
                                  </span>
                                  <span className="syllabus-lesson-title">{lesson.title}</span>
                                </span>
                                <span className="syllabus-lesson-aside">
                                  <span
                                    className={`syllabus-badge ${
                                      lesson.previewMode === "full" ? "is-free" : "is-clip"
                                    }`}
                                  >
                                    {lesson.previewMode === "full"
                                      ? "Miễn phí"
                                      : lesson.hasVideo
                                        ? `Xem trước ${formatClock(lesson.previewLimitSeconds ?? 90)}`
                                        : "Xem trước"}
                                  </span>
                                  {durationText && (
                                    <span className="syllabus-duration">{durationText}</span>
                                  )}
                                </span>
                              </button>
                            ) : (
                              <div className="syllabus-lesson-row is-locked">
                                <span className="syllabus-lesson-main">
                                  <span className="syllabus-lesson-icon" aria-hidden="true">
                                    {lesson.hasVideo ? "🔒" : "•"}
                                  </span>
                                  <span className="syllabus-lesson-title">{lesson.title}</span>
                                </span>
                                <span className="syllabus-lesson-aside">
                                  {durationText && (
                                    <span className="syllabus-duration">{durationText}</span>
                                  )}
                                </span>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </details>
                </li>
              );
            })}
          </ol>
        </div>

        {selected && (
          <aside className="offer-preview-panel" aria-label={`Xem trước khóa học ${courseName}`}>
            <div className="offer-preview-head">
              <span
                className={`syllabus-badge ${
                  selected.previewMode === "full" ? "is-free" : "is-clip"
                }`}
              >
                {selected.previewMode === "full"
                  ? selected.hasVideo
                    ? "Video học thử miễn phí"
                    : "Bài học thử miễn phí"
                  : selected.hasVideo
                    ? `Xem trước ${formatClock(clipLimit)} đầu`
                    : "Xem trước đoạn đầu"}
              </span>
              {selectedDurationLabel && (
                <span className="syllabus-duration">Thời lượng: {selectedDurationLabel}</span>
              )}
            </div>

            <h3 className="offer-preview-title">{selected.title}</h3>

            {selected.videoUrl ? (
              <div className="offer-preview-stage">
                <video
                  key={selected.id}
                  ref={videoRef}
                  className="offer-preview-video"
                  controls={!clipEnded}
                  controlsList="nodownload"
                  playsInline
                  preload="metadata"
                  src={`${selected.videoUrl}#t=0.5`}
                  aria-label={selected.videoTitle ?? selected.title}
                  onLoadedMetadata={event => handleLoadedMetadata(selected.id, event)}
                  onTimeUpdate={enforceClipLimit}
                  onSeeking={enforceClipLimit}
                />
                {clipEnded && selected.previewMode === "clip" && (
                  <div className="offer-preview-gate" role="status">
                    <p className="offer-preview-gate-title">
                      Hết đoạn xem trước ({formatClock(clipLimit)})
                    </p>
                    <p>Đăng ký khóa học để xem toàn bộ video bài giảng và tài liệu thực hành.</p>
                    <div className="offer-preview-gate-actions">
                      {ctaHref.startsWith("#") ? (
                        <a className="btn btn-primary" href={ctaHref}>
                          {ctaLabel}
                        </a>
                      ) : (
                        <Link className="btn btn-primary" href={ctaHref}>
                          {ctaLabel}
                        </Link>
                      )}
                      <button type="button" className="btn btn-outline" onClick={replayPreview}>
                        Xem lại đoạn đầu
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : selected.videoEmbed ? (
              <div className="offer-preview-stage">
                <iframe
                  key={selected.id}
                  className="offer-preview-embed"
                  src={selected.videoEmbed}
                  title={selected.videoTitle ?? selected.title}
                  allowFullScreen
                  allow="encrypted-media; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : (
              <div className="offer-preview-excerpt">
                <p>{selected.excerpt || "Bài học này gồm hướng dẫn thực hành và tiêu chí tự kiểm tra trong cổng học viên."}</p>
                <p className="offer-preview-excerpt-note">
                  {selected.previewMode === "full"
                    ? "Bạn đang xem phần mở đầu miễn phí của bài thực hành."
                    : "Đây là đoạn trích mở đầu. Đăng ký khóa học để xem đầy đủ bài tập và đáp án tự kiểm tra."}
                </p>
              </div>
            )}

            {selected.videoUrl && selected.previewMode === "clip" && (
              <div className="offer-preview-progress">
                <div className="offer-preview-progress-row">
                  <span>Đang xem trước đoạn đầu</span>
                  <span>
                    {formatClock(Math.min(currentTime, clipLimit))} / {formatClock(clipLimit)}
                  </span>
                </div>
                <div className="offer-preview-bar" aria-hidden="true">
                  <div
                    style={{
                      width: `${Math.min(100, Math.round((currentTime / clipLimit) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {previewable.length > 1 && (
              <div className="offer-preview-list">
                <p className="offer-preview-list-label">
                  {previewable.some(item => item.hasVideo)
                    ? "Video miễn phí & clip xem trước"
                    : "Bài học có thể xem trước"}
                </p>
                <ul role="list">
                  {previewable.map(item => {
                    const measured = measuredDurations[item.id];
                    const itemDuration = formatLessonDuration(
                      measured ?? item.durationSeconds,
                      measured === undefined && Boolean(item.durationEstimated),
                    );
                    const active = item.id === selected.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`offer-preview-chip${active ? " is-active" : ""}`}
                          aria-pressed={active}
                          onClick={() => selectLesson(item)}
                        >
                          <span className="offer-preview-chip-main">
                            <span aria-hidden="true">{item.hasVideo ? "▶" : "📄"}</span>
                            <span className="offer-preview-chip-title">{item.title}</span>
                          </span>
                          <span className="offer-preview-chip-meta">
                            <span
                              className={`syllabus-badge ${
                                item.previewMode === "full" ? "is-free" : "is-clip"
                              }`}
                            >
                              {item.previewMode === "full" ? "Miễn phí" : "Xem trước"}
                            </span>
                            {itemDuration && <span className="syllabus-duration">{itemDuration}</span>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
