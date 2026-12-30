-- Scheduling waits for the mail button (docs/07 § 146): when the person was
-- last sent their "you're scheduled" notice. NULL = not sent yet.
ALTER TABLE "service_plan_assignments" ADD COLUMN "notified_at" TIMESTAMP(3);

-- Everyone scheduled before this change was told at the time.
UPDATE "service_plan_assignments" SET "notified_at" = "created_at" WHERE "notified_at" IS NULL;
