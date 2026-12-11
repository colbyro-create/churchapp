-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PlanItemType" ADD VALUE 'header';
ALTER TYPE "PlanItemType" ADD VALUE 'media';

-- DropIndex
DROP INDEX "service_plan_assignments_plan_id_team_position_id_key";

-- AlterTable
ALTER TABLE "service_plans" ADD COLUMN     "series_title" TEXT,
ADD COLUMN     "service_type_id" TEXT;

-- CreateTable
CREATE TABLE "service_types" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "default_time" TEXT,
    "default_length_minutes" INTEGER,
    "location" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_templates" (
    "id" TEXT NOT NULL,
    "service_type_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_template_items" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "order_index" INTEGER NOT NULL,
    "item_type" "PlanItemType" NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "duration_seconds" INTEGER,

    CONSTRAINT "plan_template_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_template_needs" (
    "template_id" TEXT NOT NULL,
    "team_position_id" TEXT NOT NULL,
    "needed" INTEGER NOT NULL,

    CONSTRAINT "plan_template_needs_pkey" PRIMARY KEY ("template_id","team_position_id")
);

-- CreateTable
CREATE TABLE "service_plan_needs" (
    "plan_id" TEXT NOT NULL,
    "team_position_id" TEXT NOT NULL,
    "needed" INTEGER NOT NULL,

    CONSTRAINT "service_plan_needs_pkey" PRIMARY KEY ("plan_id","team_position_id")
);

-- CreateIndex
CREATE INDEX "service_types_is_active_sort_order_idx" ON "service_types"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "plan_templates_service_type_id_idx" ON "plan_templates"("service_type_id");

-- CreateIndex
CREATE INDEX "plan_template_items_template_id_order_index_idx" ON "plan_template_items"("template_id", "order_index");

-- CreateIndex
CREATE INDEX "plan_template_needs_team_position_id_idx" ON "plan_template_needs"("team_position_id");

-- CreateIndex
CREATE INDEX "service_plan_needs_team_position_id_idx" ON "service_plan_needs"("team_position_id");

-- CreateIndex
CREATE INDEX "service_plan_assignments_plan_id_team_position_id_idx" ON "service_plan_assignments"("plan_id", "team_position_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_plan_assignments_plan_id_team_position_id_person_id_key" ON "service_plan_assignments"("plan_id", "team_position_id", "person_id");

-- CreateIndex
CREATE INDEX "service_plans_service_type_id_idx" ON "service_plans"("service_type_id");

-- AddForeignKey
ALTER TABLE "service_plans" ADD CONSTRAINT "service_plans_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_templates" ADD CONSTRAINT "plan_templates_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_template_items" ADD CONSTRAINT "plan_template_items_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "plan_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_template_needs" ADD CONSTRAINT "plan_template_needs_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "plan_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_template_needs" ADD CONSTRAINT "plan_template_needs_team_position_id_fkey" FOREIGN KEY ("team_position_id") REFERENCES "team_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_plan_needs" ADD CONSTRAINT "service_plan_needs_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "service_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_plan_needs" ADD CONSTRAINT "service_plan_needs_team_position_id_fkey" FOREIGN KEY ("team_position_id") REFERENCES "team_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security on every new table (docs/07 § 8).
ALTER TABLE "service_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "plan_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "plan_template_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "plan_template_needs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_plan_needs" ENABLE ROW LEVEL SECURITY;

-- Every church has Sunday Service; existing plans become Sunday Services.
INSERT INTO "service_types" ("id", "name", "default_time", "default_length_minutes", "sort_order", "updated_at")
VALUES ('service-type-sunday', 'Sunday Service', '10:00', 75, 0, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
UPDATE "service_plans" SET "service_type_id" = 'service-type-sunday' WHERE "service_type_id" IS NULL;
