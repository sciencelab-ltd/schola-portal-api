# Contributing

## Set up

Install [Node.js](https://nodejs.org/) 26, [Bun](https://bun.sh/), [uv](https://docs.astral.sh/uv/) and Docker. uv only runs the Git hooks. Then install the libraries and the hooks:

```bash
bun install
uvx pre-commit install
```

The hooks check the commit message, committed secrets, shell scripts, GitHub workflows, YAML and final newlines. The first commit takes longer because pre-commit builds its environments.

## Make a change

Every change starts from an issue. The pull request comes after it.

1. Open an issue, or take an existing one. Agree there on what to build before writing code.
2. Branch from the current `main`, for example `feat/<topic>` or `fix/<topic>`.
3. Use [Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <summary>`. The scope is optional.
4. Run `scripts/verify.sh`. After changing a route, run `bun run openapi` and commit `openapi.json`.
5. Open a pull request into `main` with `Refs #<issue>` at the top, or `Closes #<issue>` when it finishes the issue. Someone other than the author approves it.

Write issues, pull requests, comments and diagrams in Vietnamese; commit messages, code and other documentation in English. The [language table](.agents/git-conventions.md#language) has the details.

One issue can have several pull requests. Only `main` is protected; every other branch is a working branch and is deleted after the merge.

Pull requests are squashed. The title becomes the commit on `main` and the commit messages become its body, so CI checks both. To fix a rejected message, edit the title, or reword the commit and push again.

## Tests

The tests need a PostgreSQL 18 server where they may create a role and databases. `scripts/verify.sh` starts one in Docker on port 55432 and leaves it running for the next time. Then `bun run test` works on its own.

```bash
docker compose -f compose.test.yml up --detach --wait   # start it by hand
docker compose -f compose.test.yml down                 # stop it
```

Set `TEST_POSTGRES_URL` to use another server. Never point it at one with real data.

The full rules are in the [Git conventions](.agents/git-conventions.md), [TypeScript conventions](.agents/typescript-conventions.md) and [testing guidelines](.agents/testing-guidelines.md). Coding agents start with [AGENTS.md](AGENTS.md).

## Report a problem

Use the issue forms for bugs and feature requests. Report vulnerabilities as described in [SECURITY.md](SECURITY.md), never in a public issue.
