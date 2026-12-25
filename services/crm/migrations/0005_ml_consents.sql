-- M5 append-only, per-learner / per-cohort / per-model ML consent ledger.
-- Strictly separate from crm_consents (ADMISSIONS / MARKETING / COURSE_NOTICES).
CREATE TABLE crm_ml_consents (
  event_id uuid PRIMARY KEY,
  person_id uuid NOT NULL REFERENCES crm_people(id),
  branch_id uuid NOT NULL,
  enrollment_id uuid NOT NULL,
  class_id uuid NOT NULL,
  model_key text NOT NULL CHECK (
    model_key IN ('nlu', 'knowledge-tracing', 'duration-estimator', 'pace-reminder-bandit', 'course-ranker')
  ),
  purpose text NOT NULL CHECK (
    purpose IN ('ML_PERSONALIZED_INFERENCE', 'ML_DATA_COLLECTION', 'ML_MODEL_TRAINING')
  ),
  scope_seq bigint NOT NULL CHECK (scope_seq > 0),
  action text NOT NULL CHECK (action IN ('GRANT', 'REVOKE')),
  prior_event_id uuid REFERENCES crm_ml_consents(event_id),
  grant_event_id uuid REFERENCES crm_ml_consents(event_id),
  person_version integer NOT NULL CHECK (person_version > 0),
  statement_version text NOT NULL,
  statement_sha256 text NOT NULL CHECK (statement_sha256 ~ '^[a-f0-9]{64}$'),
  method text NOT NULL CHECK (
    method IN ('STUDENT_PORTAL', 'WRITTEN', 'VERIFIED_REPRESENTATIVE', 'ERASURE_SYSTEM')
  ),
  actor_id uuid NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  head_digest text NOT NULL CHECK (head_digest ~ '^[a-f0-9]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (person_id, branch_id, enrollment_id, class_id, model_key, purpose, scope_seq),
  CHECK (valid_from < valid_until),
  CHECK (
    (action = 'GRANT' AND grant_event_id IS NULL) OR
    (action = 'REVOKE' AND grant_event_id IS NOT NULL)
  ),
  CHECK (
    (scope_seq = 1 AND prior_event_id IS NULL) OR
    (scope_seq > 1 AND prior_event_id IS NOT NULL)
  )
);

CREATE INDEX crm_ml_consents_scope_head
  ON crm_ml_consents (person_id, branch_id, enrollment_id, class_id, model_key, purpose, scope_seq DESC);
CREATE INDEX crm_ml_consents_person_recorded
  ON crm_ml_consents (person_id, recorded_at DESC);

CREATE FUNCTION crm_ml_consents_append_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  owner_row crm_people%ROWTYPE;
  prior crm_ml_consents%ROWTYPE;
BEGIN
  SELECT * INTO owner_row FROM crm_people WHERE id = NEW.person_id FOR UPDATE;
  IF NOT FOUND OR owner_row.branch_id <> NEW.branch_id OR owner_row.kind <> 'LEARNER' THEN
    RAISE EXCEPTION 'ML consent subject scope mismatch' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO prior FROM crm_ml_consents
    WHERE person_id = NEW.person_id
      AND branch_id = NEW.branch_id
      AND enrollment_id = NEW.enrollment_id
      AND class_id = NEW.class_id
      AND model_key = NEW.model_key
      AND purpose = NEW.purpose
    ORDER BY scope_seq DESC
    LIMIT 1;

  IF NEW.scope_seq <> COALESCE(prior.scope_seq, 0) + 1
     OR NEW.prior_event_id IS DISTINCT FROM prior.event_id THEN
    RAISE EXCEPTION 'ML consent scope head mismatch' USING ERRCODE = '23514';
  END IF;

  IF NEW.action = 'GRANT' THEN
    IF NEW.method = 'ERASURE_SYSTEM'
       OR prior.action = 'GRANT'
       OR owner_row.status <> 'ACTIVE'
       OR owner_row.merged_into IS NOT NULL
       OR owner_row.version <> NEW.person_version
       OR EXISTS (SELECT 1 FROM crm_erasure_tombstones WHERE person_id = NEW.person_id)
       OR EXISTS (SELECT 1 FROM crm_erasure_requests WHERE person_id = NEW.person_id AND status <> 'REJECTED') THEN
      RAISE EXCEPTION 'ML consent grant unavailable' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.action = 'REVOKE' THEN
    IF prior.action IS DISTINCT FROM 'GRANT'
       OR NEW.grant_event_id IS DISTINCT FROM prior.event_id
       OR (NEW.person_version, NEW.statement_version, NEW.statement_sha256, NEW.valid_from, NEW.valid_until)
          IS DISTINCT FROM
          (prior.person_version, prior.statement_version, prior.statement_sha256, prior.valid_from, prior.valid_until) THEN
      RAISE EXCEPTION 'ML consent revoke must bind exact active grant' USING ERRCODE = '23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown ML consent action' USING ERRCODE = '23514';
  END IF;

  NEW.recorded_at = clock_timestamp();
  RETURN NEW;
END
$fn$;

CREATE TRIGGER crm_ml_consents_append_trigger
  BEFORE INSERT ON crm_ml_consents
  FOR EACH ROW EXECUTE FUNCTION crm_ml_consents_append_guard();

CREATE FUNCTION crm_ml_consents_immutable() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION 'CRM ML consent ledger is append only' USING ERRCODE = '55000';
END
$fn$;

CREATE TRIGGER crm_ml_consents_no_update_delete
  BEFORE UPDATE OR DELETE ON crm_ml_consents
  FOR EACH ROW EXECUTE FUNCTION crm_ml_consents_immutable();

CREATE TRIGGER crm_ml_consents_no_truncate
  BEFORE TRUNCATE ON crm_ml_consents
  FOR EACH STATEMENT EXECUTE FUNCTION crm_ml_consents_immutable();
