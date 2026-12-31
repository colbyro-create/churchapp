-- Production → Lighting (docs/07 § 162): the church's lights and saved looks.
-- Additive; present_settings already has RLS on.
ALTER TABLE "present_settings" ADD COLUMN "lighting" JSONB;
