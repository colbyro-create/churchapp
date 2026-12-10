-- CreateEnum
CREATE TYPE "GroupVisibility" AS ENUM ('public', 'link', 'private');

-- CreateEnum
CREATE TYPE "GroupMeetsEvery" AS ENUM ('weekly', 'biweekly', 'monthly');

-- CreateEnum
CREATE TYPE "GroupLocationType" AS ENUM ('physical', 'virtual');

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "address" TEXT,
ADD COLUMN     "alert_at_count" INTEGER,
ADD COLUMN     "auto_close_on" DATE,
ADD COLUMN     "close_at_count" INTEGER,
ADD COLUMN     "closed_message" TEXT,
ADD COLUMN     "contact_email" TEXT,
ADD COLUMN     "location_type" "GroupLocationType" NOT NULL DEFAULT 'physical',
ADD COLUMN     "meets_day" INTEGER,
ADD COLUMN     "meets_end" TEXT,
ADD COLUMN     "meets_every" "GroupMeetsEvery",
ADD COLUMN     "meets_start" TEXT,
ADD COLUMN     "members_confidential" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "show_leaders" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "show_schedule" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "virtual_url" TEXT,
ADD COLUMN     "visibility" "GroupVisibility" NOT NULL DEFAULT 'public';

-- CreateTable
CREATE TABLE "group_tags" (
    "id" TEXT NOT NULL,
    "category" TEXT,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_tag_links" (
    "group_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,

    CONSTRAINT "group_tag_links_pkey" PRIMARY KEY ("group_id","tag_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "group_tags_category_name_key" ON "group_tags"("category", "name");

-- CreateIndex
CREATE INDEX "group_tag_links_tag_id_idx" ON "group_tag_links"("tag_id");

-- AddForeignKey
ALTER TABLE "group_tag_links" ADD CONSTRAINT "group_tag_links_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_tag_links" ADD CONSTRAINT "group_tag_links_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "group_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hidden groups become private; listed stay public.
UPDATE "groups" SET "visibility" = 'private' WHERE "is_listed" = false;

-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "group_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_tag_links" ENABLE ROW LEVEL SECURITY;
