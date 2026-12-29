import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";
import { logger } from "../core/logger.ts";

/** Tables that queries can use. Each module declares its own in `repository.ts`; Better Auth manages its tables itself. */
// biome-ignore lint/suspicious/noEmptyInterface: the first module adds the first table.
export interface Database {}

export function createDatabase(connectionString: string): Kysely<Database> {
  const pool = new pg.Pool({
    connectionString,
    application_name: "schola-portal-api",
    connectionTimeoutMillis: 5_000,
    statement_timeout: 30_000,
  });
  // Without a listener, a dropped idle connection (PostgreSQL restarting) would end the process.
  pool.on("error", (error) => logger.error({ err: error }, "Idle database connection failed"));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

export interface Scope {
  accountId?: string;
  campusId?: string;
  groupIds?: string[];
}

/**
 * Run queries that row-level security limits to the given account, campus and groups.
 * Take the groups from a membership check, never from the request.
 * The settings end with the transaction, so the next user of the connection does not inherit them.
 */
export function withScope<T>(
  db: Kysely<Database>,
  scope: Scope,
  run: (trx: Transaction<Database>) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`select
      set_config('app.account_id', ${scope.accountId ?? ""}, true),
      set_config('app.campus_id', ${scope.campusId ?? ""}, true),
      set_config('app.group_ids', ${(scope.groupIds ?? []).join(",")}, true)`.execute(trx);
    return run(trx);
  });
}

/** PostgreSQL silently skips row-level security for these roles, so refuse to run as one. */
export async function assertRestrictedRole(db: Kysely<Database>): Promise<void> {
  const { rows } = await sql<{ unrestricted: boolean }>`
    select rolsuper or rolbypassrls as unrestricted from pg_roles where rolname = current_user
  `.execute(db);
  if (rows[0]?.unrestricted !== false) {
    throw new Error("DATABASE_URL must use a role without SUPERUSER and BYPASSRLS");
  }
}
