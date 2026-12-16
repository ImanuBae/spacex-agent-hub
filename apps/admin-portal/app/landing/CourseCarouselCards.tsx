"use client";

import { isOpenCourse, type PublicOffer } from "@spacex/contracts";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { money } from "../../lib/services/classes";
import CourseCover from "../khoa-hoc/CourseCover";
import { levels, modes } from "../khoa-hoc/course-roadmaps";

const motionPreference = "(prefers-reduced-motion: reduce)";
const showsPrice = (offer: PublicOffer) => !isOpenCourse(offer.courseCode) || ("selfStudy" in offer && Boolean(offer.selfStudy));

export default function CourseCarouselCards({ courses }: { courses: PublicOffer[][] }) {
  const viewportId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const repeat = useRef<HTMLUListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [canScroll, setCanScroll] = useState(false);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<PublicOffer[] | null>(null);
  const course = selected?.[0];

  useEffect(() => {
    const scroller = viewport.current;
    const original = list.current;
    if (!scroller || !original) return;
    const resize = new ResizeObserver(() => setCanScroll(original.offsetWidth + 8 > scroller.clientWidth));
    resize.observe(scroller);
    resize.observe(original);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const scroller = viewport.current;
    const original = list.current;
    const duplicate = repeat.current;
    if (!scroller || !original || !duplicate || paused || selected) return;

    const motion = matchMedia(motionPreference);
    let visible = false;
    let frame = 0;
    let previous = 0;
    let remainder = 0;

    function advance(now: number) {
      if (!scroller || !original || !duplicate) return;
      if (previous && !document.hidden && !scroller.matches(":hover, :focus-within")) {
        // Keep subpixel progress between frames because scrollLeft may round to whole pixels.
        remainder += Math.min(now - previous, 50) * 0.032;
        const pixels = Math.floor(remainder);
        if (pixels > 0) {
          const width = duplicate.offsetLeft - original.offsetLeft;
          scroller.scrollLeft = (scroller.scrollLeft + pixels) % width;
          remainder -= pixels;
        }
      }
      previous = now;
      frame = requestAnimationFrame(advance);
    }

    function updateMotion() {
      cancelAnimationFrame(frame);
      previous = 0;
      if (visible && !motion.matches) frame = requestAnimationFrame(advance);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateMotion();
    });
    observer.observe(scroller);
    motion.addEventListener("change", updateMotion);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener("change", updateMotion);
    };
  }, [canScroll, paused, selected]);

  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);

  function move(direction: number) {
    const scroller = viewport.current;
    const original = list.current;
    const duplicate = repeat.current;
    const first = original?.children[0] as HTMLElement | undefined;
    const second = original?.children[1] as HTMLElement | undefined;
    if (!scroller || !original || !duplicate || !first || !second) return;
    const width = duplicate.offsetLeft - original.offsetLeft;
    setPaused(true);
    if (direction < 0 && scroller.scrollLeft < 1) scroller.scrollLeft = width;
    if (direction > 0 && scroller.scrollLeft >= width) scroller.scrollLeft -= width;
    scroller.scrollBy({
      left: direction * (second.offsetLeft - first.offsetLeft),
      behavior: matchMedia(motionPreference).matches ? "instant" : "smooth",
    });
  }

  function renderCourses(duplicate = false) {
    return (
      <ul className="course-carousel-list" ref={duplicate ? repeat : list} aria-hidden={duplicate || undefined} aria-label={duplicate ? undefined : "Khóa học công khai"} role="list">
        {courses.map((packages, index) => {
          const { courseId, courseCode, courseName, level } = packages[0];
          const fee = Math.min(...packages.map(offer => offer.priceVnd));
          const label = packages.some(showsPrice) ? (packages.length > 1 ? "Từ " : "") + money(fee) : "Học liệu mở";
          return (
            <li key={courseId} className="course-carousel-item">
              <button
                className="course-carousel-card"
                type="button"
                tabIndex={duplicate ? -1 : undefined}
                aria-label={`${courseName} · ${levels[level] ?? level} · ${label}`}
                aria-haspopup="dialog"
                onMouseDown={duplicate ? event => event.preventDefault() : undefined}
                onClick={() => {
                  if (duplicate) list.current?.children[index]?.querySelector("button")?.focus();
                  setSelected(packages);
                }}
              >
                <CourseCover code={courseCode} />
                <span className="course-carousel-card-copy">
                  <span className="course-carousel-level">{levels[level] ?? level}</span>
                  <strong>{courseName}</strong>
                  <span className="course-carousel-meta">
                    <span>{label}</span>
                    <span className="course-carousel-arrow" aria-hidden="true">↗</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="course-carousel">
      <div
        className="course-carousel-viewport"
        id={viewportId}
        ref={viewport}
        data-lenis-prevent-horizontal
        onPointerDown={event => { if (event.pointerType !== "mouse") setPaused(true); }}
        onWheel={event => { if (event.deltaX || event.shiftKey) setPaused(true); }}
      >
        <div className="course-carousel-track">
          {renderCourses()}
          {canScroll && renderCourses(true)}
        </div>
      </div>
      {canScroll && (
        <div className="course-carousel-controls" role="group" aria-label="Điều khiển dải khóa học">
          <button type="button" aria-label="Khóa trước" aria-controls={viewportId} onClick={() => move(-1)}>←</button>
          <button type="button" className="course-carousel-play" aria-label={paused ? "Phát tự động" : "Tạm dừng"} aria-controls={viewportId} onClick={() => setPaused(!paused)}>
            <span aria-hidden="true">{paused ? "▶" : "Ⅱ"}</span>
          </button>
          <button type="button" aria-label="Khóa tiếp theo" aria-controls={viewportId} onClick={() => move(1)}>→</button>
        </div>
      )}
      <dialog className="course-carousel-dialog" ref={dialog} onClose={() => setSelected(null)} aria-labelledby="course-carousel-dialog-title" data-lenis-prevent>
        <form method="dialog" className="course-carousel-close">
          <button type="submit" aria-label="Đóng chi tiết khóa học">×</button>
        </form>
        {selected && course && (
          <>
            <h3 id="course-carousel-dialog-title">{course.courseName}</h3>
            {course.description && <p>{course.description}</p>}
            {course.goal && <p>{course.goal}</p>}
            <ul className="course-carousel-packages" role="list">
              {selected.map(offer => (
                <li key={offer.packageId}>
                  <div>
                    <h4>{offer.packageName}</h4>
                    <p>{offer.sessionCount} {isOpenCourse(offer.courseCode) ? "bài" : `buổi · ${offer.deliveryModes.map(mode => modes[mode] ?? mode).join(" / ")}`}</p>
                  </div>
                  {showsPrice(offer) && <strong>{money(offer.priceVnd)}</strong>}
                  <Link href={`/khoa-hoc/${offer.packageId}`} onNavigate={() => dialog.current?.close()}>
                    Xem chi tiết gói học <span aria-hidden="true">↗</span><span className="sr-only"> {offer.packageName}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </dialog>
    </div>
  );
}
