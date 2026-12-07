# DNU-FIC V1.1.0-RC.3 — Docker Compose Deployment & Full Backup/Restore Verification

- **Architecture**: Exactly 2 main application containers (`dnu-fic-db` + `dnu-fic-web`) defined in [docker-compose.yml](file:///home/aiot-ws1/DNU-FIC/docker-compose.yml) and [Dockerfile](file:///home/aiot-ws1/DNU-FIC/Dockerfile).
- **Backup/Restore Evidence**: [backup-restore-rc3.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/backup-restore-rc3.json)
- **Verification Scripts**: [backup-restore-drill-rc3.ts](file:///home/aiot-ws1/DNU-FIC/scripts/backup-restore-drill-rc3.ts)

## 1. Real Docker Image Build & Container Runtime Verification (`DOCKER_DEPLOYMENT_ACCEPTANCE`)

| Verification Check | Execution Result | Observed Evidence |
| :--- | :---: | :--- |
| **`docker compose build web`** | **PASS** | Multi-stage `node:22-alpine` (`deps` -> `builder` -> `runner`) built cleanly in `157.7s` (`Image dnu-fic-web Built`, `43/43` routes compiled) |
| **`docker compose up -d db web`** | **PASS** | `dnu-fic-db` (`postgres:16-alpine`) healthy + `dnu-fic-web` started on `127.0.0.1:3001->3001/tcp` |
| **`GET /api/v1/health`** | **PASS** | HTTP `200`, body: `{"status":"ok","db":"connected","architecture":"v1.1-lean","stage":"1-foundation"}` |
| **Static Assets & Login UI** | **PASS** | `GET /login` -> HTTP `200`; `GET /_next/static/css/d43296348cd086c0.css` -> HTTP `200` |
| **Non-Root Container User** | **PASS** | `docker exec dnu-fic-web id` -> `uid=1001(nextjs) gid=65533(nogroup)` |
| **Prisma Linux-Musl Engine & Migrations** | **PASS** | `/app/node_modules/.prisma/client` includes `libquery_engine-linux-musl-openssl-3.0.x.so.node`; `/app/prisma/migrations` contains all `8` migrations (`0001–0008`) |
| **Restart & PostgreSQL Volume Persistence** | **PASS** | `docker compose restart web` recovered cleanly (`health_after_restart = 200`); `departments` row count unchanged (`2 -> 2`) across restart |
| **Rollback Image Tag Drill** | **PASS** | Tagged `dnu-fic-web:v1.1.0-rc.3-verify` (`sha256:55a60815...`), inspected manifest, and cleaned temporary tag cleanly |
| **Production Seed Guard** | **PASS** | `ENVIRONMENT=production NODE_ENV=production npx tsx prisma/seed.ts` exited `1` with `SECURITY_BLOCK` |

> **Operational Build Note**: Building `web` transfers local context (`1.20 GB` when local `node_modules` / `.next` exist because `.dockerignore` is minimal); for production CI builds, build from a clean git archive or add `.dockerignore` later (out of RC.3 freeze or safe housekeeping). Also note `prisma migrate deploy` must run against the DB before/during startup using migration credentials (`dnu_fic`), while the runtime `web` container uses `dnu_fic_app` in pilot/production.

## 2. Full 18-Table Backup & Restore Parity Drill (`FULL_BACKUP_RESTORE_ACCEPTANCE`)

Executed cleanly via [backup-restore-drill-rc3.ts](file:///home/aiot-ws1/DNU-FIC/scripts/backup-restore-drill-rc3.ts) on real DNU TKB workbook (`3,637` assignments) + synthetic records covering all modules:

- **PostgreSQL Custom Dump (`pg_dump -Fc -Z 6`)**: `580.46 ms`, dump size = `1,392,498` bytes.
- **PostgreSQL Restore (`pg_restore --no-owner --no-privileges`)**: `1,036.85 ms`.
- **Table Parity (`18/18` tables exact row count & SHA-256 checksum match = `true`)**:
  - `lecturers` (`6/6`), `lecturer_semester_profiles` (`6/6`), `teaching_assignments` (`3637/3637`), `import_batches` (`1/1`), `import_lineage` (`3637/3637`), `identity_reconciliation_actions` (`1/1`), `schedule_exceptions` (`1/1`), `teaching_confirmations` (`1/1`), `schedule_coordination_requests` (`1/1`), `policy_versions` (`1/1`), `survey_form_versions` (`1/1`), `survey_participation_eligibilities` (`1/1`), `survey_responses` (`1/1`), `survey_aggregates` (`1/1`), `evaluation_reviews` (`1/1`), `lecturer_self_assessments` (`1/1`), `user_sessions` (`0/0`), `audit_logs` (`2/2`).
- **Post-Restore Application Verification**:
  - `restored_health_status = 200`, `restored_faculty_api_status = 200`.
  - Golden Case `Lê Công Hiếu` post-restore: `14` rows, `135` periods, `27` sessions, `3` courses, `6` sections, Week 19 = `4` sessions / `20` periods.

## 3. Gate Verdicts

- **`DOCKER_DEPLOYMENT_ACCEPTANCE`**: **PASS**
- **`FULL_BACKUP_RESTORE_ACCEPTANCE`**: **PASS**
