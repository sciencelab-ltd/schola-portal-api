#!/usr/bin/env bash
# Build the image and run compose.yml, plus a port, against a temporary PostgreSQL:
# migrate twice, answer /ready, stop cleanly. Removes everything it created.
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

name=schola-api-smoke
env_file="$(mktemp)"
compose=(docker compose --project-name "$name" --env-file "$env_file" -f compose.yml -f compose.dev.yml)
export API_IMAGE_TAG=smoke API_ENV_FILE="$env_file"

cleanup() {
  "${compose[@]}" logs || true
  "${compose[@]}" down --timeout 5 || true
  docker rm --force "$name-postgres" || true
  docker network rm "$name" || true
  rm -f "$env_file"
} >&2
trap cleanup EXIT

sed -e 's/CHANGE_ME@localhost/smoke@postgres/' \
  -e 's/^SERVER_PORT=.*/SERVER_PORT=11140/' \
  -e "s/^INFRA_NETWORK_NAME=.*/INFRA_NETWORK_NAME=$name/" .env.example > "$env_file"

docker network create "$name"
docker run --detach --name "$name-postgres" --network "$name" --network-alias postgres \
  --env POSTGRES_PASSWORD=smoke --tmpfs /var/lib/postgresql postgres:18.7-trixie
for _ in {1..30}; do
  docker exec "$name-postgres" pg_isready -h 127.0.0.1 -U postgres && break
  sleep 1
done
docker exec "$name-postgres" psql -U postgres -v ON_ERROR_STOP=1 \
  -c "create role schola_api login password 'smoke'" \
  -c "create database schola_api owner schola_api"

"${compose[@]}" build
"${compose[@]}" run --rm migrate
"${compose[@]}" up --detach --wait --wait-timeout 60
curl --fail --silent --show-error http://127.0.0.1:11140/ready

api="$("${compose[@]}" ps --quiet api)"
test "$(docker exec "$api" id -u)" != 0
"${compose[@]}" stop api
test "$(docker inspect --format '{{.State.ExitCode}}' "$api")" = 0
