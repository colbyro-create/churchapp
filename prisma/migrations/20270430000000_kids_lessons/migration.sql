-- Kids take-home lessons for parents (docs/07 § 139).
ALTER TYPE "AppModule" ADD VALUE IF NOT EXISTS 'kids';

CREATE TABLE "kids_weeks" (
    "id" TEXT NOT NULL,
    "week_of" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "big_idea" TEXT,
    "memory_verse" TEXT,
    "verse_ref" TEXT,
    "body" TEXT NOT NULL DEFAULT '',
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "kids_weeks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "kids_weeks_deleted_at_week_of_idx" ON "kids_weeks"("deleted_at", "week_of");
-- One live week per Sunday.
CREATE UNIQUE INDEX "kids_weeks_week_of_live_key" ON "kids_weeks"("week_of") WHERE "deleted_at" IS NULL;
ALTER TABLE "kids_weeks" ADD CONSTRAINT "kids_weeks_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "kids_week_items" (
    "id" TEXT NOT NULL,
    "week_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "url" TEXT,
    "file_key" TEXT,
    "file_name" TEXT,
    "file_type" TEXT,
    "file_size" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "kids_week_items_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kids_week_items_file_key_key" ON "kids_week_items"("file_key");
CREATE INDEX "kids_week_items_week_id_sort_order_idx" ON "kids_week_items"("week_id", "sort_order");
ALTER TABLE "kids_week_items" ADD CONSTRAINT "kids_week_items_week_id_fkey" FOREIGN KEY ("week_id") REFERENCES "kids_weeks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kids_week_items" ADD CONSTRAINT "kids_week_items_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "kids_weeks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kids_week_items" ENABLE ROW LEVEL SECURITY;
