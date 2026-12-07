# Production Release Checklist — DNU-FIC (Go / No-Go Gate)

**Current Overall Decision**: **`NO-GO FOR PRODUCTION`** (`V1.1.0-rc.2` is approved **only** for Controlled Staging / Internal Pilot).

Production cutover MUST NOT proceed until **all 4 mandatory readiness columns** reach **PASS**:

---

## Gate 1 — Technical & Operational Readiness (`PASS in RC.2`)

- [x] **Clean Build & Type/Lint Check**: `npm run typecheck && npm run lint && npm run build` exit `0` (`43/43` routes).
- [x] **Full Automated Test Matrix**: Vitest `7/7` suites, `38/38` tests passed (`0` failures, `0` skipped), plus Playwright `4/4` viewports passed.
- [x] **Database Migrations & Audit Immutability**: Migrations `0001–0007` replay cleanly with `0` drift; `trg_audit_logs_immutable` verified at PostgreSQL layer.
- [x] **Backup & Restore Integrity Drill**: `pg_dump` / `pg_restore` verified with `8/8` table SHA-256 checksum parity and Golden Case `Lê Công Hiếu` match.
- [x] **Production Seed Protection**: `prisma/seed.ts` blocks seeding under `NODE_ENV=production` / `ENVIRONMENT=production` (`SECURITY_BLOCK`).

---

## Gate 2 — Institutional Policy Approvals (`BLOCKED — Owner Sign-Off Required`)

- [ ] **D04**: Signed M1 (permanent faculty) roster & classification policy imported and approved.
- [ ] **D05**: Approved Workload Norm Decree (`baseTargetHours`, exemptions, coefficients, caps, rounding) moved to `APPROVED` status in Policy Engine.
- [ ] **D09**: Official Student Survey form approved and small-sample threshold (`minResponsesToPublish`) ratified; pilot anonymized survey enabled.
- [ ] **D10**: Official Evaluation Rubric weights and grading tiers approved.

---

## Gate 3 — Infrastructure Security & Hosting (`BLOCKED — D12`)

- [ ] **TLS / HTTPS Termination**: Reverse proxy (Nginx/Caddy/University LB) serving `https://` with `X-Forwarded-Proto: https` and HSTS (`AUTH_SECRET` rotated from staging).
- [ ] **Edge Rate Limiting & Access**: Proxy-level rate limits configured around `/api/v1/auth/login` (supplementing in-memory `rate-limit.ts`).
- [ ] **SSO / Real User Provisioning**: Replace/remove all demo accounts, provision real RBAC user scopes (`FACULTY_LEAD`, `DEPT_HEAD`, `ACADEMIC_STAFF`, `QA_OFFICER`, `AUDITOR`, `LECTURER`, `TECH_ADMIN`), verify `TECH_ADMIN` privacy wall.
- [ ] **Automated Offsite DB Backup & Restore Drill**: Scheduled cron `pg_dump` to encrypted offsite storage verified on the actual production host.
- [ ] **Docker Web Image Built On Target Registry / Host**: `docker compose up -d --build` verified cleanly inside target production network.

---

## Gate 4 — Stakeholder Human UAT Sign-Off (`PENDING_HUMAN_UAT — D14`)

- [ ] **D14 Sign-Off**: Formal signatures collected in [uat-checklist.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/uat-checklist.md) from `FACULTY_LEAD`, `ACADEMIC_STAFF`, `QA_OFFICER`, and `TECH_ADMIN` / `AUDITOR`.
