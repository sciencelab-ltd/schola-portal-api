import { ADMIN_DATABASE_URL, asAdmin, TEST_ROLE } from "./support.ts";

/** Same limits as the role that schola-portal-infra creates: it can log in, nothing else. */
export default async function setup(): Promise<void> {
  try {
    await asAdmin(async (client) => {
      const { rowCount } = await client.query("select from pg_roles where rolname = $1", [
        TEST_ROLE,
      ]);
      if (!rowCount) await client.query(`create role ${TEST_ROLE} login password '${TEST_ROLE}'`);
    });
  } catch (error) {
    const { host } = new URL(ADMIN_DATABASE_URL);
    throw new Error(`The tests need PostgreSQL 18 at ${host}, see CONTRIBUTING.md`, {
      cause: error,
    });
  }
}
