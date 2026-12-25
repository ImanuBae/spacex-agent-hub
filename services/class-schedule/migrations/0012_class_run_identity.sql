-- 0012_class_run_identity.sql
-- Executes inside the class-schedule migration runner's existing lock and transaction.
-- No explicit BEGIN/COMMIT and no CONCURRENTLY operations so runner transaction semantics remain intact.
-- Scope: immutable class_run_id run identity on classes only. No retroactive release or backfill of releases.

ALTER TABLE classes
  ADD COLUMN class_run_id uuid,
  ADD COLUMN class_run_scope_valid boolean NOT NULL DEFAULT true;

UPDATE classes
SET class_run_id = pg_catalog.gen_random_uuid()
WHERE class_run_id IS NULL;

ALTER TABLE classes
  ALTER COLUMN class_run_id SET NOT NULL,
  ADD CONSTRAINT classes_class_run_id_key UNIQUE (class_run_id);

CREATE FUNCTION classes_assign_class_run_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  -- Always generate a fresh server-authoritative run identity on insert,
  -- ignoring any caller-supplied class_run_id (including fixed-id delete/reinsert).
  NEW.class_run_id := pg_catalog.gen_random_uuid();
  NEW.class_run_scope_valid := true;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_classes_assign_class_run_id
  BEFORE INSERT ON classes
  FOR EACH ROW
  EXECUTE FUNCTION classes_assign_class_run_id();

CREATE FUNCTION classes_enforce_run_identity_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.class_run_id IS DISTINCT FROM OLD.class_run_id THEN
    RAISE EXCEPTION 'classes.class_run_id is immutable once assigned'
      USING ERRCODE = 'check_violation';
  END IF;

  -- This is a witness for the internal read, not a new lifecycle rule. Scope
  -- drift or reuse of a terminal class permanently invalidates this proof.
  -- An ordinary POSTPONE (OPEN -> PLANNED -> OPEN) retains the same run.
  NEW.class_run_scope_valid := OLD.class_run_scope_valid
    AND (NEW.id, NEW.branch_id, NEW.course_id, NEW.package_id, NEW.self_paced)
        IS NOT DISTINCT FROM
        (OLD.id, OLD.branch_id, OLD.course_id, OLD.package_id, OLD.self_paced)
    AND NOT (OLD.status IN ('COMPLETED', 'CANCELLED') AND NEW.status IS DISTINCT FROM OLD.status);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_classes_enforce_run_identity_immutability
  BEFORE UPDATE ON classes
  FOR EACH ROW
  EXECUTE FUNCTION classes_enforce_run_identity_immutability();
