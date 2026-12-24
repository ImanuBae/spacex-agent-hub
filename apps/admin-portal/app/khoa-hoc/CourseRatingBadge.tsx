export function formatRatingScore(average?: number | null) {
  const score = typeof average === "number" && Number.isFinite(average) && average > 0 ? average : 5;
  return score.toFixed(1);
}

export function StarIcons({ rating, size = 15 }: { rating: number; size?: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="course-stars" aria-hidden="true" style={{ fontSize: `${size}px` }}>
      {[1, 2, 3, 4, 5].map(star => (
        <span key={star} className={star <= rounded ? "is-filled" : "is-empty"}>
          ★
        </span>
      ))}
    </span>
  );
}

export default function CourseRatingBadge({
  average,
  count = 0,
  compact = false,
}: {
  average?: number | null;
  count?: number;
  compact?: boolean;
}) {
  const score = typeof average === "number" && Number.isFinite(average) && average > 0 ? average : 5;
  const formatted = formatRatingScore(score);
  const label =
    count > 0
      ? `Đánh giá ${formatted} trên 5 sao từ ${count} học viên`
      : `Đánh giá mặc định ${formatted} trên 5 sao`;

  return (
    <span className={`course-rating-badge${compact ? " is-compact" : ""}`} aria-label={label}>
      <span className="course-rating-star" aria-hidden="true">★</span>
      <strong className="course-rating-score">{formatted}</strong>
      {!compact && <StarIcons rating={score} size={14} />}
      {count > 0 ? (
        <span className="course-rating-count">({count} đánh giá)</span>
      ) : !compact ? (
        <span className="course-rating-count">(Chưa có đánh giá)</span>
      ) : null}
    </span>
  );
}
