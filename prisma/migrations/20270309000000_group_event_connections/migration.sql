-- Group event connections (docs/07 § 112): a group event can be on the
-- church calendar, have a registration and a check-in. Additive only.

ALTER TABLE "group_events" ADD COLUMN "calendar_event_id" TEXT;
CREATE UNIQUE INDEX "group_events_calendar_event_id_key" ON "group_events"("calendar_event_id");
ALTER TABLE "group_events" ADD CONSTRAINT "group_events_calendar_event_id_fkey" FOREIGN KEY ("calendar_event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "registrations" ADD COLUMN "group_event_id" TEXT;
CREATE UNIQUE INDEX "registrations_group_event_id_key" ON "registrations"("group_event_id");
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_group_event_id_fkey" FOREIGN KEY ("group_event_id") REFERENCES "group_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "checkin_events" ADD COLUMN "group_event_id" TEXT;
CREATE INDEX "checkin_events_group_event_id_idx" ON "checkin_events"("group_event_id");
ALTER TABLE "checkin_events" ADD CONSTRAINT "checkin_events_group_event_id_fkey" FOREIGN KEY ("group_event_id") REFERENCES "group_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
