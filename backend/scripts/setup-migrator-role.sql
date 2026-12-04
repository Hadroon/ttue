-- One-time setup: make ttue_migrator the owner of the schema objects so that
-- migrations no longer need doadmin, and so that ttue_app automatically gets
-- access to every table/sequence ttue_migrator creates in the future.
--
-- Prerequisites:
--   1. Create the user ttue_migrator in DigitalOcean
--      (Databases -> earth-forum-db -> Users & Databases -> Add user).
--   2. Run this file as doadmin against database ttue:
--        psql "postgresql://doadmin:<password>@<host>:25060/ttue?sslmode=require" -f scripts/setup-migrator-role.sql
--
-- Safe to re-run.

\set ON_ERROR_STOP on

BEGIN;

-- doadmin must be a member of ttue_migrator to hand objects over to it
-- and to set default privileges on its behalf.
GRANT ttue_migrator TO doadmin;

-- Allow connecting and creating objects (PG15+ no longer grants CREATE on public by default).
-- CREATE on the database is needed because drizzle runs CREATE SCHEMA IF NOT EXISTS on every run.
GRANT CONNECT, CREATE ON DATABASE ttue TO ttue_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO ttue_migrator;

-- Drizzle's migration tracking schema (created by the first drizzle migration run).
CREATE SCHEMA IF NOT EXISTS drizzle;
ALTER SCHEMA drizzle OWNER TO ttue_migrator;

-- Transfer ownership of all tables in public and drizzle.
-- Indexes and serial/identity sequences follow their table automatically.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename FROM pg_tables
    WHERE schemaname IN ('public', 'drizzle') AND tableowner <> 'ttue_migrator'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I OWNER TO ttue_migrator', r.schemaname, r.tablename);
  END LOOP;

  -- Standalone sequences (not owned by a column), if any.
  FOR r IN
    SELECT n.nspname AS schemaname, c.relname AS seqname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'S'
      AND n.nspname IN ('public', 'drizzle')
      AND pg_get_userbyid(c.relowner) <> 'ttue_migrator'
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.objid = c.oid AND d.classid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
      )
  LOOP
    EXECUTE format('ALTER SEQUENCE %I.%I OWNER TO ttue_migrator', r.schemaname, r.seqname);
  END LOOP;
END $$;

-- The app keeps its current access to existing objects...
GRANT USAGE ON SCHEMA public TO ttue_app;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public TO ttue_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ttue_app;

-- ...and automatically gets access to anything ttue_migrator creates from now on.
ALTER DEFAULT PRIVILEGES FOR ROLE ttue_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES TO ttue_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ttue_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ttue_app;

COMMIT;

-- Verify: every row should show ttue_migrator.
SELECT schemaname, tablename, tableowner FROM pg_tables
WHERE schemaname IN ('public', 'drizzle') ORDER BY 1, 2;
