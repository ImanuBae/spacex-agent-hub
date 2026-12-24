"use client";

import { isOpenCourse, type PublicOffer } from "@spacex/contracts";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { money } from "../../lib/services/classes";
import { FavoriteCourse } from "../khoa-hoc/CourseInterest";
import CourseCover from "../khoa-hoc/CourseCover";
import CourseRatingBadge from "../khoa-hoc/CourseRatingBadge";
import { levels, modes } from "../khoa-hoc/course-roadmaps";

export const showsPrice = (offer: PublicOffer) => !isOpenCourse(offer.courseCode) || ("selfStudy" in offer && Boolean(offer.selfStudy));

export default function CoursePreview({ offers, onClose }: { offers: PublicOffer[] | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const course = offers?.[0];

  useEffect(() => {
    if (offers) dialog.current?.showModal();
  }, [offers]);

  return (
    <dialog className="course-carousel-dialog" ref={dialog} onClose={onClose} aria-labelledby={title} data-lenis-prevent>
      {course && offers && (
        <>
          <form method="dialog" className="course-carousel-close">
            <button type="submit" aria-label="Đóng chi tiết khóa học">×</button>
          </form>
          <p className="course-preview-level">{levels[course.level] ?? course.level}</p>
          <h3 id={title}>{course.courseName}</h3>
          <div className="course-carousel-dialog-meta">
            <CourseRatingBadge average={course.ratingAverage} count={course.ratingCount} />
            <FavoriteCourse courseId={course.courseId} packageId={course.packageId} />
          </div>
          <CourseCover code={course.courseCode} />
          {course.description && <p>{course.description}</p>}
          {course.goal && course.goal !== course.description && <p>{course.goal}</p>}
          <ul className="course-carousel-packages" role="list">
            {offers.map(offer => (
              <li key={offer.packageId}>
                <div>
                  <h4>{offer.packageName}</h4>
                  <p>{[isOpenCourse(offer.courseCode) ? `${offer.sessionCount} bài` : `${offer.sessionCount} buổi`, ...offer.deliveryModes.map(mode => modes[mode] ?? mode)].join(" · ")}</p>
                </div>
                <strong>{showsPrice(offer) ? money(offer.priceVnd) : "Học liệu mở"}</strong>
                <Link href={`/khoa-hoc/${offer.packageId}?from=home`} onNavigate={() => dialog.current?.close()}>
                  {offers.length === 1 ? "Xem chi tiết khóa học" : "Xem chi tiết gói học"} <span aria-hidden="true">↗</span>
                  {offers.length > 1 && <span className="sr-only"> {offer.packageName}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </dialog>
  );
}
