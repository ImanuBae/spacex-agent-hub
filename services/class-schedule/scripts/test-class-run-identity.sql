-- Use only in a disposable PostgreSQL database with btree_gist available.
-- psql -X -f services/class-schedule/scripts/test-class-run-identity.sql
-- All objects are created in a temporary synthetic schema inside a rolled-back transaction.

\set ON_ERROR_STOP on

BEGIN;

CREATE SCHEMA _test_p3_class_run_identity;
SET LOCAL search_path TO _test_p3_class_run_identity, pg_catalog;

-- Use the actual Class Schedule schema. No application or learner data.
\ir ../migrations/0001.sql
\ir ../migrations/0004_lifecycle.sql
\ir ../migrations/0007_changes.sql
\ir ../migrations/0011_self_paced.sql

INSERT INTO classes (id, code, name, course_id, package_id, branch_id, mode,
                     capacity, minimum_size, registration_closes_at, decision_at, status, session_count, self_paced)
SELECT id, code, 'Existing', gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'online',
       12, 0, now() + interval '1 day', now() + interval '2 days', status, 1, self_paced
FROM (VALUES
  ('10000000-0000-4000-8000-000000000001'::uuid, 'scope-a', 'OPEN', false),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'scope-b', 'DRAFT', true)
) AS fixture(id, code, status, self_paced);

-- Synthetic history and a committed seat already exist before backfill.
INSERT INTO sessions (id, class_id, starts_at, ends_at, active, retired_revision)
SELECT gen_random_uuid(), id, now() - interval '2 days', now() - interval '1 day', false, 2
FROM classes WHERE code = 'scope-a';
INSERT INTO class_status_changes (id, class_id, version, previous_status, status, reason, actor_id)
SELECT gen_random_uuid(), id, version, 'PLANNED', status, 'fixture', gen_random_uuid()
FROM classes WHERE code = 'scope-a';
INSERT INTO holds (id, class_id, package_id, learner_id, enrollment_id, actor_id,
                   status, expires_at, operation_key, request_payload)
SELECT gen_random_uuid(), id, package_id, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
       'COMMITTED', now() + interval '1 day', gen_random_uuid(), '{}'
FROM classes WHERE code = 'scope-a';

\ir ../migrations/0012_class_run_identity.sql

DO $$
DECLARE
  v_backfill_1 UUID;
  v_backfill_2 UUID;
  v_fixed_id UUID := '10000000-0000-4000-8000-000000000099';
  v_branch_id UUID := '20000000-0000-4000-8000-000000000010';
  v_course_id UUID := '30000000-0000-4000-8000-000000000010';
  v_package_id UUID := '40000000-0000-4000-8000-000000000010';
  v_caller_supplied_run_id UUID := '99999999-9999-4999-8999-999999999999';
  v_run_first UUID;
  v_run_after_reinsert UUID;
  v_run_after_postpone UUID;
  v_trigger_count INTEGER;
  v_delete_trigger_count INTEGER;
  v_unique_count INTEGER;
  v_rejected BOOLEAN;
