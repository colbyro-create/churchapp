-- Row Level Security on every table in the public schema (docs/07 § 3.3).
--
-- Model: the browser never talks to Postgres. All reads and writes go through
-- our server code (Prisma), where requirePermission() runs. Prisma connects as
-- the table owner, which bypasses RLS, so enabling RLS here changes nothing
-- for the app — it only shuts out Supabase's public `anon` / `authenticated`
-- roles. There are deliberately NO policies for those roles: deny everything.
--
-- Additive and idempotent. Future migrations that create tables must add
-- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` — the rls integration test
-- fails the suite if any public table is missing it.

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
  END LOOP;
END
$$;

-- Belt and braces on Supabase: strip any table/sequence privileges the public
-- API roles were granted, now and for future objects. These roles don't exist
-- in local Docker Postgres, so each step is guarded.
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
    END IF;
  END LOOP;
END
$$;
