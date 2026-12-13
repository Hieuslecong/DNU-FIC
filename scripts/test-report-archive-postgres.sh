#!/usr/bin/env bash
set -euo pipefail

# Disposable, loopback-only PostgreSQL integration plus pg_dump/pg_restore drill.
# This script never reads application credentials or connects to a configured DB.
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"
image="postgres:16-alpine"
if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "Required local image is unavailable: $image (pulling is intentionally disabled)." >&2
  exit 2
fi

temp="$(mktemp -d "${TMPDIR:-/tmp}/dnu-fic-report-archive.XXXXXX")"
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

# Apply the actual migration chain through populated legacy state at migration 004.
found_004=false
for file in prisma/migrations/*/migration.sql; do
  docker exec -i "$db" psql -X -U postgres -d essoft_disposable -v ON_ERROR_STOP=1 < "$file" >/dev/null
  if [[ "$file" == */202612120004_essoft_observations/migration.sql ]]; then found_004=true; break; fi
done
if [[ "$found_004" != true ]]; then echo "Migration 004 not found." >&2; exit 2; fi
docker exec "$db" psql -X -U postgres -d essoft_disposable -v ON_ERROR_STOP=1 \
  -c "INSERT INTO essoft_academic_reports(id,metadata) VALUES ('11111111-1111-4111-8111-111111111111','{\"legacy\":\"preserved-before-005\"}'::jsonb)" >/dev/null

after_004=false
found_005=false
for file in prisma/migrations/*/migration.sql; do
  if [[ "$after_004" == true ]]; then
    docker exec -i "$db" psql -X -U postgres -d essoft_disposable -v ON_ERROR_STOP=1 < "$file" >/dev/null
    if [[ "$file" == */202612130001_report_archive/migration.sql ]]; then found_005=true; fi
  fi
  if [[ "$file" == */202612120004_essoft_observations/migration.sql ]]; then after_004=true; fi
done
if [[ "$found_005" != true ]]; then echo "Report archive migration 005 not found after 004." >&2; exit 2; fi

# Prisma client generation is local codegen only; no package installation or network access.
./node_modules/.bin/prisma generate --schema prisma/schema.prisma >/dev/null
export REPORT_ARCHIVE_TEST_POSTGRES=disposable
node_modules/.bin/vitest run tests/report-archive-postgres.test.ts
unset REPORT_ARCHIVE_TEST_POSTGRES

# Backup and restore into a second DB in the same disposable container, then compare integrity facts.
docker exec "$db" createdb -U postgres archive_restore
docker exec "$db" pg_dump -Fc -U postgres -d essoft_disposable > "$temp/archive.dump"
docker exec -i "$db" pg_restore --no-owner -U postgres -d archive_restore < "$temp/archive.dump"
query="SELECT (SELECT count(*) FROM essoft_academic_reports)||'|'||(SELECT count(*) FROM essoft_academic_report_archive)||'|'||(SELECT count(*) FROM essoft_academic_report_artifacts)||'|'||(SELECT encode(sha256(bytes),'hex') FROM essoft_academic_report_artifacts ORDER BY report_id LIMIT 1)||'|'||(SELECT metadata->>'legacy' FROM essoft_academic_reports WHERE id='11111111-1111-4111-8111-111111111111')"
original="$(docker exec "$db" psql -X -U postgres -d essoft_disposable -Atc "$query")"
restored="$(docker exec "$db" psql -X -U postgres -d archive_restore -Atc "$query")"
if [[ "$original" != "$restored" || "$restored" != *"preserved-before-005" ]]; then
  echo "Restore mismatch: source and isolated restore facts differ." >&2
  exit 1
fi
printf 'PASS disposable PostgreSQL migration 004→005, report lifecycle integration, pg_dump/restore; report/archive/artifact counts and checksum match.\n'
