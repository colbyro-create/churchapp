-- docs/07 § 68: attendance — check-in events, headcount groups, sessions, headcounts, counter teams.
-- CreateEnum
CREATE TYPE "AttendanceGroup" AS ENUM ('adults', 'youth', 'kids', 'volunteers', 'other');


-- CreateTable
CREATE TABLE "checkin_events" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "service_type_id" TEXT,
    "calendar_event_id" TEXT,
    "default_time" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checkin_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_categories" (
    "id" TEXT NOT NULL,
    "checkin_event_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "age_group" "AttendanceGroup" NOT NULL DEFAULT 'adults',
    "color" INTEGER NOT NULL DEFAULT 1,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkin_sessions" (
    "id" TEXT NOT NULL,
    "checkin_event_id" TEXT NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "service_plan_id" TEXT,
    "event_id" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checkin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "headcounts" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "updated_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "headcounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkin_counter_teams" (
    "checkin_event_id" TEXT NOT NULL,
    "ministry_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checkin_counter_teams_pkey" PRIMARY KEY ("checkin_event_id","ministry_id")
);

-- CreateIndex
CREATE INDEX "checkin_events_archived_at_sort_order_idx" ON "checkin_events"("archived_at", "sort_order");

-- CreateIndex
CREATE INDEX "checkin_events_service_type_id_idx" ON "checkin_events"("service_type_id");

-- CreateIndex
CREATE INDEX "checkin_events_calendar_event_id_idx" ON "checkin_events"("calendar_event_id");

-- CreateIndex
CREATE INDEX "attendance_categories_checkin_event_id_sort_order_idx" ON "attendance_categories"("checkin_event_id", "sort_order");

-- CreateIndex
CREATE INDEX "checkin_sessions_starts_at_idx" ON "checkin_sessions"("starts_at");

-- CreateIndex
CREATE INDEX "checkin_sessions_service_plan_id_idx" ON "checkin_sessions"("service_plan_id");

-- CreateIndex
CREATE INDEX "checkin_sessions_event_id_idx" ON "checkin_sessions"("event_id");

-- CreateIndex
CREATE UNIQUE INDEX "checkin_sessions_checkin_event_id_starts_at_key" ON "checkin_sessions"("checkin_event_id", "starts_at");

-- CreateIndex
CREATE INDEX "headcounts_category_id_idx" ON "headcounts"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "headcounts_session_id_category_id_key" ON "headcounts"("session_id", "category_id");

-- CreateIndex
CREATE INDEX "checkin_counter_teams_ministry_id_idx" ON "checkin_counter_teams"("ministry_id");

-- AddForeignKey
ALTER TABLE "checkin_events" ADD CONSTRAINT "checkin_events_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_events" ADD CONSTRAINT "checkin_events_calendar_event_id_fkey" FOREIGN KEY ("calendar_event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_categories" ADD CONSTRAINT "attendance_categories_checkin_event_id_fkey" FOREIGN KEY ("checkin_event_id") REFERENCES "checkin_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_sessions" ADD CONSTRAINT "checkin_sessions_checkin_event_id_fkey" FOREIGN KEY ("checkin_event_id") REFERENCES "checkin_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_sessions" ADD CONSTRAINT "checkin_sessions_service_plan_id_fkey" FOREIGN KEY ("service_plan_id") REFERENCES "service_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_sessions" ADD CONSTRAINT "checkin_sessions_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "headcounts" ADD CONSTRAINT "headcounts_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "checkin_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "headcounts" ADD CONSTRAINT "headcounts_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "attendance_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "headcounts" ADD CONSTRAINT "headcounts_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_counter_teams" ADD CONSTRAINT "checkin_counter_teams_checkin_event_id_fkey" FOREIGN KEY ("checkin_event_id") REFERENCES "checkin_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_counter_teams" ADD CONSTRAINT "checkin_counter_teams_ministry_id_fkey" FOREIGN KEY ("ministry_id") REFERENCES "ministries"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security (docs/07 § 8): the app connects as the table owner.
ALTER TABLE "checkin_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendance_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "checkin_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "headcounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "checkin_counter_teams" ENABLE ROW LEVEL SECURITY;
