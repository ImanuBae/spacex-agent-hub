-- P2a only. PostgreSQL migration for lesson editions and releases.
-- Do NOT execute directly against live DB.
--
-- Assumptions:
-- 1. Existing tables remain unaltered:
--    - courses(id uuid PRIMARY KEY, code varchar(50))
--    - course_packages(id uuid PRIMARY KEY, course_id uuid)
--    - course_curricula(course_id uuid PRIMARY KEY, published_version int, published_modules jsonb)
-- 2. Check package ownership in this transaction without altering course_packages.
-- 3. Branch and class IDs are UUIDs. The server supplies the canonical run key.
-- 4. Only withdrawal or revocation metadata can be updated. No in-place edits.
-- Deployment must reconcile the migration journal first. Run once in a transaction.

CREATE TABLE lesson_editions (
  course_id UUID NOT NULL REFERENCES courses(id),
  lesson_key TEXT NOT NULL,
  revision INTEGER NOT NULL,
  state TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  base_ref JSONB NOT NULL,
  base_snapshot JSONB NOT NULL,
  blocks JSONB NOT NULL,
  author_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  published_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  withdrawn_by UUID,
  withdraw_reason TEXT,

  PRIMARY KEY (course_id, lesson_key, revision),

  CONSTRAINT lesson_editions_lesson_key_nonempty CHECK (
    lesson_key ~ '^(lists|loops|csv|select|join|aggregate|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
  ),

  CONSTRAINT lesson_editions_revision_positive CHECK (
    revision > 0
  ),

  CONSTRAINT lesson_editions_schema_version_v1 CHECK (
    schema_version = 1
  ),

  CONSTRAINT lesson_editions_state_valid CHECK (
    state IN ('draft', 'published', 'withdrawn')
  ),

  CONSTRAINT lesson_editions_withdrawal CHECK (
    (state <> 'withdrawn' AND withdrawn_at IS NULL AND withdrawn_by IS NULL AND withdraw_reason IS NULL)
    OR (state = 'withdrawn' AND withdrawn_at IS NOT NULL AND withdrawn_at >= COALESCE(published_at, created_at)
        AND withdrawn_by IS NOT NULL AND withdraw_reason IS NOT NULL
        AND btrim(withdraw_reason) <> '' AND char_length(withdraw_reason) <= 500)
  ),

  CONSTRAINT lesson_editions_state_consistency CHECK (
    (state = 'draft' AND published_at IS NULL)
    OR (state = 'published' AND published_at IS NOT NULL AND published_at >= created_at)
    OR (state = 'withdrawn' AND (published_at IS NULL OR published_at >= created_at))
  ),

  CONSTRAINT lesson_editions_base_ref_shape CHECK ((
    jsonb_typeof(base_ref) = 'object'
    AND (
      (
        base_ref ->> 'source' = 'legacy'
        AND ((base_snapshot ->> 'courseCode' = 'DEMO-PYTHON' AND lesson_key IN ('lists', 'loops', 'csv'))
          OR (base_snapshot ->> 'courseCode' = 'DEMO-SQL' AND lesson_key IN ('select', 'join', 'aggregate')))
        AND base_ref - ARRAY['source', 'version', 'contentFingerprint'] = '{}'::jsonb
        AND jsonb_typeof(base_ref -> 'version') = 'number'
        AND (base_ref ->> 'version') ~ '^[1-9][0-9]*$'
        AND jsonb_typeof(base_ref -> 'contentFingerprint') = 'string'
        AND (base_ref ->> 'contentFingerprint') ~ '^[0-9a-f]{64}$'
      )
      OR (
        base_ref ->> 'source' = 'catalog'
        AND char_length(lesson_key) = 36
        AND base_ref - ARRAY['source', 'publishedVersion', 'contentFingerprint'] = '{}'::jsonb
        AND jsonb_typeof(base_ref -> 'publishedVersion') = 'number'
        AND (base_ref ->> 'publishedVersion') ~ '^[1-9][0-9]*$'
        AND jsonb_typeof(base_ref -> 'contentFingerprint') = 'string'
        AND (base_ref ->> 'contentFingerprint') ~ '^[0-9a-f]{64}$'
      )
    )
  ) IS TRUE),

  CONSTRAINT lesson_editions_base_snapshot_shape CHECK ((
    jsonb_typeof(base_snapshot) = 'object'
    AND jsonb_typeof(base_snapshot -> 'schemaVersion') = 'number'
    AND (base_snapshot ->> 'schemaVersion') = '1'
    AND jsonb_typeof(base_snapshot -> 'courseCode') = 'string'
    AND btrim(base_snapshot ->> 'courseCode') <> ''
    AND jsonb_typeof(base_snapshot -> 'lessonId') = 'string'
    AND base_snapshot ->> 'lessonId' = lesson_key
    AND base_snapshot -> 'baseRef' = base_ref
    AND NOT (base_snapshot ?| ARRAY['revision','releaseId'])
    AND jsonb_typeof(base_snapshot -> 'title') = 'string'
    AND btrim(base_snapshot ->> 'title') <> ''
    AND jsonb_typeof(base_snapshot -> 'baseRef') = 'object'
    AND jsonb_typeof(base_snapshot -> 'blocks') = 'array'
    AND jsonb_array_length(base_snapshot -> 'blocks') <= 2
  ) IS TRUE),

  CONSTRAINT lesson_editions_blocks_shape CHECK (
    jsonb_typeof(blocks) = 'array' AND jsonb_array_length(blocks) <= 4
    AND (published_at IS NULL OR jsonb_array_length(blocks) > 0)
  )
);
--> statement-breakpoint
CREATE INDEX lesson_editions_course_lesson_state_idx
  ON lesson_editions (course_id, lesson_key, state, revision DESC);
