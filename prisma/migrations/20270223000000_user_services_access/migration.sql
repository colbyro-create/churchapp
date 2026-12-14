-- Hand-set Services access per account (docs/07 § 96). Additive.
CREATE TYPE "services_access" AS ENUM ('auto', 'none', 'member', 'full');
ALTER TABLE "users" ADD COLUMN "services_access" "services_access" NOT NULL DEFAULT 'auto';
