-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "join_tag_id" TEXT,
ADD COLUMN     "notify_leaders_of_requests" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "welcome_message" TEXT,
ADD COLUMN     "welcome_on" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "person_tags" ADD COLUMN     "source_group_id" TEXT;

-- CreateIndex
CREATE INDEX "person_tags_source_group_id_idx" ON "person_tags"("source_group_id");

-- AddForeignKey
ALTER TABLE "person_tags" ADD CONSTRAINT "person_tags_source_group_id_fkey" FOREIGN KEY ("source_group_id") REFERENCES "groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "groups" ADD CONSTRAINT "groups_join_tag_id_fkey" FOREIGN KEY ("join_tag_id") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

