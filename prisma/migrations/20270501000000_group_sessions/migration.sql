-- Group sessions (docs/07 § 141): church-wide terms (Winter Groups Jan 17 –
-- Mar 14, …). Each group ticks the sessions it meets in; members re-join
-- ("keep my spot") for each one. Additive only.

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

-- Which sessions a group meets in (+ when its "keep your spot" invite went out).
CREATE TABLE "group_session_groups" (
    "group_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "invited_at" TIMESTAMP(3),
    "reminded_at" TIMESTAMP(3),
    "rolled_over_at" TIMESTAMP(3),
    "past_invited_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "group_session_groups_pkey" PRIMARY KEY ("group_id", "session_id")
);
CREATE INDEX "group_session_groups_session_id_idx" ON "group_session_groups"("session_id");
ALTER TABLE "group_session_groups" ADD CONSTRAINT "group_session_groups_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_session_groups" ADD CONSTRAINT "group_session_groups_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "group_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- "Keep my spot": a member (or their grown-up) said yes for the next session.
CREATE TABLE "group_session_spots" (
    "group_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "kept_by_user_id" TEXT,
    "kept_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "group_session_spots_pkey" PRIMARY KEY ("group_id", "session_id", "person_id")
);
CREATE INDEX "group_session_spots_person_id_idx" ON "group_session_spots"("person_id");
ALTER TABLE "group_session_spots" ADD CONSTRAINT "group_session_spots_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_session_spots" ADD CONSTRAINT "group_session_spots_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "group_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_session_spots" ADD CONSTRAINT "group_session_spots_person_id_fkey"
    FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_session_spots" ADD CONSTRAINT "group_session_spots_kept_by_user_id_fkey"
    FOREIGN KEY ("kept_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- People who were in a group in an earlier session (for "invite back").
CREATE TABLE "group_past_members" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "last_session_id" TEXT,
    "left_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "group_past_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "group_past_members_group_id_person_id_key" ON "group_past_members"("group_id", "person_id");
CREATE INDEX "group_past_members_person_id_idx" ON "group_past_members"("person_id");
ALTER TABLE "group_past_members" ADD CONSTRAINT "group_past_members_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_past_members" ADD CONSTRAINT "group_past_members_person_id_fkey"
    FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_past_members" ADD CONSTRAINT "group_past_members_last_session_id_fkey"
    FOREIGN KEY ("last_session_id") REFERENCES "group_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Meetings made for a session.
ALTER TABLE "group_events" ADD COLUMN "session_id" TEXT;
ALTER TABLE "group_events" ADD CONSTRAINT "group_events_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "group_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "group_events_session_id_idx" ON "group_events"("session_id");

ALTER TABLE "group_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_session_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_session_spots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_past_members" ENABLE ROW LEVEL SECURITY;
