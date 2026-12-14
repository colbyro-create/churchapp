-- Registrations start as drafts (docs/07 § 97). Every registration that
-- already exists stays live: it counts as published when it was made.
ALTER TABLE "registrations" ADD COLUMN "published_at" TIMESTAMP(3);
UPDATE "registrations" SET "published_at" = "created_at" WHERE "published_at" IS NULL;
