-- Home picture: which spot stays in view when the card crops it (docs/07 § 106).
ALTER TABLE "home_hero" ADD COLUMN "focus_x" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "home_hero" ADD COLUMN "focus_y" INTEGER NOT NULL DEFAULT 50;
