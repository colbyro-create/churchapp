-- Forms v2 (docs/07 § 135): more question types, profile fields, workflow
-- questions and show-only-if conditions. Additive only.
ALTER TYPE "FormFieldType" ADD VALUE IF NOT EXISTS 'single_checkbox';
ALTER TYPE "FormFieldType" ADD VALUE IF NOT EXISTS 'dropdown';
ALTER TYPE "FormFieldType" ADD VALUE IF NOT EXISTS 'address';
ALTER TYPE "FormPersonField" ADD VALUE IF NOT EXISTS 'gender';
ALTER TYPE "FormPersonField" ADD VALUE IF NOT EXISTS 'marital_status';
ALTER TYPE "FormPersonField" ADD VALUE IF NOT EXISTS 'anniversary';
ALTER TYPE "FormPersonField" ADD VALUE IF NOT EXISTS 'address';
ALTER TABLE "form_fields" ADD COLUMN "workflow_map" JSONB;
ALTER TABLE "form_fields" ADD COLUMN "show_if" JSONB;
