-- CreateEnum
CREATE TYPE "SermonKind" AS ENUM ('message', 'livestream', 'short', 'duplicate');

-- CreateTable
CREATE TABLE "sermons" (
    "id" TEXT NOT NULL,
    "youtube_id" TEXT NOT NULL,
    "youtube_title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "published_at" TIMESTAMP(3) NOT NULL,
    "kind" "SermonKind" NOT NULL DEFAULT 'message',
    "title" TEXT,
    "series_id" TEXT,
    "series_locked" BOOLEAN NOT NULL DEFAULT false,
    "part" INTEGER,
    "speaker" TEXT,
    "passage" TEXT,
    "topics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sermons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sermon_progress" (
    "user_id" TEXT NOT NULL,
    "sermon_id" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "duration" INTEGER NOT NULL DEFAULT 0,
    "finished_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sermon_progress_pkey" PRIMARY KEY ("user_id","sermon_id")
);

-- CreateTable
CREATE TABLE "media_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "series_shown" INTEGER NOT NULL DEFAULT 4,
    "last_sync_at" TIMESTAMP(3),
    "last_sync_ok" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "media_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sermons_youtube_id_key" ON "sermons"("youtube_id");

-- CreateIndex
CREATE INDEX "sermons_kind_hidden_published_at_idx" ON "sermons"("kind", "hidden", "published_at");

-- CreateIndex
CREATE INDEX "sermons_series_id_idx" ON "sermons"("series_id");

-- CreateIndex
CREATE INDEX "sermon_progress_user_id_updated_at_idx" ON "sermon_progress"("user_id", "updated_at");

-- AddForeignKey
ALTER TABLE "sermons" ADD CONSTRAINT "sermons_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "sermon_series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sermon_progress" ADD CONSTRAINT "sermon_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sermon_progress" ADD CONSTRAINT "sermon_progress_sermon_id_fkey" FOREIGN KEY ("sermon_id") REFERENCES "sermons"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security (docs/07 § 8)
ALTER TABLE "sermons" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sermon_progress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "media_settings" ENABLE ROW LEVEL SECURITY;
