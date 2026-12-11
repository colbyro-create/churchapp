-- Guest sign-ups (docs/07 § 55): a registrant may have no signing account,
-- and people records remember when a guest made them.

-- DropForeignKey
ALTER TABLE "registrants" DROP CONSTRAINT "registrants_signed_up_by_user_id_fkey";

-- AlterTable
ALTER TABLE "people" ADD COLUMN     "created_via" TEXT;

-- AlterTable
ALTER TABLE "registrants" ALTER COLUMN "signed_up_by_user_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "registrants" ADD CONSTRAINT "registrants_signed_up_by_user_id_fkey" FOREIGN KEY ("signed_up_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

