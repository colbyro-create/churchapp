-- Weekly staff email (docs/07 § 102): one row per week it went out, so the
-- daily job sends it once. Additive.
CREATE TABLE "staff_digests" (
    "id" TEXT NOT NULL,
    "week_key" TEXT NOT NULL,
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_digests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "staff_digests_week_key_key" ON "staff_digests"("week_key");

ALTER TABLE "staff_digests" ENABLE ROW LEVEL SECURITY;
