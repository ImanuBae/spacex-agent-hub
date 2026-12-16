ALTER TABLE conversations
  ADD COLUMN messenger_page_id text,
  ADD COLUMN messenger_psid text,
  ADD COLUMN messenger_last_inbound_at timestamptz,
  ADD UNIQUE (messenger_page_id, messenger_psid);

ALTER TABLE chat_messages
  ADD COLUMN messenger_receipt text,
  DROP CONSTRAINT chat_messages_delivery_check,
  ADD CHECK (delivery IN ('RECEIVED','QUEUED','DELIVERED','CANCELLED','META_ACCEPTED','SEND_FAILED','SEND_UNKNOWN'));
