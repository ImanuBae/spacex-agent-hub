-- Nullable existing rows are intentionally NOT backfilled. An unverified legacy
-- identity is not admitted to ML. A later, genuine owner change establishes a new epoch.
CREATE SEQUENCE ml_owner_epoch_seq AS bigint NO CYCLE;
ALTER TABLE accounts ADD COLUMN ml_scope_epoch bigint CHECK (ml_scope_epoch > 0);
ALTER TABLE learner_identities ADD COLUMN ml_scope_epoch bigint CHECK (ml_scope_epoch > 0);

CREATE FUNCTION bump_ml_account_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.ml_scope_epoch := nextval('ml_owner_epoch_seq');
  ELSIF ROW(NEW.role, NEW.active, NEW.branch_ids) IS DISTINCT FROM ROW(OLD.role, OLD.active, OLD.branch_ids) THEN
    NEW.ml_scope_epoch := nextval('ml_owner_epoch_seq');
  ELSE
    NEW.ml_scope_epoch := OLD.ml_scope_epoch;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ml_account_epoch BEFORE INSERT OR UPDATE ON accounts
FOR EACH ROW EXECUTE FUNCTION bump_ml_account_epoch();

CREATE FUNCTION bump_ml_membership_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.ml_scope_epoch := nextval('ml_owner_epoch_seq');
  ELSIF ROW(NEW.account_id, NEW.learner_id, NEW.branch_id, NEW.verified_by, NEW.enrollment_id)
        IS DISTINCT FROM ROW(OLD.account_id, OLD.learner_id, OLD.branch_id, OLD.verified_by, OLD.enrollment_id) THEN
    NEW.ml_scope_epoch := nextval('ml_owner_epoch_seq');
  ELSE
    NEW.ml_scope_epoch := OLD.ml_scope_epoch;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ml_membership_epoch BEFORE INSERT OR UPDATE ON learner_identities
FOR EACH ROW EXECUTE FUNCTION bump_ml_membership_epoch();
