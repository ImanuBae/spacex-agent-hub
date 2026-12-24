CREATE TABLE study_curricula (
  course_id uuid NOT NULL, version integer NOT NULL, published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outline jsonb NOT NULL, PRIMARY KEY(course_id,version)
);
--> statement-breakpoint
CREATE FUNCTION study_outline(cid uuid, modules jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('prerequisites', learning->'prerequisites', 'requires',learning->'requires',
    'skills',learning->'skills','modules',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',m->'id',
      'lessons',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l->'id','skills',l->'skills') ORDER BY j)
        FROM jsonb_array_elements(m->'lessons') WITH ORDINALITY ls(l,j)), '[]'::jsonb)) ORDER BY i)
      FROM jsonb_array_elements(modules) WITH ORDINALITY ms(m,i)), '[]'::jsonb))
  FROM courses WHERE id=cid
$$;
--> statement-breakpoint
INSERT INTO study_curricula(course_id,version,outline)
  SELECT course_id,published_version,study_outline(course_id,published_modules)
  FROM course_curricula WHERE published_version IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION study_publish() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.published_version IS NOT NULL THEN
    INSERT INTO study_curricula(course_id,version,outline)
      VALUES(NEW.course_id,NEW.published_version,study_outline(NEW.course_id,NEW.published_modules))
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER study_publication AFTER INSERT OR UPDATE OF published_version ON course_curricula
  FOR EACH ROW EXECUTE FUNCTION study_publish();
--> statement-breakpoint
CREATE TABLE study_plans (
  account_id uuid PRIMARY KEY, id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  version integer NOT NULL, settings jsonb NOT NULL, grants jsonb NOT NULL,
  paused boolean NOT NULL DEFAULT false,
  targets jsonb NOT NULL, next_day date NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE TABLE study_days (
  account_id uuid NOT NULL REFERENCES study_plans(account_id) ON DELETE CASCADE,
  day date NOT NULL, result jsonb NOT NULL, PRIMARY KEY(account_id,day)
);
--> statement-breakpoint
CREATE INDEX study_rollover ON study_plans(next_day);
--> statement-breakpoint
CREATE TABLE study_events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL, kind text NOT NULL, schema_version integer NOT NULL DEFAULT 1,
  source text NOT NULL DEFAULT 'server', occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  day date NOT NULL DEFAULT ((clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
  course_id uuid, lesson_id text, plan_version integer, session_id uuid, payload jsonb NOT NULL,
  UNIQUE(account_id,id)
);
--> statement-breakpoint
CREATE INDEX study_history ON study_events(account_id,kind,seq DESC);
--> statement-breakpoint
CREATE INDEX study_sessions ON study_events(account_id,day) WHERE kind='activity';
--> statement-breakpoint
CREATE UNIQUE INDEX study_one_reminder ON study_events(account_id,day) WHERE kind='reminder';
--> statement-breakpoint
INSERT INTO study_events(account_id,course_id,kind,source,payload)
  SELECT account_id,course_id,'baseline','migration',jsonb_build_object('version',version,'completed',
    COALESCE((SELECT jsonb_agg(key) FROM jsonb_each(progress->'lessons') WHERE value->>'completed'='true'),'[]'::jsonb))
  FROM course_learning_progress;
