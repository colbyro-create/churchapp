-- CreateEnum
CREATE TYPE "ServeRequestStatus" AS ENUM ('pending', 'approved', 'declined', 'withdrawn');

-- AlterTable
ALTER TABLE "ministries" ADD COLUMN     "accepts_requests" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "serve_requests" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "ministry_id" TEXT NOT NULL,
    "team_position_id" TEXT NOT NULL,
    "note" TEXT,
    "status" "ServeRequestStatus" NOT NULL DEFAULT 'pending',
    "decided_by_user_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "serve_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "serve_requests_status_created_at_idx" ON "serve_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "serve_requests_person_id_idx" ON "serve_requests"("person_id");

-- CreateIndex
CREATE INDEX "serve_requests_team_position_id_idx" ON "serve_requests"("team_position_id");

-- AddForeignKey
ALTER TABLE "serve_requests" ADD CONSTRAINT "serve_requests_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "serve_requests" ADD CONSTRAINT "serve_requests_ministry_id_fkey" FOREIGN KEY ("ministry_id") REFERENCES "ministries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "serve_requests" ADD CONSTRAINT "serve_requests_team_position_id_fkey" FOREIGN KEY ("team_position_id") REFERENCES "team_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security (docs/07 § 8).
ALTER TABLE "serve_requests" ENABLE ROW LEVEL SECURITY;
