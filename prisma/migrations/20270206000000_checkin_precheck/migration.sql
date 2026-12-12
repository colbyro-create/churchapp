-- docs/07 § 70: parents pre-check kids from the members app.
-- AlterTable
ALTER TABLE "checkins" ADD COLUMN     "pending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "prechecked_at" TIMESTAMP(3),
ADD COLUMN     "prechecked_by_user_id" TEXT;

-- AddForeignKey
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_prechecked_by_user_id_fkey" FOREIGN KEY ("prechecked_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

