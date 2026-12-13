#!/usr/bin/env bash
set -euo pipefail

# Run the repository regression suite on an isolated local PostgreSQL 16 DB.
# The two opt-in PostgreSQL integration suites are deliberately left gated;
# run scripts/test-essoft-postgres.sh and scripts/test-report-archive-postgres.sh
# separately because each owns its own clean fixture lifecycle.
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
if [[ -x "$HOME/.nvm/versions/node/v22.23.5/bin/node" ]]; then
  export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not available; no installation is attempted." >&2
  exit 2
fi

image="postgres:16-alpine"
if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "Required local image is unavailable: $image (pulling is intentionally disabled)." >&2
  exit 2
fi

temp="$(mktemp -d "${TMPDIR:-/tmp}/dnu-fic-academic-regression.XXXXXX")"
db=""
cleanup() {
  if [[ -n "$db" ]]; then docker stop -t 2 "$db" >/dev/null 2>&1 || true; fi
  rm -rf -- "$temp"
}
trap cleanup EXIT

password="$(openssl rand -hex 24)"
db="$(docker run --pull=never -d --rm --tmpfs /var/lib/postgresql/data \
  -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" \
  -e POSTGRES_DB=essoft_disposable "$image")"
for _ in {1..45}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d essoft_disposable >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d essoft_disposable >/dev/null
port="$(docker port "$db" 5432/tcp | sed 's/.*://')"
export DATABASE_URL="postgresql://postgres:$password@127.0.0.1:$port/essoft_disposable"
unset password

# Apply the project migration history only to this new, disposable database.
./node_modules/.bin/prisma migrate deploy --schema prisma/schema.prisma

# Recreate the RC.3 least-privilege role probe in the disposable DB. The owner
# role and migrated _prisma_migrations table are test setup, not app approvals.
docker exec "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE dnu_fic NOLOGIN" >/dev/null
sed 's/DATABASE dnu_fic/DATABASE essoft_disposable/g' prisma/scripts/setup-db-roles.sql > "$temp/setup-db-roles.sql"
docker exec -i "$db" psql -X -U postgres -d essoft_disposable -v ON_ERROR_STOP=1 \
  < "$temp/setup-db-roles.sql" >/dev/null

# This exercises the opt-in ESSoft roster replay against this DB. Summary-route
# and report-archive PG suites remain gated and have their own disposable runners.
export ESSOFT_TEST_DATABASE_URL="$DATABASE_URL"
export ENVIRONMENT=test NODE_ENV=test
set +e
node_modules/.bin/vitest run
status=$?
set -e
printf 'Full Vitest exit status: %s (database was disposable, loopback-only, tmpfs).\n' "$status"
exit "$status"
