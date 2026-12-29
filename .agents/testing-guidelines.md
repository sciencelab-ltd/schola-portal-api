# Testing guidelines

Run `scripts/verify.sh`. [CONTRIBUTING.md](../CONTRIBUTING.md#tests) explains the PostgreSQL server the tests use.

- Test what would hurt: permissions, lost data, migrations, wrong settings. There is no coverage target.
- Put a test in the same folder as its code: `src/core/auth.ts` has `tests/core/auth.test.ts`. What tests share is in `tests/support.ts`.
- Use the real database. Never mock PostgreSQL, row-level security, Better Auth or pg-boss.
- `migratedDatabase()` gives a test its own database, owned by a role without superuser rights. Do not share data between tests.
- Test through the HTTP response or the rows left in the database, not through internal calls.
- For a permission, test the refusals: no membership, another group, another campus, expired. Check that nothing leaks, not even a name or a count.
- Put the ID of the acceptance case in the test name when there is one, for example `T03`.
- Before trusting a new security test, break the protection once and see the test fail.
- Use invented data only.
