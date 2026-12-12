-- CreateEnum
CREATE TYPE "WorkflowStepKind" AS ENUM ('task', 'email');

-- CreateEnum
CREATE TYPE "WorkflowCardStatus" AS ENUM ('active', 'completed', 'removed');

-- CreateEnum
CREATE TYPE "WorkflowActivityKind" AS ENUM ('added', 'step_done', 'moved', 'assigned', 'email_sent', 'email_skipped', 'note', 'completed', 'removed', 'restored');

-- AlterTable
ALTER TABLE "forms" ADD COLUMN     "workflow_id" TEXT;

-- CreateTable
CREATE TABLE "workflows" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "default_assignee_user_id" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_steps" (
    "id" TEXT NOT NULL,
    "workflow_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "kind" "WorkflowStepKind" NOT NULL DEFAULT 'task',
    "due_after_days" INTEGER NOT NULL DEFAULT 0,
    "assignee_user_id" TEXT,
    "email_subject" TEXT,
    "email_body" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_cards" (
    "id" TEXT NOT NULL,
    "workflow_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "step_id" TEXT,
    "assignee_user_id" TEXT,
    "status" "WorkflowCardStatus" NOT NULL DEFAULT 'active',
    "step_started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMP(3),
    "added_by_user_id" TEXT,
    "source_form_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_activities" (
    "id" TEXT NOT NULL,
    "card_id" TEXT NOT NULL,
    "kind" "WorkflowActivityKind" NOT NULL,
    "step_name" TEXT,
    "user_id" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workflows_deleted_at_idx" ON "workflows"("deleted_at");

-- CreateIndex
CREATE INDEX "workflow_steps_workflow_id_position_idx" ON "workflow_steps"("workflow_id", "position");

-- CreateIndex
CREATE INDEX "workflow_cards_workflow_id_status_idx" ON "workflow_cards"("workflow_id", "status");

-- CreateIndex
CREATE INDEX "workflow_cards_person_id_idx" ON "workflow_cards"("person_id");

-- CreateIndex
CREATE INDEX "workflow_cards_assignee_user_id_status_idx" ON "workflow_cards"("assignee_user_id", "status");

-- CreateIndex
CREATE INDEX "workflow_cards_status_due_at_idx" ON "workflow_cards"("status", "due_at");

-- CreateIndex
CREATE INDEX "workflow_activities_card_id_created_at_idx" ON "workflow_activities"("card_id", "created_at");

-- AddForeignKey
ALTER TABLE "forms" ADD CONSTRAINT "forms_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_cards" ADD CONSTRAINT "workflow_cards_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_cards" ADD CONSTRAINT "workflow_cards_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_cards" ADD CONSTRAINT "workflow_cards_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "workflow_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_activities" ADD CONSTRAINT "workflow_activities_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "workflow_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security (docs/07 § 8): on for every table; the app connects as the owner.
ALTER TABLE "workflows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflow_steps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflow_cards" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workflow_activities" ENABLE ROW LEVEL SECURITY;
