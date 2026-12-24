-- docs/07 § 132: named screens + screen setups, and Show-mode buttons.
ALTER TABLE "present_settings" ADD COLUMN "screens" JSONB;
ALTER TABLE "present_settings" ADD COLUMN "macros" JSONB;
