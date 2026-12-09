-- AlterTable
ALTER TABLE "people" ADD COLUMN     "address_line1" TEXT,
ADD COLUMN     "address_line2" TEXT,
ADD COLUMN     "anniversary" DATE,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "join_date" DATE,
ADD COLUMN     "membership_status_id" TEXT,
ADD COLUMN     "middle_name" TEXT,
ADD COLUMN     "nickname" TEXT,
ADD COLUMN     "postal_code" TEXT,
ADD COLUMN     "state" TEXT;

-- CreateTable
CREATE TABLE "membership_statuses" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "membership_statuses_name_key" ON "membership_statuses"("name");

-- CreateIndex
CREATE INDEX "people_membership_status_id_idx" ON "people"("membership_status_id");

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_membership_status_id_fkey" FOREIGN KEY ("membership_status_id") REFERENCES "membership_statuses"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Every table has RLS on with no policies (docs/07 § 3.3).
ALTER TABLE "membership_statuses" ENABLE ROW LEVEL SECURITY;
