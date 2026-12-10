-- CreateEnum
CREATE TYPE "RsvpResponse" AS ENUM ('yes', 'maybe', 'no');

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "allow_guests" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ask_rsvp" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "attendance_reminder" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "reminder_days_before" INTEGER;

-- CreateTable
CREATE TABLE "group_events" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "ask_rsvp" BOOLEAN NOT NULL DEFAULT true,
    "allow_guests" BOOLEAN NOT NULL DEFAULT false,
    "reminder_days_before" INTEGER,
    "reminder_sent_at" TIMESTAMP(3),
    "visitor_count" INTEGER NOT NULL DEFAULT 0,
    "attendance_taken_at" TIMESTAMP(3),
    "attendance_reminder_sent_at" TIMESTAMP(3),
    "canceled_at" TIMESTAMP(3),
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "group_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_event_rsvps" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "response" "RsvpResponse" NOT NULL,
    "guests" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_event_rsvps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_event_attendance" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "attended" BOOLEAN NOT NULL,

    CONSTRAINT "group_event_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_events_group_id_starts_at_idx" ON "group_events"("group_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "group_event_rsvps_event_id_person_id_key" ON "group_event_rsvps"("event_id", "person_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_event_attendance_event_id_person_id_key" ON "group_event_attendance"("event_id", "person_id");

-- AddForeignKey
ALTER TABLE "group_events" ADD CONSTRAINT "group_events_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_events" ADD CONSTRAINT "group_events_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_event_rsvps" ADD CONSTRAINT "group_event_rsvps_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "group_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_event_rsvps" ADD CONSTRAINT "group_event_rsvps_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_event_attendance" ADD CONSTRAINT "group_event_attendance_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "group_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_event_attendance" ADD CONSTRAINT "group_event_attendance_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "group_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_event_rsvps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_event_attendance" ENABLE ROW LEVEL SECURITY;
