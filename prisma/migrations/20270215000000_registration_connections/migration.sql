-- Registrations stand on their own; connections to calendar + check-ins (docs/07 § 79).
-- AlterTable
ALTER TABLE "registrations" ADD COLUMN     "all_day" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "checkin_event_id" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "ends_at" TIMESTAMP(3),
ADD COLUMN     "guests_allowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "show_in_app" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "starts_at" TIMESTAMP(3),
ALTER COLUMN "event_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "registrations_checkin_event_id_idx" ON "registrations"("checkin_event_id");

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_checkin_event_id_fkey" FOREIGN KEY ("checkin_event_id") REFERENCES "checkin_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

