# TypeScript conventions

How the parts work is described in the [architecture](../docs/architecture.md). This page holds the rules for changing them.

## Code

- Node runs the files directly, so use only syntax that disappears when the types are removed: no `enum`, no `namespace`, no constructor parameter properties. Import with the `.ts` extension.
- Prefer the platform, then an installed library. Add a library only with the feature that uses it.
- Do no work when a module is imported. `src/server.ts` creates the long-lived objects and closes them.
- Biome formats and lints. Give a reason with every `biome-ignore`.

## Modules

- [Folders](../docs/architecture.md#folders) says what goes where, which module may call which, and how to name the files of a module. `tests/imports.test.ts` checks it.
- Import another module through its `index.ts` only, types included. Never query its tables: the test cannot see that, so check it in review.
- `repository.ts` declares the module's tables for Kysely:

  ```ts
  declare module "../../db/database.ts" {
    interface Database {
      groups: { id: string; campus_id: string; name: string };
    }
  }
  ```

## Routes

- Create routers with `createRouter()` and routes with `createRoute()`. Spread `...problemResponse` into the responses.
- Set `required: true` on a request body. Without it, a request that has no `Content-Type` skips the validation.
- Throw `HTTPException` for an expected failure. Never put internal details or submitted values in the message.
- The API and the web app are deployed separately. Add the new field or route, move the web app, then remove the old one. CI refuses a change of `openapi.json` that breaks a client. To remove something, mark it `deprecated: true` in an earlier pull request.
- Run `bun run openapi` after a change and commit the result.
- Keep secrets such as invitation tokens out of the path and the query: the path is logged.

## Data

- Read and write group or personal data only inside `withScope()`, with groups that come from a membership check.
- Every new table forces row-level security. The list of exceptions in `tests/db/database.test.ts` is for Better Auth and Kysely only.
- A migration that is on `main` never changes. Add a new file. It must leave the previous version of the API working.
- After updating Better Auth, a test shows the SQL that is missing. Put it in a new migration.
- Send a job with the transaction of the change, with identifiers only.

## Never

- Log or store a plain grade, a passkey PRF result or a rescue code.
- Log request bodies, query strings, cookies or tokens.
- Expose `createAccount()` without an invitation.
- Rely on Cloudflare Access alone in an admin route. Check the role too.

## Settings

Add a setting only for something that differs between deployments. Update `src/core/config.ts` and `.env.example` together. Anything a deployment cannot run safely without must stop the start.
