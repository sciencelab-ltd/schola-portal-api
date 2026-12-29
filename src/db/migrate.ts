import fs from "node:fs/promises";
import path from "node:path";
import type { Kysely } from "kysely";
import { FileMigrationProvider, Migrator } from "kysely/migration";
import { loadConfig } from "../core/config.ts";
import { logger } from "../core/logger.ts";
import { createDatabase, type Database } from "./database.ts";

function createMigrator(db: Kysely<Database>): Migrator {
  return new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(import.meta.dirname, "migrations"),
    }),
  });
}

/** Apply pending migrations in one transaction. Returns the names of those applied. */
export async function migrateToLatest(db: Kysely<Database>): Promise<string[]> {
  const { error, results = [] } = await createMigrator(db).migrateToLatest();
  if (error) throw error;
  return results.map((result) => result.migrationName);
}

/** Older code may run on a newer database, so an image can be rolled back. Not the reverse. */
export async function assertMigrated(db: Kysely<Database>): Promise<void> {
  const migrations = await createMigrator(db).getMigrations();
  const pending = migrations.filter((migration) => !migration.executedAt);
  if (pending.length > 0) {
    throw new Error(`Run the migrations first: ${pending.map(({ name }) => name).join(", ")}`);
  }
}

if (import.meta.main) {
  const db = createDatabase(loadConfig(process.env).DATABASE_URL);
  try {
    logger.info({ applied: await migrateToLatest(db) }, "Database is up to date");
  } catch (error) {
    logger.fatal({ err: error }, "Migration failed");
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
}
