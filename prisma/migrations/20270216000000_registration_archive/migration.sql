-- Archive a registration (docs/07 § 80). Additive.
ALTER TABLE "registrations" ADD COLUMN "archived_at" TIMESTAMP(3);
