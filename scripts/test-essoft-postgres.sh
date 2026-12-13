#!/usr/bin/env bash
set -euo pipefail
: "${1:?Specify the full local ESSoft JSON snapshot path}"
export ESSOFT_TEST_FILE="$(realpath "$1")"
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
db="$(docker run -d --rm --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_PASSWORD -e POSTGRES_DB=essoft_disposable postgres:16-alpine)"
trap 'docker stop -t 2 "$db" >/dev/null' EXIT
for _ in {1..30}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d essoft_disposable >/dev/null; then break; fi
  sleep 1
done
port="$(docker port "$db" 5432/tcp | cut -d: -f2)"
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/essoft_disposable"
unset POSTGRES_PASSWORD
for file in prisma/migrations/*/migration.sql; do
  docker exec -i "$db" psql -X -U postgres -d essoft_disposable -v ON_ERROR_STOP=1 < "$file" >/dev/null
done
ESSOFT_TEST_POSTGRES=disposable node_modules/.bin/vitest run tests/essoft-postgres.test.ts

# Re-run the migration in its own schema starting with actual V2.0 documents.
{
  echo 'CREATE SCHEMA legacy; SET search_path TO legacy;'
  cat prisma/migrations/*002_essoft_academic_summary/migration.sql
  cat prisma/migrations/*003_essoft_summary_history/migration.sql
  echo 'INSERT INTO essoft_academic_summaries SELECT * FROM public.essoft_academic_summaries;'
  echo 'INSERT INTO essoft_summary_history SELECT * FROM public.essoft_summary_history;'
  cat prisma/migrations/*004_essoft_observations/migration.sql
  cat <<'SQL'
DO $$
BEGIN
  IF (SELECT count(*) FROM legacy.essoft_observations) <> 2 OR NOT EXISTS (
    SELECT 1 FROM legacy.essoft_observations l JOIN public.essoft_observations p
    ON p.id=l.id AND p."contentHash"=l."contentHash" AND p."generatedAt"=l."generatedAt"
       AND p."studentCount"=l."studentCount" AND p."endedAt"=l."endedAt"
  ) THEN RAISE EXCEPTION 'V2.0 migration mismatch'; END IF;
END $$;
SQL
} | docker exec -i "$db" psql -X -U postgres -d essoft_disposable -v ON_ERROR_STOP=1 >/dev/null
echo 'Verified V2.0 observation backfill against application hash'
