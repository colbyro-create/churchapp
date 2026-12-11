-- CreateTable
CREATE TABLE "service_type_teams" (
    "service_type_id" TEXT NOT NULL,
    "ministry_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_type_teams_pkey" PRIMARY KEY ("service_type_id","ministry_id")
);

-- CreateTable
CREATE TABLE "serving_preferences" (
    "person_id" TEXT NOT NULL,
    "max_per_month" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "serving_preferences_pkey" PRIMARY KEY ("person_id")
);

-- CreateIndex
CREATE INDEX "service_type_teams_ministry_id_idx" ON "service_type_teams"("ministry_id");

-- AddForeignKey
ALTER TABLE "service_type_teams" ADD CONSTRAINT "service_type_teams_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_type_teams" ADD CONSTRAINT "service_type_teams_ministry_id_fkey" FOREIGN KEY ("ministry_id") REFERENCES "ministries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "serving_preferences" ADD CONSTRAINT "serving_preferences_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security (docs/07 § 8): the app connects as the owner; no policies = no access for anon/authenticated.
ALTER TABLE "service_type_teams" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "serving_preferences" ENABLE ROW LEVEL SECURITY;
