-- CreateEnum
CREATE TYPE "PresentFolderKind" AS ENUM ('backdrops', 'announcements', 'graphics', 'videos', 'custom');

-- AlterTable
ALTER TABLE "present_backdrops" ADD COLUMN     "folder_id" TEXT;

-- AlterTable
ALTER TABLE "present_items" ADD COLUMN     "announcements" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "media_id" TEXT;

-- AlterTable
ALTER TABLE "present_settings" ADD COLUMN     "announce_seconds" INTEGER NOT NULL DEFAULT 8;

-- CreateTable
CREATE TABLE "present_media_folders" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "PresentFolderKind" NOT NULL DEFAULT 'custom',
    "sort_order" INTEGER NOT NULL DEFAULT 100,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "present_media_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "present_announcements" (
    "id" TEXT NOT NULL,
    "media_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "show_until" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "present_announcements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "present_announcements_media_id_key" ON "present_announcements"("media_id");

-- CreateIndex
CREATE INDEX "present_announcements_sort_order_idx" ON "present_announcements"("sort_order");

-- CreateIndex
CREATE INDEX "present_backdrops_folder_id_idx" ON "present_backdrops"("folder_id");

-- CreateIndex
CREATE INDEX "present_items_media_id_idx" ON "present_items"("media_id");

-- AddForeignKey
ALTER TABLE "present_backdrops" ADD CONSTRAINT "present_backdrops_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "present_media_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_items" ADD CONSTRAINT "present_items_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "present_backdrops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_announcements" ADD CONSTRAINT "present_announcements_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "present_backdrops"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "present_media_folders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "present_announcements" ENABLE ROW LEVEL SECURITY;
