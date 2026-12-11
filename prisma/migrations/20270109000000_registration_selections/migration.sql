-- Registrations part 1 (docs/07 § 56): selection types, sign-up submissions
-- (#number + contact + once-per-sign-up answers), question scope, confirmation
-- message, price snapshot. Additive; existing sign-ups are backfilled.

-- CreateEnum
CREATE TYPE "QuestionScope" AS ENUM ('attendee', 'registration');

-- AlterTable
ALTER TABLE "registrants" ADD COLUMN     "price_cents" INTEGER,
ADD COLUMN     "selection_type_id" TEXT,
ADD COLUMN     "submission_id" TEXT;

-- AlterTable
ALTER TABLE "registration_questions" ADD COLUMN     "scope" "QuestionScope" NOT NULL DEFAULT 'attendee';

-- AlterTable
ALTER TABLE "registrations" ADD COLUMN     "confirmation_message" TEXT;

-- CreateTable
CREATE TABLE "registration_selection_types" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price_cents" INTEGER,
    "capacity" INTEGER,
    "leaders_only" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "registration_selection_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_submissions" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "registration_id" TEXT NOT NULL,
    "contact_person_id" TEXT,
    "signed_up_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_submission_answers" (
    "submission_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registration_submission_answers_pkey" PRIMARY KEY ("submission_id","question_id")
);

-- CreateIndex
CREATE INDEX "registration_selection_types_registration_id_sort_order_idx" ON "registration_selection_types"("registration_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "registration_submissions_number_key" ON "registration_submissions"("number");

-- CreateIndex
CREATE INDEX "registration_submissions_registration_id_created_at_idx" ON "registration_submissions"("registration_id", "created_at");

-- CreateIndex
CREATE INDEX "registration_submissions_contact_person_id_idx" ON "registration_submissions"("contact_person_id");

-- CreateIndex
CREATE INDEX "registrants_submission_id_idx" ON "registrants"("submission_id");

-- AddForeignKey
ALTER TABLE "registrants" ADD CONSTRAINT "registrants_selection_type_id_fkey" FOREIGN KEY ("selection_type_id") REFERENCES "registration_selection_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrants" ADD CONSTRAINT "registrants_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "registration_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_selection_types" ADD CONSTRAINT "registration_selection_types_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_submissions" ADD CONSTRAINT "registration_submissions_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_submissions" ADD CONSTRAINT "registration_submissions_contact_person_id_fkey" FOREIGN KEY ("contact_person_id") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_submissions" ADD CONSTRAINT "registration_submissions_signed_up_by_user_id_fkey" FOREIGN KEY ("signed_up_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_submission_answers" ADD CONSTRAINT "registration_submission_answers_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "registration_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_submission_answers" ADD CONSTRAINT "registration_submission_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "registration_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Sign-up numbers start at #1001.
ALTER SEQUENCE "registration_submissions_number_seq" START WITH 1001 RESTART WITH 1001;

-- Backfill: one submission per existing sign-up group, numbered oldest first.
INSERT INTO "registration_submissions" ("id", "registration_id", "contact_person_id", "signed_up_by_user_id", "created_at")
SELECT x."group_id", x."registration_id", x."contact", x."signed_up_by_user_id", x."created_at"
FROM (
  SELECT DISTINCT ON (g."group_id")
    g."group_id", g."registration_id", COALESCE(sp."id", g."person_id") AS "contact",
    g."signed_up_by_user_id", g."created_at"
  FROM "registrants" g
  LEFT JOIN "people" sp ON sp."user_id" = g."signed_up_by_user_id" AND sp."deleted_at" IS NULL
  ORDER BY g."group_id", g."created_at"
) x
ORDER BY x."created_at", x."group_id";

UPDATE "registrants" SET "submission_id" = "group_id";
UPDATE "registrants" rg SET "price_cents" = r."cost_cents"
FROM "registrations" r WHERE rg."registration_id" = r."id";

-- Row Level Security on every table (docs/07 § 8): the app connects as the owner.
ALTER TABLE "registration_selection_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_submission_answers" ENABLE ROW LEVEL SECURITY;
