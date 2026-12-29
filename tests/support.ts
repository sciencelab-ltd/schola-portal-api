import { randomUUID } from "node:crypto";
import pg from "pg";
import { onTestFinished } from "vitest";
import { type Config, loadConfig } from "../src/core/config.ts";
import { logger } from "../src/core/logger.ts";
import { createDatabase } from "../src/db/database.ts";
import { migrateToLatest } from "../src/db/migrate.ts";

logger.level = "silent";

/** Superuser on a throwaway server. Only creates the role and the databases of the tests. */
export const ADMIN_DATABASE_URL =
  process.env.TEST_POSTGRES_URL ?? "postgres://postgres:postgres@127.0.0.1:55432/postgres";
export const TEST_ROLE = "schola_api_test";

export async function asAdmin(run: (client: pg.Client) => Promise<unknown>): Promise<void> {
  const client = new pg.Client({ connectionString: ADMIN_DATABASE_URL });
  await client.connect();
  try {
    await run(client);
  } finally {
    await client.end();
  }
}

/** An empty database owned by a role without superuser rights, dropped after the test. */
export async function emptyDatabase(): Promise<string> {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  await asAdmin((client) => client.query(`create database ${name} owner ${TEST_ROLE}`));
  onTestFinished(() => asAdmin((client) => client.query(`drop database ${name} with (force)`)));
  const url = new URL(ADMIN_DATABASE_URL);
  url.username = TEST_ROLE;
  url.password = TEST_ROLE;
  url.pathname = name;
  return url.href;
}

export async function migratedDatabase() {
  const url = await emptyDatabase();
  const db = createDatabase(url);
  onTestFinished(() => db.destroy());
  await migrateToLatest(db);
  return { url, db };
}

export const testEnv = {
  DATABASE_URL: "postgres://unused.invalid/none",
  BETTER_AUTH_SECRET: "tests-only-0123456789-abcdefghijklmnop",
  APP_URL: "http://app.localhost",
  ADMIN_URL: "http://admin.localhost",
  SERVER_PORT: "0",
};

export const testConfig = (env: Record<string, string> = {}): Config =>
  loadConfig({ ...testEnv, ...env });
