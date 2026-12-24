"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { CourseReviewItem } from "@spacex/contracts";
import { StudentPanel } from "./StudentUI";

const ratingLabels: Record<number, string> = {
  1: "Chưa hài lòng",
  2: "Cần cải thiện",
  3: "Ổn",
  4: "Tốt",
  5: "Rất hài lòng",
};

export default function StudentCourseReview({
  courseId,
  courseName,
  hideAfterReview = false,
}: {
  courseId: string;
  courseName: string;
  hideAfterReview?: boolean;
}) {
  const [rating, setRating] = useState(5);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState("");
  const [existing, setExisting] = useState<CourseReviewItem | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [summary, setSummary] = useState<{ average: number; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`/api/course-reviews?courseId=${encodeURIComponent(courseId)}`, { cache: "no-store" })
      .then(async res => (res.ok ? (await res.json()).data : null))
      .then(data => {
        if (!live || !data) return;
        setSummary({ average: data.ratingAverage ?? 5, count: data.ratingCount ?? 0 });
        if (data.myReview) {
          setExisting(data.myReview);
          setRating(data.myReview.rating);
          setComment(data.myReview.comment);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [courseId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const response = await fetch("/api/course-reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, rating, comment }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error?.message ?? "Chưa lưu được đánh giá.");
      }
      const saved = body?.data;
      if (saved?.review) {
        setExisting(saved.review);
        setSummary({ average: saved.ratingAverage ?? 5, count: saved.ratingCount ?? 0 });
        setStatus("Đã lưu đánh giá và cập nhật lên trang khóa học.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chưa lưu được đánh giá.");
    } finally {
      setBusy(false);
    }
  }

  if (hideAfterReview && (!loaded || existing)) {
    return null;
  }

  const active = hovered || rating;

  return (
    <StudentPanel title="Đánh giá khóa học">
      <p className="sp-muted">
        Chia sẻ trải nghiệm của bạn với <strong>{courseName}</strong>.
        {summary && ` Hiện tại: ★ ${summary.average.toFixed(1)} (${summary.count > 0 ? `${summary.count} đánh giá` : "mặc định 5.0★"}).`}
      </p>
      <form className="sp-review-form" onSubmit={submit}>
        <div className="sp-star-row" role="radiogroup" aria-label="Chọn số sao đánh giá">
          {[1, 2, 3, 4, 5].map(star => (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={rating === star}
              aria-label={`${star} sao · ${ratingLabels[star]}`}
              className={`sp-star-btn${star <= active ? " is-active" : ""}`}
              onMouseEnter={() => setHovered(star)}
              onMouseLeave={() => setHovered(0)}
              onClick={() => setRating(star)}
            >
              ★
            </button>
          ))}
          <span className="sp-muted">{active}/5 · {ratingLabels[active]}</span>
        </div>
        <label className="sp-note">
          <span>Nhận xét của bạn (không bắt buộc)</span>
          <textarea
            rows={3}
            maxLength={1000}
            value={comment}
            placeholder="Khóa học có dễ hiểu và hữu ích với bạn không?"
            onChange={event => setComment(event.target.value)}
          />
        </label>
        {error && <p className="sp-review-error" role="alert">{error}</p>}
        {status && <p className="sp-review-ok" role="status">{status}</p>}
        <button type="submit" className="sp-button sp-primary" disabled={busy}>
          {busy ? "Đang gửi…" : existing ? "Cập nhật đánh giá" : "Gửi đánh giá"}
        </button>
      </form>
    </StudentPanel>
  );
}
