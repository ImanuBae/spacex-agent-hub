CREATE TABLE course_curricula (
    course_id uuid PRIMARY KEY REFERENCES courses(id),
    version integer NOT NULL DEFAULT 0,
    modules jsonb NOT NULL DEFAULT '[]',
    published_version integer,
    published_modules jsonb NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
CREATE TABLE course_learning_progress (
    course_id uuid NOT NULL REFERENCES courses(id),
    account_id uuid NOT NULL,
    version integer NOT NULL DEFAULT 0,
    progress jsonb NOT NULL DEFAULT '{"lessons":{}}',
    last_change jsonb,
    PRIMARY KEY (course_id, account_id)
);
