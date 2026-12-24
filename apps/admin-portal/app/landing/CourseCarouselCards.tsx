"use client";

import { isOpenCourse, type PublicOffer } from "@spacex/contracts";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { money } from "../../lib/services/classes";
import CourseCover from "../khoa-hoc/CourseCover";
import CourseRatingBadge from "../khoa-hoc/CourseRatingBadge";
import { levels, modes } from "../khoa-hoc/course-roadmaps";
import CoursePreview, { showsPrice } from "./CoursePreview";

const manualScrollPause = 1200;

export default function CourseCarouselCards({ courses }: { courses: PublicOffer[][] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const repeat = useRef<HTMLUListElement>(null);
  const pointer = useRef<{ id: number; startX: number; scrollLeft: number } | null>(null);
  const dragged = useRef(false);
  const hovering = useRef(false);
  const resumeAfter = useRef(0);
  const [canScroll, setCanScroll] = useState(false);
  const [selected, setSelected] = useState<PublicOffer[] | null>(null);

  useEffect(() => {
    const scroller = viewport.current;
    const items = list.current;
    if (!scroller || !items) return;
    const resize = new ResizeObserver(() => setCanScroll(items.offsetWidth + 8 > scroller.clientWidth));
    resize.observe(scroller);
    resize.observe(items);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const scroller = viewport.current;
    const original = list.current;
    const duplicate = repeat.current;
    if (!scroller || !original || !duplicate || selected) return;

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let frame = 0;
    let previous = 0;
    let remainder = 0;

    function advance(now: number) {
      if (!scroller || !original || !duplicate || motion.matches) return;
      if (previous && now >= resumeAfter.current && !hovering.current && !pointer.current &&
          !scroller.matches(":focus-visible, :has(:focus-visible)")) {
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
  }, [canScroll, selected]);

  function delayAutoplay() {
    resumeAfter.current = performance.now() + manualScrollPause;
  }

  function startGesture(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    dragged.current = false;
    if (!canScroll) return;
    if (event.pointerType === "mouse" && event.clientY >= event.currentTarget.getBoundingClientRect().top + event.currentTarget.clientHeight) return;
    pointer.current = { id: event.pointerId, startX: event.clientX, scrollLeft: event.currentTarget.scrollLeft };
  }

  function dragCourses(event: PointerEvent<HTMLDivElement>) {
    const gesture = pointer.current;
    const original = list.current;
    const duplicate = repeat.current;
    if (event.pointerType !== "mouse" || gesture?.id !== event.pointerId || !original || !duplicate) return;
    const scroller = event.currentTarget;
    const delta = gesture.startX - event.clientX;
    if (!dragged.current) {
      if (Math.abs(delta) < 6) return;
      dragged.current = true;
      scroller.setPointerCapture(event.pointerId);
      scroller.dataset.dragging = "";
    }
    const width = duplicate.offsetLeft - original.offsetLeft;
    scroller.scrollLeft = ((gesture.scrollLeft + delta) % width + width) % width;
  }

  function endGesture(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    delete event.currentTarget.dataset.dragging;
    if (dragged.current || event.pointerType !== "mouse") delayAutoplay();
  }

  function renderCourses(duplicate = false) {
    return (
      <ul className="course-carousel-list" aria-label={duplicate ? undefined : "Khóa học công khai"} ref={duplicate ? repeat : list} aria-hidden={duplicate || undefined} role="list">
        {courses.map((offers, index) => {
          const { courseId, courseCode, courseName, level, sessionCount, deliveryModes, ratingAverage, ratingCount } = offers.find(offer => offer.selfStudy) ?? offers[0];
          const priced = offers.filter(showsPrice);
          const fee = priced.length
            ? (offers.length > 1 ? "Từ " : "") + money(Math.min(...priced.map(offer => offer.priceVnd)))
            : "Học liệu mở";
          const size = offers.length > 1 ? `${offers.length} gói học` : `${sessionCount} ${isOpenCourse(courseCode) ? "bài" : "buổi"}`;
          const details = [size, ...deliveryModes.map(mode => modes[mode] ?? mode)].join(" · ");
          const score = (typeof ratingAverage === "number" && ratingAverage > 0 ? ratingAverage : 5).toFixed(1);
          return (
            <li key={courseId} className="course-carousel-item">
              <button
                className="course-carousel-card"
                type="button"
                tabIndex={duplicate ? -1 : undefined}
                aria-label={`${courseName} · ${levels[level] ?? level} · ${score} sao · ${details} · ${fee}`}
                aria-haspopup="dialog"
                onMouseDown={event => { if (canScroll && event.button === 0) event.preventDefault(); }}
                onClick={event => {
                  if (dragged.current && event.detail > 0) return;
                  if (duplicate) list.current?.children[index]?.querySelector("button")?.focus();
                  else event.currentTarget.focus({ preventScroll: true });
                  setSelected(offers);
                }}
              >
                <CourseCover code={courseCode} sizes="246px" />
                <span className="course-carousel-card-copy">
                  <span className="course-carousel-card-top">
                    <span className="course-carousel-level">{levels[level] ?? level}</span>
                    <CourseRatingBadge average={ratingAverage} count={ratingCount} compact />
                  </span>
                  <strong>{courseName}</strong>
                  <span className="course-carousel-details">{details}</span>
                  <span className="course-carousel-meta">
                    <span>{fee}</span>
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
        ref={viewport}
        role="region"
        aria-label="Dải khóa học"
        tabIndex={canScroll ? 0 : undefined}
        data-scrollable={canScroll || undefined}
        data-lenis-prevent-horizontal
        onPointerEnter={event => { if (event.pointerType === "mouse") hovering.current = true; }}
        onPointerDown={startGesture}
        onPointerMove={dragCourses}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onLostPointerCapture={endGesture}
        onPointerLeave={event => {
          if (event.pointerType !== "mouse") return;
          hovering.current = false;
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) endGesture(event);
        }}
        onDragStart={event => event.preventDefault()}
        onWheel={event => { if (event.deltaX || event.shiftKey) delayAutoplay(); }}
        onScroll={() => { if (performance.now() < resumeAfter.current) delayAutoplay(); }}
      >
        <div className="course-carousel-track">
          {renderCourses()}
          {canScroll && renderCourses(true)}
        </div>
      </div>
      <CoursePreview offers={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
