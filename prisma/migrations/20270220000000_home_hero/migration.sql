-- Members app Home: the Sunday card's background (docs/07 § 90). One row
-- ("main"): an optional photo and an optional short silent video, as
-- storage object keys (never URLs).
CREATE TABLE "home_hero" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "image_key" TEXT,
    "video_key" TEXT,
    "updated_by_user_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "home_hero_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "home_hero" ADD CONSTRAINT "home_hero_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "home_hero" ENABLE ROW LEVEL SECURITY;
