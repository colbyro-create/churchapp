-- Workflow automations (docs/07 § 124).
-- CreateEnum
CREATE TYPE "WorkflowTriggerKind" AS ENUM ('tag_added', 'group_joined', 'team_joined', 'first_checkin', 'new_profile');

-- AlterTable
ALTER TABLE "workflow_cards" ADD COLUMN     "source_trigger_id" TEXT;

-- CreateTable
CREATE TABLE "workflow_triggers" (
    "id" TEXT NOT NULL,
    "workflow_id" TEXT NOT NULL,
    "kind" "WorkflowTriggerKind" NOT NULL,
    "tag_id" TEXT,
    "group_id" TEXT,
    "ministry_id" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_triggers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workflow_triggers_kind_idx" ON "workflow_triggers"("kind");

-- CreateIndex
CREATE INDEX "workflow_triggers_workflow_id_idx" ON "workflow_triggers"("workflow_id");

-- AddForeignKey
ALTER TABLE "workflow_cards" ADD CONSTRAINT "workflow_cards_source_trigger_id_fkey" FOREIGN KEY ("source_trigger_id") REFERENCES "workflow_triggers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_triggers" ADD CONSTRAINT "workflow_triggers_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_triggers" ADD CONSTRAINT "workflow_triggers_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_triggers" ADD CONSTRAINT "workflow_triggers_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_triggers" ADD CONSTRAINT "workflow_triggers_ministry_id_fkey" FOREIGN KEY ("ministry_id") REFERENCES "ministries"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "workflow_triggers" ENABLE ROW LEVEL SECURITY;
