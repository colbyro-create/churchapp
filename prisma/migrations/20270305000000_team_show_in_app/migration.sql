-- Serve teams can be hidden from the members app (docs/07 § 107).
ALTER TABLE "ministries" ADD COLUMN "show_in_app" BOOLEAN NOT NULL DEFAULT true;
-- Teams that didn't take requests were hidden before; keep them hidden.
UPDATE "ministries" SET "show_in_app" = false WHERE "accepts_requests" = false;
