-- CreateEnum
CREATE TYPE "HouseholdRole" AS ENUM ('head', 'spouse', 'adult', 'child', 'other');

-- CreateTable
CREATE TABLE "household_members" (
    "id" TEXT NOT NULL,
    "household_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "role" "HouseholdRole" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "household_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "household_members_person_id_idx" ON "household_members"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "household_members_household_id_person_id_key" ON "household_members"("household_id", "person_id");

-- AddForeignKey
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Backfill: everyone already in a household gets a role. The household's
-- primary contact is head; anyone 18 or under (born less than 19 years ago)
-- is a child; everyone else is an adult.
INSERT INTO "household_members" ("id", "household_id", "person_id", "role")
SELECT
  'hm_' || md5(p."id" || p."household_id"),
  p."household_id",
  p."id",
  (CASE
    WHEN h."primary_person_id" = p."id" THEN 'head'
    WHEN p."birthdate" IS NOT NULL AND p."birthdate" > (CURRENT_DATE - INTERVAL '19 years') THEN 'child'
    ELSE 'adult'
  END)::"HouseholdRole"
FROM "people" p
JOIN "households" h ON h."id" = p."household_id"
WHERE p."household_id" IS NOT NULL AND p."deleted_at" IS NULL;

-- Every table has RLS on with no policies (docs/07 § 3.3).
ALTER TABLE "household_members" ENABLE ROW LEVEL SECURITY;
