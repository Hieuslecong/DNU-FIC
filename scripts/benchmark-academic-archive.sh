#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/aiot-ws1/.nvm/versions/node/v22.23.5/bin:$PATH"

# Synthetic-only benchmark. Docker must use an image already present locally.
: "${ACADEMIC_ARCHIVE_BENCHMARK:=disposable}"
if [[ "$ACADEMIC_ARCHIVE_BENCHMARK" != "disposable" ]]; then
  echo "Refusing benchmark: ACADEMIC_ARCHIVE_BENCHMARK must equal disposable." >&2
  exit 2
fi
image="postgres:16-alpine"
docker image inspect "$image" >/dev/null
password="$(openssl rand -hex 24)"
db="$(docker run --pull=never -d --rm --tmpfs /var/lib/postgresql/data:rw,size=768m -p 127.0.0.1::5432 \
  -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=academic_archive_benchmark "$image")"
temp="$(mktemp -d)"
cleanup() {
  docker stop -t 2 "$db" >/dev/null 2>&1 || true
  rm -rf "$temp"
}
trap cleanup EXIT
for _ in {1..45}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d academic_archive_benchmark >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d academic_archive_benchmark >/dev/null
port="$(docker port "$db" 5432/tcp | sed 's/.*://')"
export DATABASE_URL="postgresql://postgres:$password@127.0.0.1:$port/academic_archive_benchmark"
unset password

# Apply repository migrations only to this fresh, disposable, loopback-only DB.
for migration in prisma/migrations/*/migration.sql; do
  docker exec -i "$db" psql -X -U postgres -d academic_archive_benchmark -v ON_ERROR_STOP=1 < "$migration" >/dev/null
done

# Local code generation and local fixture execution only; no dependency install.
./node_modules/.bin/prisma generate --schema prisma/schema.prisma >/dev/null
export ACADEMIC_ARCHIVE_BENCHMARK=disposable
docker stats --format '{{.CPUPerc}}|{{.MemUsage}}|{{.BlockIO}}' "$db" > "$temp/container-stats.log" &
stats_pid=$!
set +e
./node_modules/.bin/tsx scripts/benchmark-academic-archive.ts | tee "$temp/results.json"
status=${PIPESTATUS[0]}
set -e
kill "$stats_pid" >/dev/null 2>&1 || true
wait "$stats_pid" >/dev/null 2>&1 || true
if [[ "$status" -ne 0 ]]; then exit "$status"; fi
printf '\nPostgreSQL container resource samples during benchmark (Docker cgroup; CPU | used/limit memory | block I/O):\n'
cat "$temp/container-stats.log"
