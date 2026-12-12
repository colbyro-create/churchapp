-- CreateEnum
CREATE TYPE "TeamReplyTo" AS ENUM ('schedulers', 'leaders');

-- CreateEnum
CREATE TYPE "TeamViewerAccess" AS ENUM ('full_plan', 'team_only');

-- AlterTable
ALTER TABLE "ministries" ADD COLUMN     "auto_confirm" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "gap_alert_days" INTEGER,
ADD COLUMN     "notify_on_accept" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reply_to" "TeamReplyTo" NOT NULL DEFAULT 'schedulers',
ADD COLUMN     "viewer_access" "TeamViewerAccess" NOT NULL DEFAULT 'full_plan';

-- CreateTable
CREATE TABLE "team_leaders" (
    "id" TEXT NOT NULL,
    "ministry_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_leaders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_gap_alerts" (
    "id" TEXT NOT NULL,
    "ministry_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_gap_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "team_leaders_person_id_idx" ON "team_leaders"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_leaders_ministry_id_person_id_key" ON "team_leaders"("ministry_id", "person_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_gap_alerts_ministry_id_plan_id_key" ON "team_gap_alerts"("ministry_id", "plan_id");

-- AddForeignKey
ALTER TABLE "team_leaders" ADD CONSTRAINT "team_leaders_ministry_id_fkey" FOREIGN KEY ("ministry_id") REFERENCES "ministries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_leaders" ADD CONSTRAINT "team_leaders_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_gap_alerts" ADD CONSTRAINT "team_gap_alerts_ministry_id_fkey" FOREIGN KEY ("ministry_id") REFERENCES "ministries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_gap_alerts" ADD CONSTRAINT "team_gap_alerts_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "service_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "team_leaders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "team_gap_alerts" ENABLE ROW LEVEL SECURITY;
