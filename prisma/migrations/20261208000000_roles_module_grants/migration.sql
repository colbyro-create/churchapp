-- Heart City Step 3 (docs/07 § 3.4): new roles + per-module access grants.
-- Additive only: new enum values, two new enums, one new table.
-- (Postgres 12+ allows several ADD VALUEs in one migration; Supabase is 15+.)

ALTER TYPE "Role" ADD VALUE 'staff';
ALTER TYPE "Role" ADD VALUE 'leader';
ALTER TYPE "Role" ADD VALUE 'volunteer';

CREATE TYPE "AppModule" AS ENUM ('people', 'services', 'calendar', 'registrations');
CREATE TYPE "GrantLevel" AS ENUM ('view', 'edit', 'manage');

CREATE TABLE "module_grants" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "module" "AppModule" NOT NULL,
    "level" "GrantLevel" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "module_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "module_grants_user_id_module_key" ON "module_grants"("user_id", "module");

ALTER TABLE "module_grants" ADD CONSTRAINT "module_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Every table has RLS on with no policies (docs/07 § 3.3).
ALTER TABLE "module_grants" ENABLE ROW LEVEL SECURITY;
