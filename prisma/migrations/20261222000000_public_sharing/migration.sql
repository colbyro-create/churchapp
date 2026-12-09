-- AlterTable
ALTER TABLE "calendars" ADD COLUMN     "is_public" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "hide_from_public" BOOLEAN NOT NULL DEFAULT false;

