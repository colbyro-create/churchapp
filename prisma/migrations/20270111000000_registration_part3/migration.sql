-- Registrations part 3 (docs/07 § 58): assignments, forms, reminders, check-in, automations, email everyone. Additive.
-- CreateEnum
CREATE TYPE "MessageAudience" AS ENUM ('confirmed', 'waitlisted', 'everyone');

-- AlterTable
ALTER TABLE "person_tags" ADD COLUMN     "source_registration_id" TEXT;

-- AlterTable
ALTER TABLE "registrants" ADD COLUMN     "checked_in_at" TIMESTAMP(3),
ADD COLUMN     "checked_in_by_user_id" TEXT;

-- AlterTable
ALTER TABLE "registrations" ADD COLUMN     "alert_emails" TEXT,
ADD COLUMN     "confirm_tag_id" TEXT;

-- CreateTable
CREATE TABLE "registration_assignment_types" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "visible_to_attendees" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_assignment_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_assignment_options" (
    "id" TEXT NOT NULL,
    "type_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_assignment_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registrant_assignments" (
    "registrant_id" TEXT NOT NULL,
    "type_id" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registrant_assignments_pkey" PRIMARY KEY ("registrant_id","type_id")
);

-- CreateTable
CREATE TABLE "registration_agreements" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "registration_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_agreement_signatures" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "agreement_id" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "signed_name" TEXT NOT NULL,
    "signed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_agreement_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_reminders" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "days_before" INTEGER NOT NULL,
    "message" TEXT,
    "sent_at" TIMESTAMP(3),
    "sent_count" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_messages" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "audience" "MessageAudience" NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "recipient_count" INTEGER NOT NULL,
    "sent_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "registration_assignment_types_registration_id_idx" ON "registration_assignment_types"("registration_id");

-- CreateIndex
CREATE INDEX "registration_assignment_options_type_id_idx" ON "registration_assignment_options"("type_id");

-- CreateIndex
CREATE INDEX "registrant_assignments_option_id_idx" ON "registrant_assignments"("option_id");

-- CreateIndex
CREATE INDEX "registration_agreements_registration_id_idx" ON "registration_agreements"("registration_id");

-- CreateIndex
CREATE INDEX "registration_agreement_signatures_submission_id_idx" ON "registration_agreement_signatures"("submission_id");

-- CreateIndex
CREATE INDEX "registration_agreement_signatures_agreement_id_idx" ON "registration_agreement_signatures"("agreement_id");

-- CreateIndex
CREATE INDEX "registration_reminders_registration_id_idx" ON "registration_reminders"("registration_id");

-- CreateIndex
CREATE INDEX "registration_reminders_sent_at_idx" ON "registration_reminders"("sent_at");

-- CreateIndex
CREATE INDEX "registration_messages_registration_id_created_at_idx" ON "registration_messages"("registration_id", "created_at");

-- CreateIndex
CREATE INDEX "person_tags_source_registration_id_idx" ON "person_tags"("source_registration_id");

-- AddForeignKey
ALTER TABLE "person_tags" ADD CONSTRAINT "person_tags_source_registration_id_fkey" FOREIGN KEY ("source_registration_id") REFERENCES "registrations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_confirm_tag_id_fkey" FOREIGN KEY ("confirm_tag_id") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrants" ADD CONSTRAINT "registrants_checked_in_by_user_id_fkey" FOREIGN KEY ("checked_in_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_assignment_types" ADD CONSTRAINT "registration_assignment_types_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_assignment_options" ADD CONSTRAINT "registration_assignment_options_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "registration_assignment_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrant_assignments" ADD CONSTRAINT "registrant_assignments_registrant_id_fkey" FOREIGN KEY ("registrant_id") REFERENCES "registrants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrant_assignments" ADD CONSTRAINT "registrant_assignments_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "registration_assignment_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrant_assignments" ADD CONSTRAINT "registrant_assignments_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "registration_assignment_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_agreements" ADD CONSTRAINT "registration_agreements_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_agreement_signatures" ADD CONSTRAINT "registration_agreement_signatures_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "registration_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_agreement_signatures" ADD CONSTRAINT "registration_agreement_signatures_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "registration_agreements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_reminders" ADD CONSTRAINT "registration_reminders_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_messages" ADD CONSTRAINT "registration_messages_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_messages" ADD CONSTRAINT "registration_messages_sent_by_user_id_fkey" FOREIGN KEY ("sent_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row Level Security on every new table (the app connects as the owner role).
ALTER TABLE "registration_assignment_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_assignment_options" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registrant_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_agreements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_agreement_signatures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_messages" ENABLE ROW LEVEL SECURITY;
