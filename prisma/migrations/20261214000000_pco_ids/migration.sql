-- AlterTable
ALTER TABLE "households" ADD COLUMN     "pco_id" TEXT;

-- AlterTable
ALTER TABLE "people" ADD COLUMN     "pco_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "households_pco_id_key" ON "households"("pco_id");

-- CreateIndex
CREATE UNIQUE INDEX "people_pco_id_key" ON "people"("pco_id");

