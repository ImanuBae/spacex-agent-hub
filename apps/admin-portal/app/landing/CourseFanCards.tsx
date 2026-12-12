"use client";

import { isOpenCourse, type PublicOffer } from "@spacex/contracts";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { money } from "../../lib/services/classes";
import CourseCover from "../khoa-hoc/CourseCover";
import { levels, modes } from "../khoa-hoc/course-roadmaps";

export default function CourseFanCards({ courses }: { courses: PublicOffer[][] }) {
  const fan = useRef<HTMLUListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<PublicOffer[] | null>(null);
  const course = selected?.[0];
  const center = (courses.length - 1) / 2;

  useEffect(() => {
    const list = fan.current;
    if (!list) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.registerPlugin(ScrollTrigger);
      gsap.timeline({
        scrollTrigger: { trigger: list, start: "12% 92%", once: true },
      })
        .from(list, { "--fan-scale": 0, duration: 0.9, ease: "power3.out", clearProps: "--fan-scale" })
        .fromTo(list.querySelectorAll(".course-fan-card"),
          { opacity: 0, y: 24 },
          { opacity: 1, y: 0, duration: 0.62, stagger: { amount: 0.28 }, ease: "power3.out", clearProps: "opacity,transform" },
          0,
        );
    });
    return () => media.revert();
  }, [courses]);

  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);

  return (
    <>
      <div className="course-fan-viewport">
        <ul className="course-fan" ref={fan} aria-label="Khóa học công khai" role="list">
          {courses.map((packages, index) => {
            const { courseId, courseCode, courseName, level } = packages[0];
            const position = Math.max(-2, Math.min(2, index - center));
            const fee = Math.min(...packages.map(offer => offer.priceVnd));
            return (
              <li key={courseId} className="course-fan-item" style={{
                "--angle": `${position * 8}deg`,
                "--dip": `${Math.abs(position) * 15}px`,
                "--layer": courses.length - Math.round(Math.abs(index - Math.floor(center))),
              } as CSSProperties}>
                <button
                  className="course-fan-card"
                  type="button"
                  aria-label={courseName}
                  aria-haspopup="dialog"
                  onClick={() => setSelected(packages)}
                >
                  <span className="course-fan-face">
                    <CourseCover code={courseCode} />
                    <span className="course-fan-card-copy">
                      <span className="course-fan-level">{levels[level] ?? level}</span>
                      <strong>{courseName}</strong>
                      <span className="course-fan-fee">{isOpenCourse(courseCode) ? "Học liệu mở" : (packages.length > 1 ? "Từ " : "") + money(fee)}</span>
                    </span>
                    <span className="course-fan-arrow" aria-hidden="true">↗</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <dialog className="course-fan-dialog" ref={dialog} onClose={() => setSelected(null)} aria-labelledby="course-fan-dialog-title" data-lenis-prevent>
        <form method="dialog" className="course-fan-close">
          <button type="submit" aria-label="Đóng chi tiết khóa học">×</button>
        </form>
        {selected && course && (
          <>
            <h3 id="course-fan-dialog-title">{course.courseName}</h3>
            {course.description && <p>{course.description}</p>}
            {course.goal && <p>{course.goal}</p>}
            <ul className="course-fan-packages" role="list">
              {selected.map(offer => (
                <li key={offer.packageId}>
                  <div>
                    <h4>{offer.packageName}</h4>
                    <p>{offer.sessionCount} {isOpenCourse(offer.courseCode) ? "bài" : `buổi · ${offer.deliveryModes.map(mode => modes[mode] ?? mode).join(" / ")}`}</p>
                  </div>
                  {!isOpenCourse(offer.courseCode) && <strong>{money(offer.priceVnd)}</strong>}
                  <Link href={`/khoa-hoc/${offer.packageId}`} onNavigate={() => dialog.current?.close()}>
                    Xem chi tiết gói học <span aria-hidden="true">↗</span><span className="sr-only"> {offer.packageName}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </dialog>
    </>
  );
}
