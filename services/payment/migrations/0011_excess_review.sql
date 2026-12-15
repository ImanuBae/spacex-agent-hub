ALTER TABLE payment_reviews DROP CONSTRAINT payment_reviews_status_check;
ALTER TABLE payment_reviews ADD CONSTRAINT payment_reviews_status_check
    CHECK (status IN ('OPEN','ESCALATED','EXTENDED','REFUND_PENDING','EXCESS_PENDING'));
