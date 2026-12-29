#!/usr/bin/env bash
# Everything CI checks about the code. Run it before opening a pull request.
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

bun run lint
bun run typecheck

if ! node src/openapi.ts | diff -u openapi.json -; then
  echo "openapi.json does not match the code. Run: bun run openapi" >&2
  exit 1
fi

# CI brings its own server. Here one starts in Docker and stays up for the next run.
if [[ -z "${TEST_POSTGRES_URL:-}" ]]; then
  docker compose -f compose.test.yml up --detach --wait
fi
bun run test
