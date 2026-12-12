-- AlterTable
ALTER TABLE "service_plans" ADD COLUMN     "series_id" TEXT,
ADD COLUMN     "topic" TEXT;

-- CreateTable
CREATE TABLE "sermon_series" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "image_key" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sermon_series_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sermon_series_is_active_idx" ON "sermon_series"("is_active");

-- CreateIndex
CREATE INDEX "service_plans_series_id_idx" ON "service_plans"("series_id");

-- AddForeignKey
ALTER TABLE "service_plans" ADD CONSTRAINT "service_plans_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "sermon_series"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row Level Security (docs/07 § 8).
ALTER TABLE "sermon_series" ENABLE ROW LEVEL SECURITY;
