/**
 * Applies all pending Drizzle migrations from ./migrations.
 *
 * Uses drizzle-orm's runtime migrator (no drizzle-kit needed), tracking state in
 * the same drizzle.__drizzle_migrations table that `drizzle-kit migrate` uses, so
 * the two are interchangeable on an existing database.
 *
 * Env:
 *   MIGRATION_DATABASE_URL  connection with DDL rights (e.g. doadmin); falls back to DATABASE_URL
 *   APP_DB_USER             optional role the app connects as (e.g. ttue_app); if set, it is
 *                           granted access to all tables and sequences in `public` afterwards
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { join } from "path";

const databaseUrl =
  process.env.MIGRATION_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@localhost:5432/ttue_dev";
const appDbUser = process.env.APP_DB_USER;

const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });

async function runMigrations() {
  try {
    console.log("Running pending migrations...");
    await migrate(drizzle(sql), { migrationsFolder: join(import.meta.dir, "migrations") });
    console.log("✅ Migrations up to date");

    if (appDbUser) {
      console.log(`Granting table and sequence access to ${appDbUser}...`);
      await sql`GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public TO ${sql(appDbUser)}`;
      await sql`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${sql(appDbUser)}`;
      console.log("✅ Grants applied");
    }

    await sql.end();
    process.exit(0);
  } catch (error) {
    console.error("❌ Migration failed:", error);
    await sql.end();
    process.exit(1);
  }
}

runMigrations();
