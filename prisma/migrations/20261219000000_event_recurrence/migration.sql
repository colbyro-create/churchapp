-- AlterTable
ALTER TABLE "events" ADD COLUMN     "original_starts_at" TIMESTAMP(3),
ADD COLUMN     "recurrence_parent_id" TEXT,
ADD COLUMN     "recurrence_rule" TEXT;

-- CreateIndex
CREATE INDEX "events_recurrence_parent_id_starts_at_idx" ON "events"("recurrence_parent_id", "starts_at");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_recurrence_parent_id_fkey" FOREIGN KEY ("recurrence_parent_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

