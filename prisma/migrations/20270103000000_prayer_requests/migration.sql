-- CreateTable
CREATE TABLE "prayer_requests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "person_id" TEXT,
    "body" TEXT NOT NULL,
    "wants_contact" BOOLEAN NOT NULL DEFAULT false,
    "prayed_at" TIMESTAMP(3),
    "prayed_by_id" TEXT,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prayer_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "prayer_requests_user_id_idx" ON "prayer_requests"("user_id");

-- CreateIndex
CREATE INDEX "prayer_requests_person_id_idx" ON "prayer_requests"("person_id");

-- CreateIndex
CREATE INDEX "prayer_requests_archived_at_created_at_idx" ON "prayer_requests"("archived_at", "created_at");

-- AddForeignKey
ALTER TABLE "prayer_requests" ADD CONSTRAINT "prayer_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prayer_requests" ADD CONSTRAINT "prayer_requests_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "prayer_requests" ENABLE ROW LEVEL SECURITY;
