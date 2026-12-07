# Pilot Release Runbook — DNU-FIC V1.1.0-rc.2 (Controlled Staging / Internal Pilot)

**Target Scope**: Internal Faculty Pilot (`CNTT` / Selected Stakeholders) on controlled host with `127.0.0.1` reverse proxy or internal VPN/TLS boundary.  
**Classification**: Staging / Pilot Release Candidate (**NOT Public Production**).

---

## 1. Pre-Flight Checklist

1. Confirm checkout is exactly tag **`v1.1.0-rc.2`** on `master` with clean working tree (`git status --short`).
2. Prepare `.env` on the pilot host with:
   - `DATABASE_URL` pointing to dedicated PostgreSQL 16 instance (`dnu_fic` database).
   - Strong random `AUTH_SECRET` (`>= 32` bytes).
   - `ENVIRONMENT=staging` or `production` (note: demo seeding via `prisma/seed.ts` intentionally throws `SECURITY_BLOCK` if `NODE_ENV=production` or `ENVIRONMENT=production`; provision real pilot users directly or seed in controlled staging before switching `ENVIRONMENT=production`).
   - `TZ=Asia/Ho_Chi_Minh`.
3. Verify Docker Compose configuration cleanly:
   ```bash
   docker compose config > /dev/null
   ```

---

## 2. Deployment & Migration Steps

1. **Start / verify PostgreSQL 16 (`dnu-fic-db`)**:
   ```bash
   docker compose up -d db
   ```
2. **Apply Database Migrations (`0001–0007` including audit log immutability trigger)**:
   ```bash
   npx prisma migrate deploy
   ```
   *(Optional drift sanity check)*:
   ```bash
   npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --exit-code
   ```
3. **Build & Launch Web Service**:
   - Either via Docker Compose (`docker compose up -d --build web`) when outbound registry/base image `node:22-alpine` is permitted, OR host Node 22 standalone:
   ```bash
   npm ci --omit=dev
   npm run build
   cp -r .next/static .next/standalone/.next/static
   NODE_ENV=production PORT=3001 HOSTNAME=127.0.0.1 node .next/standalone/server.js
   ```
4. **Health Check & Smoke**:
   - Confirm `GET http://127.0.0.1:3001/api/v1/health` returns `200`.
   - Log in with pilot `FACULTY_LEAD` / `ACADEMIC_STAFF` account, verify target semester status, and confirm `D04`/`D05`/`D09`/`D10` notices reflect unapproved/unknown defaults cleanly.

---

## 3. Pilot Guardrails & Backup Schedule

- **Before every TKB Excel upload or policy change**, capture a PostgreSQL custom-format snapshot (`pg_dump -Fc -Z 6`) per [backup-restore.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/backup-restore.md).
- **Never commit or share** raw `.xlsx` TKB files containing `AD–AF` (`SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD`) into Git or unencrypted channels.
- Record all stakeholder findings in UAT tickets mapped to [uat-checklist.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/uat-checklist.md).
- Rollback triggers (`P0` defect, unexpected 5xx spike, schema mismatch): follow [rollback-runbook.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/rollback-runbook.md) and `pg_restore` onto pre-change snapshot.
