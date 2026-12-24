CREATE TABLE interest_started (id boolean PRIMARY KEY DEFAULT true CHECK(id), started_at timestamptz NOT NULL DEFAULT clock_timestamp());
INSERT INTO interest_started(id) VALUES(true);
--> statement-breakpoint
CREATE TABLE interest_views (
  id uuid PRIMARY KEY, course_id uuid NOT NULL, package_id uuid NOT NULL,
  account_id uuid, visitor_id uuid, session_id uuid, source text NOT NULL,
  availability text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  dataset text NOT NULL CHECK(dataset IN ('live','synthetic')),
  CHECK((visitor_id IS NULL)=(session_id IS NULL))
);
CREATE INDEX interest_period ON interest_views(occurred_at,course_id);
CREATE INDEX interest_account ON interest_views(account_id) WHERE account_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE course_favorites (
  account_id uuid NOT NULL, course_id uuid NOT NULL, active boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), dataset text NOT NULL DEFAULT 'live', PRIMARY KEY(account_id,course_id)
);
CREATE TABLE favorite_events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, account_id uuid NOT NULL,
  course_id uuid NOT NULL, active boolean NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(), dataset text NOT NULL DEFAULT 'live'
);
CREATE INDEX favorite_history ON favorite_events(course_id,occurred_at);
--> statement-breakpoint
CREATE TABLE study_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL,
  period text NOT NULL, plan_version integer NOT NULL, source text NOT NULL,
  suggestion jsonb NOT NULL, status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
  applied_version integer, outcome jsonb, UNIQUE(account_id,period)
);
CREATE TABLE study_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL,
  course_id uuid NOT NULL, lesson_id text NOT NULL, after_day date NOT NULL,
  suggestion_id uuid NOT NULL UNIQUE REFERENCES study_suggestions(id) ON DELETE CASCADE,
  completed boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
CREATE TABLE study_erased_accounts (account_id uuid PRIMARY KEY, erased_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE study_account_links (account_id uuid NOT NULL, learner_id uuid NOT NULL, branch_id uuid NOT NULL, PRIMARY KEY(account_id,learner_id,branch_id));
CREATE INDEX study_reporting_days ON study_days(day);
CREATE INDEX study_reporting_activity ON study_events(course_id,received_at) WHERE kind='activity';
--> statement-breakpoint
ALTER TABLE study_plans ADD COLUMN dataset text NOT NULL DEFAULT 'live' CHECK(dataset IN ('live','synthetic'));
