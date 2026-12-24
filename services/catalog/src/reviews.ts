import type { Express, RequestHandler } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import type { CourseRatingBreakdown, CourseReviewItem } from "@spacex/contracts";
import { HttpError, requireServiceSecret } from "@spacex/http";

export const DEFAULT_COURSE_RATING = 5;

const IdParam = z.uuid();
const ReviewWrite = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).default(""),
  reviewerName: z.string().trim().min(1).max(120),
});

type ReviewRow = {
  id: string;
  account_id: string;
  reviewer_name: string;
  rating: number;
  comment: string;
  updated_at: Date;
};

function toItem(row: ReviewRow): CourseReviewItem {
  return {
    id: row.id,
    reviewerName: row.reviewer_name,
    rating: Number(row.rating),
    comment: row.comment,
    updatedAt: row.updated_at.toISOString(),
  };
}

export function summarizeRatings(ratings: number[]): {
  ratingAverage: number;
  ratingCount: number;
  ratingBreakdown: CourseRatingBreakdown;
} {
  const breakdown: CourseRatingBreakdown = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let sum = 0;
  for (const raw of ratings) {
    const star = Math.min(5, Math.max(1, Math.round(raw))) as 1 | 2 | 3 | 4 | 5;
    breakdown[String(star) as keyof CourseRatingBreakdown]++;
    sum += star;
  }
  const ratingCount = ratings.length;
  const ratingAverage = ratingCount > 0 ? Number((sum / ratingCount).toFixed(1)) : DEFAULT_COURSE_RATING;
  return { ratingAverage, ratingCount, ratingBreakdown: breakdown };
}

export async function loadCourseReviews(pool: Pool, courseId: string, accountId?: string) {
  const [{ rows: aggregateRows }, { rows: reviewRows }, myResult] = await Promise.all([
    pool.query<{ rating: number; total: number }>(
      "SELECT rating::int AS rating, COUNT(*)::int AS total FROM course_reviews WHERE course_id=$1 GROUP BY rating",
      [courseId],
    ),
    pool.query<ReviewRow>(
      `SELECT id, account_id, reviewer_name, rating, comment, updated_at
       FROM course_reviews WHERE course_id=$1 ORDER BY updated_at DESC, id DESC LIMIT 50`,
      [courseId],
    ),
    accountId
      ? pool.query<ReviewRow>(
          `SELECT id, account_id, reviewer_name, rating, comment, updated_at
           FROM course_reviews WHERE course_id=$1 AND account_id=$2`,
          [courseId, accountId],
        )
      : Promise.resolve({ rows: [] as ReviewRow[] }),
  ]);

  const breakdown: CourseRatingBreakdown = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let sum = 0;
  let count = 0;
  for (const row of aggregateRows) {
    const star = String(row.rating) as keyof CourseRatingBreakdown;
    if (star in breakdown) {
      breakdown[star] = Number(row.total);
      sum += Number(row.rating) * Number(row.total);
      count += Number(row.total);
    }
  }
  const ratingAverage = count > 0 ? Number((sum / count).toFixed(1)) : DEFAULT_COURSE_RATING;
  const myRow = myResult.rows[0];
  return {
    ratingAverage,
    ratingCount: count,
    ratingBreakdown: breakdown,
    reviews: reviewRows.map(toItem),
    myReview: myRow ? toItem(myRow) : null,
  };
}

export function registerCourseReviews(app: Express, pool: Pool, secret = process.env.CATALOG_LEARNING_SECRET) {
  const internal: RequestHandler = (req, res, next) => {
    requireServiceSecret(secret, req.get("x-catalog-learning-secret"));
    res.set("cache-control", "no-store");
    next();
  };

  app.get("/internal/reviews/:courseId", internal, async (req, res) => {
    const courseId = IdParam.parse(req.params.courseId);
    const accountId = typeof req.query.accountId === "string" && req.query.accountId
      ? IdParam.parse(req.query.accountId)
      : undefined;
    const data = await loadCourseReviews(pool, courseId, accountId);
    res.json({ data });
  });

  app.put("/internal/reviews/:courseId/:accountId", internal, async (req, res) => {
    const courseId = IdParam.parse(req.params.courseId);
    const accountId = IdParam.parse(req.params.accountId);
    const input = ReviewWrite.parse(req.body);

    const { rowCount } = await pool.query(
      "SELECT 1 FROM courses WHERE id=$1 AND status<>'draft'",
      [courseId],
    );
    if (!rowCount) throw new HttpError(404, "NOT_FOUND", "Không tìm thấy khóa học.");

    const { rows: [saved] } = await pool.query<ReviewRow>(
      `INSERT INTO course_reviews(course_id, account_id, reviewer_name, rating, comment)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (course_id, account_id)
       DO UPDATE SET reviewer_name=$3, rating=$4, comment=$5, updated_at=clock_timestamp()
       RETURNING id, account_id, reviewer_name, rating, comment, updated_at`,
      [courseId, accountId, input.reviewerName, input.rating, input.comment],
    );
    const summary = await loadCourseReviews(pool, courseId, accountId);
    res.json({ data: { review: toItem(saved), ...summary } });
  });
}