--> statement-breakpoint
CREATE TABLE lesson_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL,
  lesson_key TEXT NOT NULL,
  revision INTEGER NOT NULL,
  scope TEXT NOT NULL,
  branch_id UUID,
  package_id UUID REFERENCES course_packages(id),
  class_id UUID,
  run_key TEXT,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  ends_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  revoke_reason TEXT,
  actor_id UUID NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT lesson_releases_edition_fk
    FOREIGN KEY (course_id, lesson_key, revision)
    REFERENCES lesson_editions (course_id, lesson_key, revision),

  CONSTRAINT lesson_releases_scope_valid CHECK (
    scope IN ('class', 'manual')
  ),

  CONSTRAINT lesson_releases_scope_target_consistency CHECK (
    (
      scope = 'class'
      AND branch_id IS NOT NULL
      AND package_id IS NOT NULL
      AND class_id IS NOT NULL
      AND run_key IS NOT NULL
      AND run_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    )
    OR (
      scope = 'manual'
      AND branch_id IS NULL
      AND package_id IS NULL
      AND class_id IS NULL
      AND run_key IS NULL
    )
  ),

  CONSTRAINT lesson_releases_window_valid CHECK (
    ends_at IS NULL OR ends_at > starts_at
  ),

  CONSTRAINT lesson_releases_reason_nonblank CHECK (
    btrim(reason) <> ''
    AND reason = btrim(reason)
    AND char_length(reason) <= 500
  ),

  CONSTRAINT lesson_releases_revocation_consistency CHECK (
    (
      revoked_at IS NULL
      AND revoked_by IS NULL
      AND revoke_reason IS NULL
    )
    OR (
      revoked_at IS NOT NULL
      AND revoked_at >= created_at
      AND revoked_by IS NOT NULL
      AND revoke_reason IS NOT NULL
      AND btrim(revoke_reason) <> ''
      AND revoke_reason = btrim(revoke_reason)
      AND char_length(revoke_reason) <= 500
    )
  )
);

--> statement-breakpoint
-- Even expired releases reserve their slot until explicit revocation.
CREATE UNIQUE INDEX lesson_releases_active_class_uidx
  ON lesson_releases (course_id, lesson_key, branch_id, package_id, class_id, run_key)
  WHERE scope = 'class' AND revoked_at IS NULL;

