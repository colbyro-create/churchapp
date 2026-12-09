-- CreateEnum
CREATE TYPE "RegistrationMode" AS ENUM ('person', 'family');

-- CreateEnum
CREATE TYPE "RegistrantStatus" AS ENUM ('confirmed', 'waitlisted', 'cancelled');

-- CreateEnum
CREATE TYPE "QuestionKind" AS ENUM ('text', 'choice', 'yesno');

-- CreateTable
CREATE TABLE "registrations" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "capacity" INTEGER,
    "waitlist_enabled" BOOLEAN NOT NULL DEFAULT true,
    "opens_at" TIMESTAMP(3),
    "closes_at" TIMESTAMP(3),
    "mode" "RegistrationMode" NOT NULL DEFAULT 'person',
    "cost_cents" INTEGER,
    "instructions" TEXT,
    "is_closed" BOOLEAN NOT NULL DEFAULT false,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_questions" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "QuestionKind" NOT NULL DEFAULT 'text',
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "required" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registrants" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "household_id" TEXT,
    "group_id" TEXT NOT NULL,
    "status" "RegistrantStatus" NOT NULL,
    "queued_at" TIMESTAMP(3),
    "signed_up_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "cancelled_at" TIMESTAMP(3),

    CONSTRAINT "registrants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_answers" (
    "registrant_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_answers_pkey" PRIMARY KEY ("registrant_id","question_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "registrations_event_id_key" ON "registrations"("event_id");

-- CreateIndex
CREATE INDEX "registrations_deleted_at_idx" ON "registrations"("deleted_at");

-- CreateIndex
CREATE INDEX "registration_questions_registration_id_sort_order_idx" ON "registration_questions"("registration_id", "sort_order");

-- CreateIndex
CREATE INDEX "registrants_registration_id_status_queued_at_idx" ON "registrants"("registration_id", "status", "queued_at");

-- CreateIndex
CREATE INDEX "registrants_person_id_idx" ON "registrants"("person_id");

-- CreateIndex
CREATE INDEX "registrants_group_id_idx" ON "registrants"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "registrants_registration_id_person_id_key" ON "registrants"("registration_id", "person_id");

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_questions" ADD CONSTRAINT "registration_questions_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrants" ADD CONSTRAINT "registrants_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrants" ADD CONSTRAINT "registrants_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrants" ADD CONSTRAINT "registrants_signed_up_by_user_id_fkey" FOREIGN KEY ("signed_up_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_answers" ADD CONSTRAINT "registration_answers_registrant_id_fkey" FOREIGN KEY ("registrant_id") REFERENCES "registrants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_answers" ADD CONSTRAINT "registration_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "registration_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "registrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registrants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_answers" ENABLE ROW LEVEL SECURITY;
