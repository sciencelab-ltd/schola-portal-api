# OpenSchola API

Backend of OpenSchola, the student portal for THPT Chuyên Lương Văn Chánh: FastAPI, Pydantic and Python 3.14. It works with [schola-portal-web](https://github.com/sciencelab-ltd/schola-portal-web) and [schola-portal-infra](https://github.com/sciencelab-ltd/schola-portal-infra).

The repository currently holds the foundation: settings, logging, error responses, health endpoints, tests and the container. Database, sign-in, background jobs and features are not built yet.

## Run locally

Requires [uv](https://docs.astral.sh/uv/).

```bash
uv sync --locked
uv run python -m app.main
```

The API listens on `http://localhost:1114`. Open `/docs` for the API reference, `/health` for liveness and `/ready` for readiness.

With Docker:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up --build
```

## Check a change

```bash
scripts/verify.sh
```

This runs formatting, lint, type checks and the default tests with a coverage threshold.

## Settings

[`app/core/config.py`](app/core/config.py) lists every setting. `ENV_FILE` selects the environment file and defaults to `.env.dev`. The tracked `.env.*` files hold defaults and placeholders only; put real values in an untracked `.env.<environment>.local` file or in the deployment environment. Production refuses to start with `CORS_ALLOW_ORIGINS=*`.

## Layout

```text
app/
  main.py         entry point
  api/            app factory, middleware, errors, versioned endpoints
  core/           settings, logging, request context
  schemas/        request and response contracts
  services/       behavior independent of HTTP
  db/, models/, repositories/   reserved for the database layer
tests/            API, service and settings checks
```

## Learn more

- [Architecture](docs/architecture.md)
- [Contributing](CONTRIBUTING.md)
- [Repository settings](docs/repository-setup.md)

## License

[MIT](LICENSE).
