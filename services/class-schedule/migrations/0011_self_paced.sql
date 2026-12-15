ALTER TABLE classes ADD COLUMN self_paced boolean NOT NULL DEFAULT false;
ALTER TABLE classes ADD CONSTRAINT classes_self_paced_online
    CHECK (NOT self_paced OR (mode = 'online' AND teacher_id IS NULL AND room_id IS NULL AND minimum_size = 0));
