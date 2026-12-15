-- First-time welcome in the members app (docs/07 § 104): when the person
-- finished or skipped it. Additive.
ALTER TABLE "users" ADD COLUMN "welcomed_at" TIMESTAMP(3);