BEGIN
  -- 1. Verify backfill, NOT NULL, UNIQUE constraint, and exact triggers (no DELETE trigger)
  SELECT class_run_id INTO v_backfill_1 FROM classes WHERE id = '10000000-0000-4000-8000-000000000001';
  SELECT class_run_id INTO v_backfill_2 FROM classes WHERE id = '10000000-0000-4000-8000-000000000002';

  IF v_backfill_1 IS NULL OR v_backfill_2 IS NULL OR v_backfill_1 = v_backfill_2 THEN
    RAISE EXCEPTION 'backfill failed: expected distinct non-null class_run_id values';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid = 'classes'::regclass AND attname = 'class_run_id' AND attnotnull) THEN
    RAISE EXCEPTION 'class_run_id must be NOT NULL';
  END IF;

  SELECT COUNT(*) INTO v_unique_count
  FROM pg_catalog.pg_constraint
  WHERE conrelid = 'classes'::regclass
    AND conname = 'classes_class_run_id_key'
    AND contype = 'u';

  IF v_unique_count <> 1 THEN
    RAISE EXCEPTION 'expected unique constraint classes_class_run_id_key';
  END IF;

  SELECT COUNT(*) INTO v_trigger_count
  FROM pg_catalog.pg_trigger
  WHERE tgrelid = 'classes'::regclass
    AND NOT tgisinternal
    AND tgname IN ('trg_classes_assign_class_run_id', 'trg_classes_enforce_run_identity_immutability');

  IF v_trigger_count <> 2 THEN
    RAISE EXCEPTION 'expected both exact run-identity triggers on classes, got %', v_trigger_count;
  END IF;

  SELECT COUNT(*) INTO v_delete_trigger_count
  FROM pg_catalog.pg_trigger
  WHERE tgrelid = 'classes'::regclass
    AND NOT tgisinternal
    AND (tgtype & 8) <> 0; -- TRIGGER_TYPE_DELETE

  IF v_delete_trigger_count <> 0 THEN
    RAISE EXCEPTION 'delete must not be blocked by any trigger';
  END IF;

  -- 2. BEFORE INSERT always mints a fresh class_run_id even when caller supplies one
  INSERT INTO classes (id, code, name, branch_id, course_id, package_id, mode, capacity, minimum_size,
                       registration_closes_at, decision_at, status, session_count, class_run_id)
  VALUES (v_fixed_id, 'fixed', 'Seeded Cohort', v_branch_id, v_course_id, v_package_id, 'online', 10, 0,
          now(), now(), 'OPEN', 1, v_caller_supplied_run_id)
  RETURNING class_run_id INTO v_run_first;

  IF v_run_first IS NULL OR v_run_first = v_caller_supplied_run_id THEN
    RAISE EXCEPTION 'BEFORE INSERT failed to override caller-supplied class_run_id';
  END IF;

  INSERT INTO classes (id, code, name, branch_id, course_id, package_id, mode, capacity, minimum_size,
                       registration_closes_at, decision_at, status, session_count)
  VALUES (v_fixed_id, 'fixed', 'Seeded Cohort', v_branch_id, v_course_id, v_package_id, 'online', 10, 0,
          now(), now(), 'OPEN', 1) ON CONFLICT(id) DO NOTHING;
  IF (SELECT class_run_id FROM classes WHERE id = v_fixed_id) IS DISTINCT FROM v_run_first THEN
    RAISE EXCEPTION 'a seed retry changed the existing run';
  END IF;

  -- 3. Fixed-id DELETE is allowed and re-INSERT mints a fresh distinct class_run_id
  DELETE FROM classes WHERE id = v_fixed_id;

  INSERT INTO classes (id, code, name, branch_id, course_id, package_id, mode, capacity, minimum_size,
                       registration_closes_at, decision_at, status, session_count, class_run_id)
  VALUES (v_fixed_id, 'fixed', 'Recreated', v_branch_id, v_course_id, v_package_id, 'online', 10, 0,
          now(), now(), 'OPEN', 1, v_run_first)
  RETURNING class_run_id INTO v_run_after_reinsert;

  IF v_run_after_reinsert IS NULL OR v_run_after_reinsert = v_run_first THEN
    RAISE EXCEPTION 'fixed-id reinsert failed to generate a fresh class_run_id';
  END IF;

  -- 4. Same-run postponement (OPEN -> PLANNED -> OPEN), non-terminal lifecycle, and date/version/name updates allowed
  UPDATE classes
  SET status = 'PLANNED',
      registration_closes_at = now() + interval '1 day',
      decision_at = now() + interval '2 days',
      name = 'Seeded Cohort Postponed', preserve_schedule_history = true,
      version = version + 1
  WHERE id = v_fixed_id
  RETURNING class_run_id INTO v_run_after_postpone;

  IF v_run_after_postpone <> v_run_after_reinsert THEN
    RAISE EXCEPTION 'postponement unexpectedly altered class_run_id';
  END IF;

  UPDATE classes
  SET status = 'OPEN',
      version = version + 1
  WHERE id = v_fixed_id
  RETURNING class_run_id INTO v_run_after_postpone;

  IF v_run_after_postpone <> v_run_after_reinsert THEN
    RAISE EXCEPTION 'reopen after postponement unexpectedly altered class_run_id';
  END IF;

  IF NOT (SELECT class_run_scope_valid FROM classes WHERE id = v_fixed_id) THEN
    RAISE EXCEPTION 'postponement invalidated the run';
  END IF;

  -- 5. Identity changes MUST reject on UPDATE
  v_rejected := FALSE;
  BEGIN
    UPDATE classes SET class_run_id = pg_catalog.gen_random_uuid() WHERE id = v_fixed_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'expected class_run_id modification to be rejected';
  END IF;

  -- Changes outside the normal lifecycle must invalidate the proof, even if reverted.
  UPDATE classes SET branch_id = gen_random_uuid() WHERE id = v_fixed_id;
  UPDATE classes SET branch_id = v_branch_id, class_run_scope_valid = true WHERE id = v_fixed_id;
  IF (SELECT class_run_scope_valid OR class_run_id <> v_run_after_reinsert FROM classes WHERE id = v_fixed_id) THEN
    RAISE EXCEPTION 'restored scope revived the old proof or changed the run';
  END IF;

  -- Exercise seat mutations in isolation, without changing application policy.
  UPDATE holds SET status = 'CANCELLED' WHERE status = 'COMMITTED';
  INSERT INTO holds (id, class_id, package_id, learner_id, enrollment_id, actor_id,
                     status, expires_at, operation_key, request_payload)
  SELECT gen_random_uuid(), c.id, c.package_id, h.learner_id, gen_random_uuid(), h.actor_id,
         'HELD', h.expires_at, gen_random_uuid(), '{}'
  FROM holds h CROSS JOIN classes c WHERE h.status = 'CANCELLED' AND c.code = 'scope-b';
  UPDATE holds SET status = 'COMMITTED' WHERE status = 'HELD';
  IF (SELECT count(*) FROM holds WHERE status = 'CANCELLED') <> 1 OR
     (SELECT count(*) FROM holds WHERE status = 'COMMITTED') <> 1 OR
     (SELECT class_run_id FROM classes WHERE code = 'scope-a') IS DISTINCT FROM v_backfill_1 OR
     (SELECT class_run_id FROM classes WHERE code = 'scope-b') IS DISTINCT FROM v_backfill_2 OR
     (SELECT count(*) FROM sessions WHERE NOT active AND retired_revision = 2) <> 1 OR
     (SELECT count(*) FROM class_status_changes WHERE reason = 'fixture') <> 1 THEN
    RAISE EXCEPTION 'seat mutation or backfill changed run identity or lost history';
  END IF;

  UPDATE classes SET status = 'IN_PROGRESS' WHERE code = 'scope-a';
  UPDATE classes SET status = 'COMPLETED' WHERE code = 'scope-a';
  UPDATE classes SET status = 'CANCELLED' WHERE code = 'scope-b';
  IF EXISTS (SELECT 1 FROM classes WHERE code LIKE 'scope-%' AND NOT class_run_scope_valid) THEN
    RAISE EXCEPTION 'normal terminal status invalidated history';
  END IF;
  UPDATE classes SET status = 'OPEN' WHERE code IN ('scope-a', 'scope-b');
  IF EXISTS (SELECT 1 FROM classes WHERE code LIKE 'scope-%' AND class_run_scope_valid) THEN
    RAISE EXCEPTION 'reusing a terminal class retained a stale proof';
  END IF;
END;
$$;

ROLLBACK;
