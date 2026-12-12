-- Per-plan switch for check-ins & headcounts (docs/07 § 71).
ALTER TABLE "service_plans" ADD COLUMN "checkins_on" BOOLEAN NOT NULL DEFAULT true;
