-- CreateEnum
CREATE TYPE "PresentBackdropKind" AS ENUM ('image', 'video');

-- AlterEnum
ALTER TYPE "AppModule" ADD VALUE 'present';

-- AlterTable
ALTER TABLE "service_plans" ADD COLUMN     "present_backdrop_id" TEXT;

-- AlterTable
ALTER TABLE "songs" ADD COLUMN     "lyrics" TEXT,
ADD COLUMN     "sequence" TEXT;

-- CreateTable
CREATE TABLE "present_backdrops" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "PresentBackdropKind" NOT NULL,
    "storage_key" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMP(3),

    CONSTRAINT "present_backdrops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "present_items" (
    "id" TEXT NOT NULL,
    "plan_item_id" TEXT NOT NULL,
    "sequence" TEXT,
    "body" TEXT,
    "translation" TEXT,
    "backdrop_id" TEXT,
    "stage_note" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_user_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "present_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "present_settings" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "default_backdrop_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "present_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "present_backdrops_storage_key_key" ON "present_backdrops"("storage_key");

-- CreateIndex
CREATE INDEX "present_backdrops_archived_at_idx" ON "present_backdrops"("archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "present_items_plan_item_id_key" ON "present_items"("plan_item_id");

-- CreateIndex
CREATE INDEX "present_items_backdrop_id_idx" ON "present_items"("backdrop_id");

-- AddForeignKey
ALTER TABLE "service_plans" ADD CONSTRAINT "service_plans_present_backdrop_id_fkey" FOREIGN KEY ("present_backdrop_id") REFERENCES "present_backdrops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_backdrops" ADD CONSTRAINT "present_backdrops_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_items" ADD CONSTRAINT "present_items_plan_item_id_fkey" FOREIGN KEY ("plan_item_id") REFERENCES "service_plan_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_items" ADD CONSTRAINT "present_items_backdrop_id_fkey" FOREIGN KEY ("backdrop_id") REFERENCES "present_backdrops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_items" ADD CONSTRAINT "present_items_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_settings" ADD CONSTRAINT "present_settings_default_backdrop_id_fkey" FOREIGN KEY ("default_backdrop_id") REFERENCES "present_backdrops"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "present_backdrops" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "present_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "present_settings" ENABLE ROW LEVEL SECURITY;
