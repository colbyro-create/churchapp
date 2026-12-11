-- CreateEnum
CREATE TYPE "DiscountKind" AS ENUM ('amount', 'percent');

-- CreateEnum
CREATE TYPE "AdjustmentKind" AS ENUM ('discount', 'scholarship');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('payment', 'refund');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash', 'check', 'card', 'online', 'other');

-- AlterTable
ALTER TABLE "registration_submissions" ADD COLUMN     "scholarship_note" TEXT,
ADD COLUMN     "scholarship_requested" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "registrations" ADD COLUMN     "payment_instructions" TEXT,
ADD COLUMN     "scholarship_info" TEXT,
ADD COLUMN     "scholarships_enabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "registration_add_ons" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price_cents" INTEGER,
    "capacity" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "registration_add_ons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registrant_add_ons" (
    "registrant_id" TEXT NOT NULL,
    "add_on_id" TEXT NOT NULL,
    "price_cents" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registrant_add_ons_pkey" PRIMARY KEY ("registrant_id","add_on_id")
);

-- CreateTable
CREATE TABLE "registration_discounts" (
    "id" TEXT NOT NULL,
    "registration_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "kind" "DiscountKind" NOT NULL,
    "amount_cents" INTEGER,
    "percent" INTEGER,
    "max_uses" INTEGER,
    "expires_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "registration_discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_adjustments" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "kind" "AdjustmentKind" NOT NULL,
    "label" TEXT NOT NULL,
    "discount_id" TEXT,
    "amount_cents" INTEGER,
    "percent" INTEGER,
    "note" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMP(3),

    CONSTRAINT "registration_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registration_payments" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "kind" "PaymentKind" NOT NULL DEFAULT 'payment',
    "method" "PaymentMethod" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "received_on" DATE NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "recorded_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMP(3),
    "voided_by_user_id" TEXT,

    CONSTRAINT "registration_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "registration_add_ons_registration_id_sort_order_idx" ON "registration_add_ons"("registration_id", "sort_order");

-- CreateIndex
CREATE INDEX "registrant_add_ons_add_on_id_idx" ON "registrant_add_ons"("add_on_id");

-- CreateIndex
CREATE INDEX "registration_discounts_registration_id_idx" ON "registration_discounts"("registration_id");

-- CreateIndex
CREATE INDEX "registration_adjustments_submission_id_idx" ON "registration_adjustments"("submission_id");

-- CreateIndex
CREATE INDEX "registration_adjustments_discount_id_idx" ON "registration_adjustments"("discount_id");

-- CreateIndex
CREATE INDEX "registration_payments_submission_id_idx" ON "registration_payments"("submission_id");

-- AddForeignKey
ALTER TABLE "registration_add_ons" ADD CONSTRAINT "registration_add_ons_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrant_add_ons" ADD CONSTRAINT "registrant_add_ons_registrant_id_fkey" FOREIGN KEY ("registrant_id") REFERENCES "registrants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrant_add_ons" ADD CONSTRAINT "registrant_add_ons_add_on_id_fkey" FOREIGN KEY ("add_on_id") REFERENCES "registration_add_ons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_discounts" ADD CONSTRAINT "registration_discounts_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_adjustments" ADD CONSTRAINT "registration_adjustments_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "registration_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_adjustments" ADD CONSTRAINT "registration_adjustments_discount_id_fkey" FOREIGN KEY ("discount_id") REFERENCES "registration_discounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_adjustments" ADD CONSTRAINT "registration_adjustments_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_payments" ADD CONSTRAINT "registration_payments_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "registration_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_payments" ADD CONSTRAINT "registration_payments_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registration_payments" ADD CONSTRAINT "registration_payments_voided_by_user_id_fkey" FOREIGN KEY ("voided_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8): the app connects as the
-- table owner; nothing is readable through Supabase's public API.
ALTER TABLE "registration_add_ons" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registrant_add_ons" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_discounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_adjustments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_payments" ENABLE ROW LEVEL SECURITY;
