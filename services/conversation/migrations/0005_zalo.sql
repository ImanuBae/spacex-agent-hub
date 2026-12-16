ALTER TABLE conversations RENAME COLUMN messenger_page_id TO external_account_id;
ALTER TABLE conversations RENAME COLUMN messenger_psid TO external_user_id;
ALTER TABLE conversations RENAME COLUMN messenger_last_inbound_at TO external_last_inbound_at;

ALTER TABLE conversations
  ADD COLUMN channel text NOT NULL DEFAULT 'WEB_CHAT' CHECK (channel IN ('WEB_CHAT','FACEBOOK','ZALO')),
  DROP CONSTRAINT conversations_messenger_page_id_messenger_psid_key,
  ADD UNIQUE (channel, external_account_id, external_user_id);
UPDATE conversations SET channel='FACEBOOK' WHERE external_account_id IS NOT NULL;

ALTER TABLE chat_messages RENAME COLUMN messenger_receipt TO provider_receipt;
ALTER TABLE chat_messages
  DROP CONSTRAINT chat_messages_delivery_check,
  ADD CHECK (delivery IN ('RECEIVED','QUEUED','DELIVERED','CANCELLED','META_ACCEPTED','ZALO_ACCEPTED','SEND_FAILED','SEND_UNKNOWN'));
