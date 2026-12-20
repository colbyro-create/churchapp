-- docs/07 § 114: more question types, age/grade limits, approval, tickets.
-- Additive only.
ALTER TYPE "QuestionKind" ADD VALUE IF NOT EXISTS 'checkboxes';
ALTER TYPE "QuestionKind" ADD VALUE IF NOT EXISTS 'long_text';
ALTER TYPE "QuestionKind" ADD VALUE IF NOT EXISTS 'number';
ALTER TYPE "QuestionKind" ADD VALUE IF NOT EXISTS 'date';
ALTER TYPE "QuestionKind" ADD VALUE IF NOT EXISTS 'phone';
ALTER TYPE "QuestionKind" ADD VALUE IF NOT EXISTS 'email';
ALTER TYPE "QuestionKind" ADD VALUE IF NOT EXISTS 'address';

ALTER TABLE "registrations"
  ADD COLUMN "requires_approval" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "registration_selection_types"
  ADD COLUMN "min_age" INTEGER,
  ADD COLUMN "max_age" INTEGER,
  ADD COLUMN "min_grade" INTEGER,
  ADD COLUMN "max_grade" INTEGER;

ALTER TABLE "registration_submissions"
  ADD COLUMN "awaiting_approval_since" TIMESTAMP(3),
  ADD COLUMN "approved_at" TIMESTAMP(3),
  ADD COLUMN "declined_at" TIMESTAMP(3),
  ADD COLUMN "approved_by_user_id" TEXT,
  ADD COLUMN "ticket_code" TEXT;
CREATE UNIQUE INDEX "registration_submissions_ticket_code_key" ON "registration_submissions"("ticket_code");
