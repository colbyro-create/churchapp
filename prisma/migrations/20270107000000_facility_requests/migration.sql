-- Facility requests (docs/07 § 52).
-- CreateEnum
CREATE TYPE "FacilityRequestStatus" AS ENUM ('pending', 'approved', 'declined');

-- CreateTable
CREATE TABLE "facility_requests" (
    "id" TEXT NOT NULL,
    "status" "FacilityRequestStatus" NOT NULL DEFAULT 'pending',
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "organization" TEXT,
    "event_name" TEXT NOT NULL,
    "description" TEXT,
    "expected_count" INTEGER,
    "start_date" TEXT NOT NULL,
    "end_date" TEXT,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "resource_ids" TEXT[],
    "notes" TEXT,
    "submitted_by_user_id" TEXT,
    "event_id" TEXT,
    "decided_by_user_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "decision_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facility_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "facility_requests_status_start_date_idx" ON "facility_requests"("status", "start_date");

-- CreateIndex
CREATE INDEX "facility_requests_email_created_at_idx" ON "facility_requests"("email", "created_at");

-- AddForeignKey
ALTER TABLE "facility_requests" ADD CONSTRAINT "facility_requests_submitted_by_user_id_fkey" FOREIGN KEY ("submitted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility_requests" ADD CONSTRAINT "facility_requests_decided_by_user_id_fkey" FOREIGN KEY ("decided_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility_requests" ADD CONSTRAINT "facility_requests_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "facility_requests" ENABLE ROW LEVEL SECURITY;
