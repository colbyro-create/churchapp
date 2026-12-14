-- Group leader updates (docs/07 § 89): one short pinned note per group,
-- e.g. "No group this Tuesday". Shown until update_until (church date).
ALTER TABLE "groups" ADD COLUMN "update_text" TEXT;
ALTER TABLE "groups" ADD COLUMN "update_posted_at" TIMESTAMP(3);
ALTER TABLE "groups" ADD COLUMN "update_until" DATE;
ALTER TABLE "groups" ADD COLUMN "update_by_user_id" TEXT;

ALTER TABLE "groups" ADD CONSTRAINT "groups_update_by_user_id_fkey" FOREIGN KEY ("update_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