--> statement-breakpoint
CREATE UNIQUE INDEX lesson_releases_active_manual_uidx
  ON lesson_releases (course_id, lesson_key)
  WHERE scope = 'manual' AND revoked_at IS NULL;

--> statement-breakpoint
CREATE INDEX lesson_releases_edition_active_idx
  ON lesson_releases (course_id, lesson_key, revision)
  WHERE revoked_at IS NULL;
--> statement-breakpoint
-- Preserve all snapshots and history, including during administrative corrections.
CREATE FUNCTION guard_lesson_edition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  item jsonb;
  kinds text[] := ARRAY[]::text[];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Edition history cannot be deleted' USING ERRCODE = '23514';
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.state = 'withdrawn' OR NEW.state <> 'withdrawn'
      OR (to_jsonb(NEW) - ARRAY['state','withdrawn_at','withdrawn_by','withdraw_reason'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['state','withdrawn_at','withdrawn_by','withdraw_reason'])
      OR EXISTS (SELECT 1 FROM lesson_releases WHERE course_id = OLD.course_id
        AND lesson_key = OLD.lesson_key AND revision = OLD.revision AND revoked_at IS NULL) THEN
      RAISE EXCEPTION 'Edition cannot be changed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.state = 'withdrawn' THEN
    RAISE EXCEPTION 'Cannot create withdrawn edition' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM courses WHERE id = NEW.course_id AND code = (NEW.base_snapshot ->> 'courseCode') FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Base course mismatch' USING ERRCODE = '23514';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.base_snapshot -> 'blocks') LOOP
    IF (item ->> 'kind' IN ('text','video') AND item -> 'published' = 'true'::jsonb) IS NOT TRUE THEN
      RAISE EXCEPTION 'Invalid base block' USING ERRCODE = '23514';
    END IF;
    IF (item ->> 'kind') = ANY(kinds) THEN
      RAISE EXCEPTION 'Duplicate block kind' USING ERRCODE = '23514';
    END IF;
    kinds := array_append(kinds, item ->> 'kind');
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.blocks) LOOP
    IF (item ->> 'kind' IN ('simulation','questions','flashcards','practice')
        AND jsonb_typeof(item -> 'published') = 'boolean'
        AND (NEW.state = 'draft' OR item -> 'published' = 'true'::jsonb)) IS NOT TRUE THEN
      RAISE EXCEPTION 'Invalid extension block' USING ERRCODE = '23514';
    END IF;
    IF (item ->> 'kind') = ANY(kinds) THEN
      RAISE EXCEPTION 'Duplicate block kind' USING ERRCODE = '23514';
    END IF;
    kinds := array_append(kinds, item ->> 'kind');
  END LOOP;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enforce_lesson_editions BEFORE INSERT OR UPDATE OR DELETE ON lesson_editions
  FOR EACH ROW EXECUTE FUNCTION guard_lesson_edition();
--> statement-breakpoint
CREATE FUNCTION guard_lesson_release() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Release history cannot be deleted' USING ERRCODE = '23514';
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
      OR (to_jsonb(NEW) - ARRAY['revoked_at','revoked_by','revoke_reason'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['revoked_at','revoked_by','revoke_reason']) THEN
      RAISE EXCEPTION 'Only release revocation is allowed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  PERFORM 1 FROM lesson_editions WHERE course_id = NEW.course_id AND lesson_key = NEW.lesson_key
    AND revision = NEW.revision AND state = 'published' FOR SHARE;
  IF NOT FOUND OR NEW.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Release requires a published edition' USING ERRCODE = '23514';
  END IF;
  IF NEW.scope = 'class' THEN
    PERFORM 1 FROM course_packages WHERE id = NEW.package_id AND course_id = NEW.course_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid course package' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enforce_lesson_releases BEFORE INSERT OR UPDATE OR DELETE ON lesson_releases
  FOR EACH ROW EXECUTE FUNCTION guard_lesson_release();
