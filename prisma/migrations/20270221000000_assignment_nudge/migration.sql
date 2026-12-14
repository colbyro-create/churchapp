-- Services Overview "Remind" (docs/07 § 93): when the waiting people on a
-- spot were last nudged, so one spot is reminded at most once a day.
ALTER TABLE "service_plan_assignments" ADD COLUMN "nudged_at" TIMESTAMP(3);
