import { randomUUID } from "node:crypto";
import { getMigrations } from "better-auth/db/migration";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { expect, test } from "vitest";
import { createAuth } from "../../src/core/auth.ts";
import {
  assertRestrictedRole,
  createDatabase,
  type Database,
  type Scope,
  withScope,
} from "../../src/db/database.ts";
import { assertMigrated, migrateToLatest } from "../../src/db/migrate.ts";
import { ADMIN_DATABASE_URL, emptyDatabase, migratedDatabase, testConfig } from "../support.ts";

test("migrations build an empty database once and change nothing the second time", async () => {
  const db = createDatabase(await emptyDatabase());
  try {
    await expect(assertMigrated(db)).rejects.toThrow("0001_auth");
    expect(await migrateToLatest(db)).toEqual(["0001_auth", "0002_scope"]);
    await assertMigrated(db);
    expect(await migrateToLatest(db)).toEqual([]);
  } finally {
    await db.destroy();
  }
});

test("the migrations hold every table and column Better Auth needs", async () => {
  const { db } = await migratedDatabase();
  const plan = await getMigrations(createAuth(db, testConfig()).options);
  expect(await plan.compileMigrations()).toBe(";");
});

test("every table outside Better Auth and Kysely forces row-level security", async () => {
  const { db } = await migratedDatabase();
  const { rows } = await sql<{ name: string }>`
    select relname as name from pg_class
    where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
      and not (relrowsecurity and relforcerowsecurity)
    order by relname
  `.execute(db);
  expect(rows.map(({ name }) => name)).toEqual([
    "account",
    "kysely_migration",
    "kysely_migration_lock",
    "session",
    "user",
    "verification",
  ]);
});

test("a superuser is refused, because row-level security would not apply", async () => {
  const admin = createDatabase(ADMIN_DATABASE_URL);
  try {
    await expect(assertRestrictedRole(admin)).rejects.toThrow("SUPERUSER");
  } finally {
    await admin.destroy();
  }
});

test("row-level security shows only the groups in scope, on a reused connection", async () => {
  const { url, db: owner } = await migratedDatabase();
  await sql`
    create table note (campus_id uuid not null, group_id uuid not null, body text not null);
    alter table note enable row level security;
    alter table note force row level security;
    create policy scope on note
      using (campus_id = scope_campus_id() and group_id = any (scope_group_ids()));
  `.execute(owner);
  // One connection, so every query below runs where the previous scope was set.
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  const [campusId, otherCampus, groupA, groupB] = Array.from({ length: 4 }, () => randomUUID());
  const read = (scope: Scope) =>
    withScope(db, scope, async (trx) => {
      const { rows } = await sql<{ body: string }>`select body from note order by body`.execute(
        trx,
      );
      return rows.map(({ body }) => body);
    });
  const write = (scope: Scope, groupId: string | undefined, body: string) =>
    withScope(db, scope, (trx) =>
      sql`insert into note values (${campusId}, ${groupId}, ${body})`.execute(trx),
    );
  try {
    if (!campusId || !otherCampus || !groupA || !groupB) throw new Error("unreachable");
    await write({ campusId, groupIds: [groupA] }, groupA, "a");
    await write({ campusId, groupIds: [groupB] }, groupB, "b");

    expect(await read({ campusId, groupIds: [groupA] })).toEqual(["a"]);
    const accountId = randomUUID();
    const inScope = sql`select scope_account_id() account, scope_campus_id() campus, scope_group_ids() groups`;
    expect(await read({ accountId, campusId, groupIds: [groupA, groupB] })).toEqual(["a", "b"]);

    const scope = { accountId, campusId, groupIds: [groupA] };
    expect((await withScope(db, scope, (trx) => inScope.execute(trx))).rows).toEqual([
      { account: accountId, campus: campusId, groups: [groupA] },
    ]);

    // Nothing is left of the previous scope: outside one, with an empty one, after a failure.
    expect((await inScope.execute(db)).rows).toEqual([
      { account: null, campus: null, groups: null },
    ]);
    expect((await sql`select * from note`.execute(db)).rows).toEqual([]);
    expect(await read({})).toEqual([]);
    expect(await read({ campusId, groupIds: [] })).toEqual([]);
    expect(await read({ campusId: otherCampus, groupIds: [groupA] })).toEqual([]);
    await expect(write({ campusId, groupIds: [groupA] }, groupB, "stolen")).rejects.toThrow(
      "row-level security",
    );
    expect((await sql`select * from note`.execute(db)).rows).toEqual([]);
  } finally {
    await db.destroy();
  }
});
