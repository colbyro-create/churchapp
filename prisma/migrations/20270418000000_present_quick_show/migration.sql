-- Heart City Present quick show (docs/07 § 129): the name of the always-there
-- on-the-fly presentation. Additive; present_settings already has RLS on.
ALTER TABLE "present_settings" ADD COLUMN "quick_title" TEXT;
