-- Permissions set on a profile before the person has an account (docs/07 § 137).
-- Additive: the area levels to give when the invite is accepted.
ALTER TABLE "invites" ADD COLUMN "grants" JSONB;
