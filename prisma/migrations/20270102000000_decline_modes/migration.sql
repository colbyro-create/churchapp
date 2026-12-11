-- CreateEnum
CREATE TYPE "DeclineMode" AS ENUM ('leader', 'replacement', 'open_to_team', 'auto');

-- AlterTable
ALTER TABLE "ministries" ADD COLUMN     "decline_mode" "DeclineMode" NOT NULL DEFAULT 'leader',
ADD COLUMN     "signups_on" BOOLEAN NOT NULL DEFAULT false;

