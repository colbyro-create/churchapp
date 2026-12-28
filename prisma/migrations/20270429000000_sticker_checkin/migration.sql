-- Sticker check-in (docs/07 § 138). Additive.
-- How kids check in for this event: "printer" (desk prints tags, the default)
-- or "stickers" (pre-printed numbered stickers; parents scan with their phone).
ALTER TABLE "checkin_events" ADD COLUMN "checkin_style" TEXT NOT NULL DEFAULT 'printer';
-- The pre-printed sticker number on this child (also their pick-up code).
ALTER TABLE "checkins" ADD COLUMN "sticker_code" TEXT;
CREATE INDEX "checkins_session_id_sticker_code_idx" ON "checkins"("session_id", "sticker_code");
