"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import type { CourseRatingBreakdown, CourseReviewItem } from "@spacex/contracts";
import { studentLoginPath } from "../../../lib/student-destination";
import { formatRatingScore, StarIcons } from "../CourseRatingBadge";

type ReviewState = {
  ratingAverage: number;
  ratingCount: number;
  ratingBreakdown: CourseRatingBreakdown;
  reviews: CourseReviewItem[];
  canReview: boolean;
  isStudent: boolean;
  myReview: CourseReviewItem | null;
};

const emptyBreakdown: CourseRatingBreakdown = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
const ratingLabels: Record<number, string> = {
  1: "Chưa hài lòng",
  2: "Cần cải thiện",
  3: "Ổn",
  4: "Tốt",
  5: "Rất hài lòng",
};

function formatReviewDate(iso: string) {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(parsed));
}

export default function CourseReviewsSection({
  courseId,
  packageId,
  initialAverage,
  initialCount,
  initialBreakdown,
  initialReviews,
}: {
  courseId: string;
  packageId: string;
  initialAverage?: number;
  initialCount?: number;
  initialBreakdown?: CourseRatingBreakdown;
  initialReviews?: CourseReviewItem[];
}) {
  const [data, setData] = useState<ReviewState>({
    ratingAverage: initialAverage ?? 5,
    ratingCount: initialCount ?? 0,
    ratingBreakdown: initialBreakdown ?? emptyBreakdown,
    reviews: initialReviews ?? [],
    canReview: false,
    isStudent: false,
    myReview: null,
  });
  const [rating, setRating] = useState(5);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`/api/course-reviews?courseId=${encodeURIComponent(courseId)}`, { cache: "no-store" })
      .then(async res => (res.ok ? (await res.json()).data : null))
      .then((payload: ReviewState | null) => {
        if (!live || !payload) return;
        setData(payload);
        if (payload.myReview) {
          setRating(payload.myReview.rating);
          setComment(payload.myReview.comment);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [courseId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setSavedMessage("");
    try {
      const response = await fetch("/api/course-reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, rating, comment }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error?.message ?? "Chưa lưu được đánh giá. Vui lòng thử lại.");
      }
      if (body?.data) {
        setData(body.data);
        setSavedMessage(data.myReview ? "Đã cập nhật đánh giá của bạn." : "Cảm ơn bạn đã gửi đánh giá khóa học.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chưa lưu được đánh giá.");
    } finally {
      setBusy(false);
    }
  }

  const activeStars = hovered || rating;

  return (
    <section id="offer-reviews" className="offer-reviews-section" aria-labelledby="offer-reviews-title">
      <div className="offer-reviews-head">
        <div>
          <h2 id="offer-reviews-title">Đánh giá từ học viên</h2>
          <p className="offer-curriculum-meta">
            {data.ratingCount > 0
              ? `Tổng hợp từ ${data.ratingCount} học viên đã trải nghiệm khóa học.`
              : "Chưa có lượt đánh giá — hiển thị mặc định 5.0 sao."}
          </p>
        </div>
      </div>

      <div className="offer-reviews-grid">
        <div className="offer-reviews-summary">
          <div className="offer-reviews-score-box">
            <strong className="offer-reviews-score">{formatRatingScore(data.ratingAverage)}</strong>
            <StarIcons rating={data.ratingAverage} size={20} />
            <span className="offer-reviews-count">
              {data.ratingCount > 0 ? `${data.ratingCount} đánh giá` : "Mặc định 5.0★"}
            </span>
          </div>
          <ul className="offer-reviews-bars" role="list" aria-label="Phân bố đánh giá theo số sao">
            {(["5", "4", "3", "2", "1"] as const).map(star => {
              const count = data.ratingBreakdown[star] ?? 0;
              const percent = data.ratingCount > 0 ? Math.round((count / data.ratingCount) * 100) : star === "5" ? 100 : 0;
              return (
                <li key={star}>
                  <span>{star} ★</span>
                  <div className="offer-reviews-bar-track" aria-hidden="true">
                    <div style={{ width: `${percent}%` }} />
                  </div>
                  <span className="offer-reviews-bar-count">{count}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="offer-reviews-form-card">
          <h3>{data.myReview ? "Cập nhật đánh giá của bạn" : "Gửi đánh giá khóa học"}</h3>
          {data.canReview ? (
            <form onSubmit={submit} className="offer-review-form">
              <div className="offer-star-picker" role="radiogroup" aria-label="Chọn số sao đánh giá">
                {[1, 2, 3, 4, 5].map(star => (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} sao · ${ratingLabels[star]}`}
                    className={`offer-star-btn${star <= activeStars ? " is-active" : ""}`}
                    onMouseEnter={() => setHovered(star)}
                    onMouseLeave={() => setHovered(0)}
                    onClick={() => setRating(star)}
                  >
                    ★
                  </button>
                ))}
                <span className="offer-star-label">
                  {activeStars}/5 · {ratingLabels[activeStars]}
                </span>
              </div>
              <label htmlFor="course-review-comment" className="offer-review-label">
                Chia sẻ trải nghiệm học tập <small>(không bắt buộc)</small>
              </label>
              <textarea
                id="course-review-comment"
                rows={3}
                maxLength={1000}
                placeholder="Nội dung bài giảng, bài thực hành hoặc điểm bạn thích nhất..."
                value={comment}
                onChange={event => setComment(event.target.value)}
              />
              {error && <p className="checkout-error" role="alert">{error}</p>}
              {savedMessage && <p className="offer-review-success" role="status">{savedMessage}</p>}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Đang lưu…" : data.myReview ? "Cập nhật đánh giá" : "Gửi đánh giá"}
              </button>
            </form>
          ) : (
            <div className="offer-review-locked">
              <p>
                {data.isStudent
                  ? "Bạn cần mua hoặc được cấp quyền học khóa này để gửi đánh giá sau khi trải nghiệm."
                  : "Chỉ học viên đã mua và trải nghiệm khóa học mới có thể gửi đánh giá sao."}
              </p>
              {!data.isStudent && (
                <Link className="btn btn-outline" href={studentLoginPath(`/khoa-hoc/${packageId}#offer-reviews`)}>
                  Đăng nhập học viên để đánh giá
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {data.reviews.length > 0 ? (
        <ul className="offer-reviews-list" role="list">
          {data.reviews.map(item => (
            <li key={item.id} className="offer-review-card">
              <div className="offer-review-card-head">
                <div>
                  <strong>{item.reviewerName}</strong>
                  <span className="offer-review-verified">Đã mua khóa học</span>
                </div>
                <div className="offer-review-card-meta">
                  <StarIcons rating={item.rating} size={14} />
                  <span>{formatReviewDate(item.updatedAt)}</span>
                </div>
              </div>
              {item.comment && <p>{item.comment}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="offer-reviews-empty">
          Chưa có nhận xét nào. Hãy là học viên đầu tiên chia sẻ cảm nhận sau khi trải nghiệm khóa học!
        </p>
      )}
    </section>
  );
}
