ALTER TABLE payment_matches DROP CONSTRAINT payment_matches_ledger_id_key;
ALTER TABLE payment_allocations DROP CONSTRAINT payment_allocations_pkey;
ALTER TABLE payment_allocations ADD PRIMARY KEY (ledger_id, payment_id);
ALTER TABLE payment_reviews DROP CONSTRAINT payment_reviews_ledger_id_reason_key;
ALTER TABLE payment_reviews ADD UNIQUE NULLS NOT DISTINCT (ledger_id, payment_id, reason);
CREATE INDEX payment_requests_online_checkout_idx ON payment_requests ((snapshot->'onlineCheckout'->>'id'))
  WHERE snapshot ? 'onlineCheckout';
CREATE INDEX payment_allocations_payment_idx ON payment_allocations(payment_id);
