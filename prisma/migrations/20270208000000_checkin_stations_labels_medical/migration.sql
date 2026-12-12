-- Kids check-in stations, label settings, allergy/medical notes (docs/07 § 73).
-- CreateTable
CREATE TABLE "checkin_stations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "checkin_event_id" TEXT,
    "print_mode" TEXT NOT NULL DEFAULT 'airprint',
    "label_stock" TEXT NOT NULL DEFAULT 'brother_62x100',
    "last_used_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checkin_stations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkin_labels" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "show_last_name" BOOLEAN NOT NULL DEFAULT true,
    "show_room" BOOLEAN NOT NULL DEFAULT true,
    "show_event" BOOLEAN NOT NULL DEFAULT true,
    "show_date" BOOLEAN NOT NULL DEFAULT true,
    "show_allergies" BOOLEAN NOT NULL DEFAULT true,
    "message" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checkin_labels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "person_medical" (
    "person_id" TEXT NOT NULL,
    "allergies" TEXT,
    "medical_notes" TEXT,
    "updated_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "person_medical_pkey" PRIMARY KEY ("person_id")
);

-- CreateIndex
CREATE INDEX "checkin_stations_is_active_name_idx" ON "checkin_stations"("is_active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "checkin_labels_kind_key" ON "checkin_labels"("kind");

-- AddForeignKey
ALTER TABLE "checkin_stations" ADD CONSTRAINT "checkin_stations_checkin_event_id_fkey" FOREIGN KEY ("checkin_event_id") REFERENCES "checkin_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_medical" ADD CONSTRAINT "person_medical_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security on every table (server-only access through Prisma).
ALTER TABLE "checkin_stations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "checkin_labels" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "person_medical" ENABLE ROW LEVEL SECURITY;
