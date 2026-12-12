-- docs/07 § 69: kids check-in (rooms, check-ins, security codes).
-- AlterTable
ALTER TABLE "headcounts" ADD COLUMN     "from_checkins" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "checkin_rooms" (
    "id" TEXT NOT NULL,
    "checkin_event_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "min_months" INTEGER,
    "max_months" INTEGER,
    "min_grade" INTEGER,
    "max_grade" INTEGER,
    "category_id" TEXT,
    "capacity" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checkin_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkins" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "room_id" TEXT,
    "household_id" TEXT,
    "security_code" TEXT NOT NULL,
    "checked_in_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checked_in_by_user_id" TEXT,
    "checked_out_at" TIMESTAMP(3),
    "checked_out_by_user_id" TEXT,

    CONSTRAINT "checkins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "checkin_rooms_checkin_event_id_sort_order_idx" ON "checkin_rooms"("checkin_event_id", "sort_order");

-- CreateIndex
CREATE INDEX "checkin_rooms_category_id_idx" ON "checkin_rooms"("category_id");

-- CreateIndex
CREATE INDEX "checkins_session_id_security_code_idx" ON "checkins"("session_id", "security_code");

-- CreateIndex
CREATE INDEX "checkins_person_id_idx" ON "checkins"("person_id");

-- CreateIndex
CREATE INDEX "checkins_room_id_idx" ON "checkins"("room_id");

-- CreateIndex
CREATE UNIQUE INDEX "checkins_session_id_person_id_key" ON "checkins"("session_id", "person_id");

-- AddForeignKey
ALTER TABLE "checkin_rooms" ADD CONSTRAINT "checkin_rooms_checkin_event_id_fkey" FOREIGN KEY ("checkin_event_id") REFERENCES "checkin_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkin_rooms" ADD CONSTRAINT "checkin_rooms_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "attendance_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "checkin_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "checkin_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_checked_in_by_user_id_fkey" FOREIGN KEY ("checked_in_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_checked_out_by_user_id_fkey" FOREIGN KEY ("checked_out_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row Level Security on every new table (docs/07 § 8).
ALTER TABLE "checkin_rooms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "checkins" ENABLE ROW LEVEL SECURITY;
