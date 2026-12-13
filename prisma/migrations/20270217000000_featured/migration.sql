-- Featured events and registrations on the members app Home (docs/07 § 85).
ALTER TABLE "events" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "registrations" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;
