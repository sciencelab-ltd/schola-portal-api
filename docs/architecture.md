# OpenSchola API architecture

One process serves the HTTP API and runs the background jobs. The code is divided into modules, which are planned in the [diagrams](diagrams/backend-architecture/backend-architecture.md). This page describes what exists today.

## Folders

```text
src/
  main.ts          entry point: settings, start, signals
  server.ts        database, job queue and HTTP server; the order in which they stop
  app.ts           middleware and routes
  openapi.ts       prints openapi.json
  core/
    config.ts      settings, checked at startup
    http.ts        routers, error responses
    access.ts      Cloudflare Access check for /api/v1/admin
    auth.ts        Better Auth, accounts without a real email
    system.ts      health, readiness, system info
    logger.ts      JSON logs
  db/              connection, scope for row-level security, migrations
  modules/         people, schedule, posts, notify, vault: empty until their first feature
tests/             same folders as src/, run against PostgreSQL 18
```

| Folder | Contains | Does not contain | May be imported from |
| --- | --- | --- | --- |
| `src/` | The four files above, which put the parts together | Anything a feature needs | Nowhere |
| `src/core/` | What every request or job needs, whatever the feature | Rules or names of a feature | Everywhere |
| `src/db/` | Connection, `withScope()`, all migrations in one order | Queries of a feature | Everywhere |
| `src/modules/<name>/` | One module of the [first diagram](diagrams/backend-architecture/backend-architecture.md#1-năm-module): its routes, rules, queries and jobs | Queries on the tables of another module | `src/`, and the modules that the diagram allows, through `index.ts` only |
| `tests/` | Tests of the same folder in `src/`, and what they share | | `tests/` |

A module may call these others. `people` and `vault` call no module, and no module calls `vault`.

| Module | May call |
| --- | --- |
| `posts` | `people`, `schedule`, `notify` |
| `schedule` | `people`, `notify` |
| `notify` | `people` |

[`tests/imports.test.ts`](../tests/imports.test.ts) checks all of this in CI, except which tables a query reads. It also refuses a file in a new folder. To add a folder or a call between modules, agree on it in an issue, then change the diagram, these tables and the test together.

### Files of a module

Create a file when there is something to put in it.

| File | Contains |
| --- | --- |
| `index.ts` | What `src/` and other modules may use. The only file they import |
| `routes.ts` | HTTP routes: check the input, call the service, shape the response |
| `schemas.ts` | Zod schemas of the routes |
| `service.ts` | Rules and permission checks, the transaction of a change |
| `repository.ts` | Queries, and the types of the module's tables |
| `jobs.ts` | Background jobs: queue names and workers |

When a file grows too long, split it by topic inside the module, for example `timetable-file.ts`. Code that two modules need belongs to the module they both may call, or to `core/` when it knows nothing about a feature.

Node runs the TypeScript files directly by removing the types, so there is no build. `tsc` only checks them.

## Request flow

1. `cloudflared` forwards `/api/*` from the `app` and `admin` hosts.
2. Middleware adds the request ID, writes one log line, limits the body to 1 MiB, and refuses forms posted from another origin.
3. `/api/auth/*` goes to Better Auth. `/api/v1/admin/*` needs a valid Cloudflare Access token.
4. Zod checks the input of the route.
5. Queries run in `withScope()`, a transaction that row-level security limits to one account, campus and list of groups.

The browser reaches the API on the same origin as the web app, so there are no CORS headers. A development server for the web app must proxy `/api`.

## Errors

Every failed request outside `/api/auth` returns `application/problem+json` as defined by [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457):

```json
{
  "type": "about:blank",
  "title": "Unprocessable Entity",
  "status": 422,
  "detail": "The request is not valid.",
  "errors": [{ "type": "invalid_type", "loc": ["json", "room"], "msg": "Invalid input: expected string, received number" }],
  "request_id": "0f0c5a2e-6f0e-4a53-9a43-6d5c9d2f7c11"
}
```

- Throw `HTTPException(status, { message })`. The message goes into `detail`.
- A validation error names the field and the rule, never the value. A field name can still come from the request.
- Any other exception returns 500 with a fixed text. The log holds the cause under the same `request_id`, without the values that PostgreSQL adds to its errors.
- Better Auth keeps its own `{ code, message }` shape, which its client library expects.

## Database

The API connects as `schola_api`, which owns its tables but is not a superuser. The API refuses to start as a role that skips row-level security.

**Scope.** `withScope(db, { accountId, campusId, groupIds }, run)` sets the scope for one transaction. Policies read it with `scope_account_id()`, `scope_campus_id()` and `scope_group_ids()`. Without a scope these return null and no row matches. The groups come from a membership check, never from the request.

Every table with group or personal data needs all of these, because the owner of a table skips row-level security unless it is forced:

```sql
alter table t enable row level security;
alter table t force row level security;
create policy scope on t using (campus_id = scope_campus_id() and group_id = any (scope_group_ids()));
```

A test fails when a table is missing them.

**Migrations.** `bun run migrate` applies the files in `src/db/migrations/` in one transaction. `compose.yml` runs it before the API. The API refuses to start with a pending migration, but an older version starts on a newer database, so an image can be rolled back. For that, a migration must not remove what the previous version still uses.

pg-boss keeps its own tables in the `pgboss` schema and updates them when the API starts.

## Accounts

Public sign-up is closed: people join by invitation, which is not built yet. `/api/auth/update-user` is closed too, because it would let a student replace the assigned username with a real name. A profile page needs its own route. `createAccount()` makes an account from a username and a password inside the caller's transaction, so an invitation and its account are saved together. Better Auth requires an email address, so the account gets a random one under `student.invalid`, a domain that cannot receive mail. Sessions are rows in the database, not tokens that stay valid after they are revoked.

## Administrators

Both hosts reach the same API, so `/api/v1/admin` would also be open through the `app` host, which has no Cloudflare Access in front. `requireAccess()` therefore checks the signature, issuer, audience and expiry of the `Cf-Access-Jwt-Assertion` header. This proves who passed Cloudflare Access. Each admin route must also check the role. Without `CF_ACCESS_TEAM_URL` and `CF_ACCESS_AUD`, every admin request is refused.

## Jobs

pg-boss runs in the same process and stores its queue in PostgreSQL. Send a job with the transaction that makes the change. If it rolls back, the job never existed:

```ts
await boss.send("queue", { sessionId }, { db: fromKysely(trx) });
```

Put identifiers in a job, not content. A job can run twice, so running it again must be harmless. A worker checks permissions again, because they may have ended since the job was sent.

## Health and shutdown

`/health` answers while the process runs. `/ready` queries the database and returns 503 after two seconds without an answer. From outside the Docker network they are `/api/v1/health` and `/api/v1/health/ready`.

On `SIGTERM` the API stops accepting connections, gives running requests 10 seconds and running jobs 15 seconds, then disconnects. pg-boss marks a job that did not finish as failed, and retries it if the queue allows. `compose.yml` waits 30 seconds before it kills the container.

## Planned, not installed

**Search in public exam papers (F09).** `posts` will ask `cms` at `http://cms:4321` inside the Docker network. `cms` ignores accents and returns published posts only. The API never reads the `schola_cms` database. The endpoint is not designed yet.

Each library below arrives with the first feature that uses it.

| Library | For | Note |
| --- | --- | --- |
| An S3 client | Files of a group, bucket `class-files` | See below |
| web-push | Notifications | Says only that something changed, unless the student chooses to show the subject, time and room |
| read-excel-file | The timetable file of the school | |
| Not chosen | Reading a timetable from a photo (F04c) | |

Files go to Versity S3 Gateway through `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. The region must be `us-east-1`. Send each file as one `Buffer`, without multipart: in Versity 1.12.0, an `aws-chunked` upload cut in the middle can be stored as a broken file ([versitygw#2832](https://github.com/versity/versitygw/issues/2832)). Check that issue again before adding the client.
