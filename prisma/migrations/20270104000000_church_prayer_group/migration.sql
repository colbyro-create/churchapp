-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "everyone" BOOLEAN NOT NULL DEFAULT false;


-- The church-wide prayer group (docs/07 § 49). Made once, owned by the
-- first admin, on the first campus. Not listed in "Find a group"; nobody
-- joins it — every adult with a church record is in its chat.
INSERT INTO "groups" (
  "id", "campus_id", "name", "description", "join_mode", "is_listed",
  "visibility", "members_confidential", "show_schedule", "everyone",
  "created_by_user_id", "created_at", "updated_at"
)
SELECT
  'church-prayer',
  c."id",
  'Heart City Prayer',
  'Share what you need prayer for, and pray for each other. Everyone at Heart City is here.',
  'closed',
  false,
  'private',
  true,
  false,
  true,
  u."id",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (SELECT "id" FROM "campuses" ORDER BY "created_at" LIMIT 1) c
CROSS JOIN (
  SELECT "id" FROM "users"
  WHERE "role" = 'admin' AND "deleted_at" IS NULL
  ORDER BY "created_at" LIMIT 1
) u
ON CONFLICT ("id") DO NOTHING;
