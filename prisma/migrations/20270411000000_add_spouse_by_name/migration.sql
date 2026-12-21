-- Add spouse by name (docs/07 § 120).
-- AlterTable
ALTER TABLE "household_invites" ADD COLUMN     "invited_person_id" TEXT;

-- CreateTable
CREATE TABLE "family_searches" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_searches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "family_searches_user_id_created_at_idx" ON "family_searches"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "household_invites_invited_person_id_idx" ON "household_invites"("invited_person_id");

-- AddForeignKey
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_invited_person_id_fkey" FOREIGN KEY ("invited_person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "family_searches" ENABLE ROW LEVEL SECURITY;
