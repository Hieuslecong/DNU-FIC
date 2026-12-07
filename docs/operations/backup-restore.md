# Backup & Restore Runbook — DNU-FIC PostgreSQL 16

**Scope**: PostgreSQL 16 database (`dnu_fic` / `dnu_fic_pgdata` volume in [docker-compose.yml](file:///home/aiot-ws1/DNU-FIC/docker-compose.yml)).  
**Last Drill Verified**: Stage 6 verification executed against PostgreSQL 16 (`127.0.0.1:54322`) using disposable target `dnu_fic_restore_verify`.

---

## 1. Backup Procedure (Custom Format Compressed Dump)

Always capture backups in PostgreSQL custom format (`-Fc`) with explicit schema + data consistency and zero `.dump` files committed into Git:

```bash
# Containerized Compose deployment:
docker exec dnu-fic-db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -Z 6 > "/var/backups/dnu-fic/dnu_fic_$(date -u +%Y%m%dT%H%M%SZ).dump"

# Verify dump TOC immediately:
pg_restore --list "/var/backups/dnu-fic/dnu_fic_<timestamp>.dump" | head -n 30
```

- **Recommended Retention & Schedule**: Nightly automated `pg_dump -Fc` outside container volume + pre-migration / pre-import manual snapshot.
- **RPO / RTO Guidelines**: Nightly dump yields 24h RPO (tighten cron cadence as needed during peak semester import windows); tested restore + migration check completes within `< 5 minutes` on staging-scale data.

---

## 2. Restore Procedure & Verification

Never restore blindly over a running application instance. Always stop `web` writes first, test restore on an isolated verification DB when auditing, and validate migration state afterwards:

```bash
# 1. Stop web container writes
docker compose stop web

# 2. Restore cleanly into target database (or isolated staging DB first)
pg_restore -h "$PGHOST" -p "$PGPORT" -U "$POSTGRES_USER" -d "$TARGET_DB" \
  --clean --if-exists --no-owner --no-privileges \
  "/var/backups/dnu-fic/dnu_fic_<timestamp>.dump"

# 3. Verify schema migration status & core row counts
npx prisma migrate status
psql "$TARGET_DATABASE_URL" -c "SELECT count(*) AS migrations FROM _prisma_migrations; SELECT count(*) AS users FROM users; SELECT count(*) AS semesters FROM semesters; SELECT count(*) AS audit_logs FROM audit_logs;"

# 4. Restart application container and verify /api/v1/health
docker compose up -d web
curl -fsS http://127.0.0.1:3001/api/v1/health
```

---

## 3. Verified Stage 6 Drill Evidence

- **Source DB**: `dnu_fic` (`127.0.0.1:54322`) -> dumped via `pg_dump -Fc` to `/tmp/dnu_fic_s6.dump`.
- **Disposable Target**: Created `dnu_fic_restore_verify`, restored via `pg_restore`, exited `0`.
- **Post-Restore Checks Observed**: `migrations=6`, `users=7`, `lecturers=6`, `semesters=8`, `audit_logs=1639`.
- **Cleanup**: Dropped `dnu_fic_restore_verify` and removed `/tmp/dnu_fic_s6.dump` after verification.
