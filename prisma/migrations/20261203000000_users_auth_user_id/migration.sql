-- Step 1 (Supabase Auth): link each local user row to its Supabase Auth user.
-- Additive only: a new nullable column + unique index. Roles stay local.
ALTER TABLE "users" ADD COLUMN "auth_user_id" TEXT;

CREATE UNIQUE INDEX "users_auth_user_id_key" ON "users"("auth_user_id");

-- Belt and braces: RLS is already on for every table (20261201000000), and
-- adding a column doesn't change that, but re-assert it for this table.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
