# OpenSchola API

Backend of OpenSchola, the student portal for THPT Chuyên Lương Văn Chánh. TypeScript on Node 26 with Hono, Zod, Kysely, Better Auth and pg-boss, on PostgreSQL 18. It works with [schola-portal-web](https://github.com/sciencelab-ltd/schola-portal-web) and [schola-portal-infra](https://github.com/sciencelab-ltd/schola-portal-infra).

The repository holds the foundation: configuration, errors, logs, database, sign-in, background jobs and the check for administrators. The features are not built yet. The [diagrams](docs/diagrams/README.md) show where each one goes.

## Run locally

Requires [Node.js](https://nodejs.org/) 26, [Bun](https://bun.sh/) and the PostgreSQL of [schola-portal-infra](https://github.com/sciencelab-ltd/schola-portal-infra).

```bash
bun install
cp .env.example .env    # then fill in the database password and a secret
bun run migrate
bun run dev
```

The API listens on `http://localhost:1114`. `/health` tells whether the process runs, `/ready` whether the database answers. [`openapi.json`](openapi.json) describes the routes.

With Docker, on the network that schola-portal-infra creates (the database host in `.env` is then `postgres`):

```bash
docker compose -f compose.yml -f compose.dev.yml up --build
```

This applies the migrations first, then starts the API. [`compose.dev.yml`](compose.dev.yml) opens the port on this machine. Staging and production use `compose.yml` alone, which opens none.

## Check a change

```bash
scripts/verify.sh             # lint, types, openapi.json, tests on PostgreSQL 18 in Docker
scripts/smoke-container.sh    # builds the image, migrates, starts and stops it
```

## Settings

[`src/core/config.ts`](src/core/config.ts) reads every setting from the environment, and [`.env.example`](.env.example) lists them. The API does not start with a missing or invalid one. Staging and production also need https addresses, Cloudflare Access, and no `CHANGE_ME` placeholder.

## Learn more

- [Architecture](docs/architecture.md)
- [Diagrams](docs/diagrams/README.md) (Vietnamese)
- [Contributing](CONTRIBUTING.md)
- [Repository settings](docs/repository-setup.md)

## License

[AGPL-3.0-or-later](LICENSE). The icons in the diagrams are from Microsoft under the [MIT license](docs/diagrams/backend-architecture/fluent.LICENSE.txt).
