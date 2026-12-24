ALTER TABLE self_registrations ADD COLUMN created_at timestamptz;
ALTER TABLE self_registrations ALTER COLUMN created_at SET DEFAULT clock_timestamp();
ALTER TABLE enrollments ADD COLUMN confirmed_at timestamptz;
UPDATE enrollments e SET confirmed_at=f.at FROM (
  SELECT event->>'entityId' AS id,min((event->>'occurredAt')::timestamptz) AS at
  FROM event_outbox WHERE event->>'type'='enrollment.confirmed' GROUP BY event->>'entityId'
) f WHERE f.id=e.id::text;
