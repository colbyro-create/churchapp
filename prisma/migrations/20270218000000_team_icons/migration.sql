-- Team icons and colours for the members app Serving page (docs/07 § 88).
ALTER TABLE "ministries" ADD COLUMN "icon" TEXT;
ALTER TABLE "ministries" ADD COLUMN "color" TEXT;
ALTER TABLE "ministries" ADD COLUMN "icon_image_key" TEXT;
