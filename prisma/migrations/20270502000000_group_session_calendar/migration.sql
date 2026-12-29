-- Group sessions on the church calendar (docs/07 § 141): which calendar,
-- the "begins" / "ends" day events, and whether each group's meetings show.
ALTER TABLE "group_sessions"
  ADD COLUMN "calendar_id" TEXT,
  ADD COLUMN "start_event_id" TEXT,
  ADD COLUMN "end_event_id" TEXT,
  ADD COLUMN "show_meetings" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "group_sessions"
  ADD CONSTRAINT "group_sessions_calendar_id_fkey" FOREIGN KEY ("calendar_id") REFERENCES "calendars"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "group_sessions_start_event_id_fkey" FOREIGN KEY ("start_event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "group_sessions_end_event_id_fkey" FOREIGN KEY ("end_event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
