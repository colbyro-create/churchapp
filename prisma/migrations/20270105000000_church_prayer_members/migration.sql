-- docs/07 § 50: the church-wide prayer group is now join-to-take-part.
-- Keep everyone who already posted there in it (adults only took part).
INSERT INTO "group_members" ("id", "group_id", "person_id", "role", "status", "added_by_user_id", "created_at", "joined_at")
SELECT
  'gm-' || md5(m."group_id" || ':' || p."id"),
  m."group_id",
  p."id",
  'member'::"GroupRole",
  'active'::"GroupMemberStatus",
  NULL,
  NOW(),
  NOW()
FROM (SELECT DISTINCT "group_id", "author_user_id" FROM "group_messages") m
JOIN "groups" g ON g."id" = m."group_id" AND g."everyone" = true AND g."deleted_at" IS NULL
JOIN "people" p ON p."user_id" = m."author_user_id" AND p."deleted_at" IS NULL
ON CONFLICT ("group_id", "person_id") DO NOTHING;
