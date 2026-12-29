-- Group sessions (docs/07 § 141): church-wide terms that small groups follow
-- (e.g. Winter Groups Jan 17 – Mar 14). Additive only.

CREATE TABLE "group_sessions" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "signups_open_on" DATE,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "group_sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "group_sessions_starts_on_idx" ON "group_sessions"("starts_on");
ALTER TABLE "group_sessions" ADD CONSTRAINT "group_sessions_created_by_user_id_fkey"
    FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A group not meeting in one session (taking a break).
CREATE TABLE "group_session_skips" (
    "group_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "group_session_skips_pkey" PRIMARY KEY ("group_id", "session_id")
);
ALTER TABLE "group_session_skips" ADD CONSTRAINT "group_session_skips_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_session_skips" ADD CONSTRAINT "group_session_skips_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "group_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Which group types follow sessions.
ALTER TABLE "group_types" ADD COLUMN "uses_sessions" BOOLEAN NOT NULL DEFAULT false;
UPDATE "group_types" SET "uses_sessions" = true WHERE "name" ILIKE 'small group%';

-- Meetings made for a session (so they're made once and can be found again).
ALTER TABLE "group_events" ADD COLUMN "session_id" TEXT;
ALTER TABLE "group_events" ADD CONSTRAINT "group_events_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "group_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "group_events_session_id_idx" ON "group_events"("session_id");

ALTER TABLE "group_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_session_skips" ENABLE ROW LEVEL SECURITY;
