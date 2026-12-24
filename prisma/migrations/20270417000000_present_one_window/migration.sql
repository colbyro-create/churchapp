-- Heart City Present one-window operator (docs/07 § 128): auto-advance per
-- item. Additive only; present_items already has RLS on.
ALTER TABLE "present_items" ADD COLUMN "advance_seconds" INTEGER;
