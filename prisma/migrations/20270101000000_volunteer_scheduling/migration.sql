-- AlterTable
ALTER TABLE "service_plan_assignments" ADD COLUMN     "reminder_sent_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "position_volunteers" (
    "id" TEXT NOT NULL,
    "team_position_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "position_volunteers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blockouts" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blockouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "position_volunteers_person_id_idx" ON "position_volunteers"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "position_volunteers_team_position_id_person_id_key" ON "position_volunteers"("team_position_id", "person_id");

-- CreateIndex
CREATE INDEX "blockouts_person_id_idx" ON "blockouts"("person_id");

-- CreateIndex
CREATE INDEX "blockouts_ends_on_idx" ON "blockouts"("ends_on");

-- AddForeignKey
ALTER TABLE "position_volunteers" ADD CONSTRAINT "position_volunteers_team_position_id_fkey" FOREIGN KEY ("team_position_id") REFERENCES "team_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "position_volunteers" ADD CONSTRAINT "position_volunteers_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blockouts" ADD CONSTRAINT "blockouts_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "position_volunteers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "blockouts" ENABLE ROW LEVEL SECURITY;
