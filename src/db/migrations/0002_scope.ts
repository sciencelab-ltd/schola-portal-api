import { type Kysely, sql } from "kysely";

// What withScope() set for this transaction, for use in row-level security policies.
// Without a scope they return null, so `group_id = any (scope_group_ids())` matches no row.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create function scope_account_id() returns uuid language sql stable
      return nullif(current_setting('app.account_id', true), '')::uuid;

    create function scope_campus_id() returns uuid language sql stable
      return nullif(current_setting('app.campus_id', true), '')::uuid;

    create function scope_group_ids() returns uuid[] language sql stable
      return string_to_array(nullif(current_setting('app.group_ids', true), ''), ',')::uuid[];
  `.execute(db);
}
