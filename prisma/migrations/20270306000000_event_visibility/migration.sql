-- Private / Link only / Public on each event (docs/07 § 108). The calendar's
-- public setting becomes the starting choice for new events; each event
-- now decides for itself. Events that were public stay public; everything
-- else starts private, so nothing new goes out.
CREATE TYPE "Visibility" AS ENUM ('public', 'link', 'private');
ALTER TABLE "events" ADD COLUMN "visibility" "Visibility" NOT NULL DEFAULT 'public';

UPDATE "events" e SET "visibility" = 'private'
WHERE e."hide_from_public" = true
   OR (e."calendar_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "calendars" c WHERE c."id" = e."calendar_id" AND c."is_public" = true))
   OR (e."calendar_id" IS NULL AND NOT EXISTS (
        SELECT 1 FROM "calendars" c WHERE c."id" = 'seed-calendar-services' AND c."is_public" = true));

UPDATE "events" SET "hide_from_public" = ("visibility" <> 'public');
