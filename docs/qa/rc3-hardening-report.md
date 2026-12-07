# DNU-FIC V1.1.0-RC.3 — Final Hardening & Performance Optimization Report

- **Baseline Tag / Commit**: `v1.1.0-rc.2` (`31bd5e7`)
- **Release Candidate Tag**: **`v1.1.0-rc.3`** (`master`, `/home/aiot-ws1/DNU-FIC`)
- **Architecture**: DNU-FIC V1.1 Lean (Next.js 15.5.29 Standalone + TypeScript + Prisma 6.6.0 + PostgreSQL 16; 6 main menus, 5 Faculty 360° tabs, 2 app containers `db` + `web`).
- **Release Classification**: **Controlled Internal Pilot Ready — NOT Production Ready**

---

## 1. RC.3 Gate Matrix

| Gate | Status | Key Verified Evidence |
| :--- | :---: | :--- |
| **`PERFORMANCE_ACCEPTANCE`** | **PASS** | `3x` repeatable `c=10` (`200` reqs/endpoint/rep = `4,800` reqs): **8/8 endpoints PASS P95 targets** (`search` `28.96–38.27 ms`, `faculty_directory` `265.53–302.98 ms`, `faculty_360` `309.78–342.29 ms`, `weekly_schedule` `224.82–270.35 ms`, `dashboard_summary` `312.88–357.97 ms`, `workload_summary` `247.33–250.14 ms`, `data_quality_summary` `295.97–307.31 ms`, `excel_export` `335.18–344.51 ms`); mixed tiers `c=1..20` `0%` errors, `c=20` P95 `568.25 ms` vs `10,999.50 ms` baseline ([performance-before-after.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/performance-before-after.md)) |
| **`IDENTITY_INTEGRITY_ACCEPTANCE`** | **PASS** | `3,878` TKB rows -> `3,637` unique assignments; unresolved segregated (`3,544` K20+TKB / `3,637` TKB-only), `11` homonyms kept separate, **`auto_merged_by_name = 0`**; Golden Case `Lê Công Hiếu` (`14` rows, `135` periods, `27` sessions, `3` courses, `6` sections, Week 19 `4` sessions / `20` periods, `lecturer_id = null`, `m1_status = "UNKNOWN"`); zero unresolved leaks in global search / Faculty Directory / `RPT_VERIFIED_M1` ([identity-integrity-review.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/identity-integrity-review.md)) |
| **`DATABASE_SECURITY_ACCEPTANCE`** | **PASS** | Migration `0007` immutability trigger + RC.3 [setup-db-roles.sql](file:///home/aiot-ws1/DNU-FIC/prisma/scripts/setup-db-roles.sql) `dnu_fic_app` runtime role (`SELECT`+`INSERT` ONLY on `audit_logs`); runtime tests prove `UPDATE`/`DELETE`/`TRUNCATE`/`ALTER`/`DISABLE TRIGGER` & schema DDL rejected ([database-role-security.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/database-role-security.md)) |
| **`DEPENDENCY_SECURITY_ACCEPTANCE`** | **PASS** | `npm audit --omit=dev --json` (`0 Critical`, `3 High`, `8 Moderate`); all `11` advisories documented with lockfile versions and compensating controls without `--force` breaking upgrades ([dependency-risk-register.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-risk-register.md)) |
| **`EXPORT_AUDIT_ACCEPTANCE`** | **PASS** | `GET /api/v1/faculty/export` emits `REPORT_EXPORTED` (`FACULTY_DIRECTORY_CSV`) `AuditLog`, enforces RBAC, excludes `AD–AF`, escapes CSV formulas ([faculty/export/route.ts](file:///home/aiot-ws1/DNU-FIC/src/app/api/v1/faculty/export/route.ts)) |
| **`DOCKER_DEPLOYMENT_ACCEPTANCE`** | **PASS** | Real `docker compose build web` (`157.7s`), `dnu-fic-web` `uid=1001(nextjs)`, `/api/v1/health` `200`, static CSS `200`, `libquery_engine-linux-musl-openssl-3.0.x.so.node`, `8` migrations, restart + volume persistence verified, rollback tag + `SECURITY_BLOCK` seed guard verified ([docker-deployment-verification.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/docker-deployment-verification.md)) |
| **`FULL_BACKUP_RESTORE_ACCEPTANCE`** | **PASS** | `pg_dump -Fc -Z 6` (`580.46 ms`, `1,392,498` bytes) & `pg_restore` (`1,036.85 ms`): **`18/18` key business & security tables** match row counts & SHA-256 checksums, post-restore `/health` & `/faculty/[id]` `200`, Golden Case intact ([backup-restore-rc3.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/backup-restore-rc3.json)) |
| **`REGRESSION_ACCEPTANCE`** | **PASS** | `npm run typecheck` (`0` errors), `npm run lint` (`0` errors, `0` warnings), `npm test` (**`8/8` files, `42/42` tests, `162.13s`**), clean install `/tmp/dnu-fic-rc3-clean` (`530` packages, exit `0`), `dnu_fic_verify` `0001–0008` replay + `prisma migrate diff` (`0` drift) |
| **`VISUAL_ACCEPTANCE`** | **PASS** | Playwright Chromium Headless on rebuilt RC.3 standalone server (`http://127.0.0.1:3001`): **`4/4` viewports** (`1920x1080`, `1440x900`, `1024x768`, `390x844`) in `1.1m`, refreshed screenshots in `docs/evidence/stage-07/` |
| **`PILOT_READINESS`** | **PASS** | Controlled internal pilot ready with operational SOP ([pilot-user-guide.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/pilot-user-guide.md)) |
| **`USER_ACCEPTANCE` (`HUMAN_UAT`)** | **`PENDING_HUMAN_UAT`** | Technical checks passed; real user UAT execution and institutional signatures (`D14`) pending human testing |
| **`OFFICIAL_POLICY_ACCEPTANCE`** | **`BLOCKED`** | Decrees `D04` (M1), `D05` (workload norms), `D09` (survey threshold/questionnaire), `D10` (evaluation rubric) remain unapproved and cleanly isolated as `UNKNOWN` / `null` / `DISABLED` |
| **`PRODUCTION_READINESS`** | **`BLOCKED`** | **NO-GO FOR PUBLIC PRODUCTION** until `D04/D05/D09/D10`, Production infrastructure controls (`D12` TLS/secrets/`dnu_fic_app` runtime switch/backups), and Human UAT (`D14`) are signed off |

---

## 2. Deliverable & Artifact Index (RC.3)

- Performance: [performance-before-after.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/performance-before-after.md), [baseline-benchmark.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/baseline-benchmark.json), [after-benchmark.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/after-benchmark.json), [202612070008_rc3_perf_indexes](file:///home/aiot-ws1/DNU-FIC/prisma/migrations/202612070008_rc3_perf_indexes/migration.sql)
- Identity Integrity: [identity-integrity-review.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/identity-integrity-review.md), [identity-audit.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/identity-audit.json)
- Security & DB Roles: [database-role-security.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/database-role-security.md), [setup-db-roles.sql](file:///home/aiot-ws1/DNU-FIC/prisma/scripts/setup-db-roles.sql), [dependency-risk-register.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-risk-register.md), [rc3-hardening.test.ts](file:///home/aiot-ws1/DNU-FIC/tests/rc3-hardening.test.ts)
- Docker & Disaster Recovery: [docker-deployment-verification.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/docker-deployment-verification.md), [backup-restore-drill-rc3.ts](file:///home/aiot-ws1/DNU-FIC/scripts/backup-restore-drill-rc3.ts)
- Pilot Operations: [pilot-user-guide.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/pilot-user-guide.md)
