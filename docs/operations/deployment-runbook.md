# Deployment Runbook — DNU-FIC V1.1 Lean

**Architecture**: Two-container Docker Compose deployment (`db`: `postgres:16-alpine`, `web`: Next.js 15.5.29 standalone) defined in [docker-compose.yml](file:///home/aiot-ws1/DNU-FIC/docker-compose.yml) and `Dockerfile`.

---

## 1. Pre-Deployment Security & Environment Checklist

1. **Secrets & Environment**:
   - Configure `.env` outside Git with strong random `AUTH_SECRET` (`>= 32` random bytes) and non-default `POSTGRES_PASSWORD`.
   - Set `ENVIRONMENT=production` (or `staging` before institutional UAT sign-off).
   - Never copy demo credentials, `.xlsx` TKB workbooks, or database dumps into the repository or container image.
2. **Production Seed Guard (`prisma/seed.ts`)**:
   - [seed.ts](file:///home/aiot-ws1/DNU-FIC/prisma/seed.ts) explicitly aborts (`SECURITY_BLOCK`) if `NODE_ENV === "production"` or `ENVIRONMENT === "production"` (unless `ALLOW_DEMO_SEED_IN_NON_PROD=YES_I_UNDERSTAND` is explicitly set in non-prod staging). Production hosts must provision real administrative accounts securely outside the demo seeder.
3. **TLS Reverse Proxy (`D12`)**:
   - Bind `web` (`127.0.0.1:3001`) behind Nginx / Caddy / Traefik terminating TLS (`https://`) and forwarding `X-Forwarded-Proto: https` so session cookies enable `Secure` (`shouldUseSecureCookie`).
4. **Institutional Policy Sign-Off (`D04`, `D05`, `D09`, `D10`, `D12`, `D14`)**:
   - Before declaring Production Ready, institutional owners must sign off [uat-checklist.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/uat-checklist.md) and configure approved M1 classification, workload norm decrees, survey forms, and evaluation criteria in `Cài đặt & Nguồn dữ liệu`.

---

## 2. Standard Two-Container Build & Startup

```bash
# 1. Build standalone web image and start PostgreSQL
docker compose up -d db
docker compose build web

# 2. Apply pending Prisma schema migrations safely (never use `db push --force-reset`)
docker compose run --rm web npx prisma migrate deploy
docker compose run --rm web npx prisma migrate status

# 3. Start web service and monitor healthcheck
docker compose up -d web
docker compose ps
```

---

## 3. Post-Deploy Health Verification

- `docker compose ps` shows both `dnu-fic-db` and `dnu-fic-web` as `(healthy)`.
- `GET http://127.0.0.1:3001/api/v1/health` returns HTTP `200 OK` with live PostgreSQL query check.
- `stop_grace_period: 30s` and `json-file` log rotation (`20m` x `5` files) are active on `dnu-fic-web`.
- Verify anonymous requests to `/api/v1/reports` or `/api/v1/audit` return `401 UNAUTHENTICATED`, and `POST`/`DELETE` on `/api/v1/audit` returns `405 AUDIT_LOG_IMMUTABLE`.
