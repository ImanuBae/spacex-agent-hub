CREATE TABLE IF NOT EXISTS course_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  reviewer_name varchar(120) NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (course_id, account_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS course_reviews_course_idx ON course_reviews (course_id, updated_at DESC);
