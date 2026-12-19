-- Announcements & pages + members app page views (docs/07 § 110).
CREATE TABLE "church_pages" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "body" TEXT NOT NULL DEFAULT '',
    "image_key" TEXT,
    "button_label" TEXT,
    "button_url" TEXT,
    "visibility" "Visibility" NOT NULL DEFAULT 'private',
    "on_home" BOOLEAN NOT NULL DEFAULT true,
    "home_from" TIMESTAMP(3),
    "home_until" TIMESTAMP(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_user_id" TEXT,
    "updated_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "church_pages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "church_pages_slug_key" ON "church_pages"("slug");
CREATE INDEX "church_pages_deleted_at_visibility_idx" ON "church_pages"("deleted_at", "visibility");
ALTER TABLE "church_pages" ADD CONSTRAINT "church_pages_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "church_pages" ADD CONSTRAINT "church_pages_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "page_view_days" (
    "day" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "page_view_days_pkey" PRIMARY KEY ("day", "key")
);
CREATE INDEX "page_view_days_key_idx" ON "page_view_days"("key");

CREATE TABLE "app_visit_days" (
    "day" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    CONSTRAINT "app_visit_days_pkey" PRIMARY KEY ("day", "user_id")
);
ALTER TABLE "app_visit_days" ADD CONSTRAINT "app_visit_days_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "church_pages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "page_view_days" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "app_visit_days" ENABLE ROW LEVEL SECURITY;
