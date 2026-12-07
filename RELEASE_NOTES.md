# Release Notes — DNU-FIC `V1.1.0-rc.3`

**Release Tag**: `v1.1.0-rc.3` (from `v1.1.0-rc.2` / `31bd5e7`)  
**Classification**: **Controlled Staging / Internal Pilot Release Candidate** *(NOT Production Ready)*  
**Platform Stack**: Next.js 15.5.29 (Standalone), TypeScript, Prisma 6.6.0, PostgreSQL 16, ExcelJS, shadcn/ui, Tailwind CSS, Recharts, TanStack Table, TanStack Query, Docker Compose.

---

## What Changed in `V1.1.0-rc.3`

### Performance Optimization (9.2x–19.4x Latency Reduction)
- **Composite Indexes (`0008`)**: Added `(semester_id, status, department_id)` & `(semester_id, status, lecturer_id)` on `teaching_assignments` plus `(semester_id, assignment_id)` on `schedule_exceptions`.
- **SQL Scope Pushdown & Narrow Projections**: Pushed RBAC department/lecturer filters directly into PostgreSQL `WHERE` in `semester-data.ts`, replaced wide `include` hydration with targeted `select`, and eliminated duplicate full-semester bundle/conflict passes across `faculty/[id]`, `dashboard/summary`, `data-quality-service`, and `workload-service`.
- **Windowed +7-Day Schedule Expansion & Polling Hygiene**: Jumped `+7` days after matching weekdays, supported windowed week expansion while preserving cross-week reschedules, replaced `localeCompare` with deterministic UTF-16 sorting, and disabled background polling/refocus in `src/app/providers.tsx`.
- **Measured Pilot Results (`3x` repeatable `c=10`, `200` reqs/endpoint/rep)**: **All `8/8` endpoints PASS P95 targets** (`search` `36.09 ms`, `faculty_directory` `302.98 ms`, `faculty_360` `342.29 ms`, `weekly_schedule` `270.35 ms`, `dashboard_summary` `357.97 ms`, `workload_summary` `249.17 ms`, `data_quality_summary` `295.97 ms`, `excel_export` `344.51 ms` in Rep 1); mixed `c=20` P95 dropped from `10,999.50 ms` to `568.25 ms` (`0%` errors).

### Security, Docker & Backup Hardening
- **Least-Privilege Runtime Role (`dnu_fic_app`)**: [setup-db-roles.sql](file:///home/aiot-ws1/DNU-FIC/prisma/scripts/setup-db-roles.sql) restricts runtime DB connections to `SELECT`+`INSERT` ONLY on `audit_logs` and blocks `UPDATE`/`DELETE`/`TRUNCATE`/`ALTER`/`DISABLE TRIGGER` & schema DDL (`tests/rc3-hardening.test.ts` verified).
- **CSV Export Audit & Rate Limiter Bounds**: `/api/v1/faculty/export` logs `REPORT_EXPORTED` (`FACULTY_DIRECTORY_CSV`); `src/lib/rate-limit.ts` bounds memory (`MAX_BUCKETS = 10,000`) and gates proxy IP headers on `TRUST_PROXY === "true"`.
- **Dependency Risk Register**: Inventoried all `11` production advisories (`0 Critical`, `3 High`, `8 Moderate`) without unsafe `--force` upgrades in [dependency-risk-register.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-risk-register.md).
- **Real Docker Build & 18-Table Backup/Restore Drill**: Verified `docker compose build web` (`157.7s`), `/api/v1/health` `200`, restart persistence, `SECURITY_BLOCK` seed guard, and **`18/18` table SHA-256 parity** in `scripts/backup-restore-drill-rc3.ts`, plus `8/8` Vitest suites (`42/42` tests) and `4/4` Playwright viewports.
- **Pilot Operations Guide**: Published [pilot-user-guide.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/pilot-user-guide.md).

---

## Previous Release — `V1.1.0-rc.2`

### Security & Data Integrity Hardening
- **PostgreSQL Audit Log Trigger (`0007`)**: Enforces database-level append-only immutability on `audit_logs` (`trg_audit_logs_immutable`), rejecting direct SQL `UPDATE` and `DELETE` (`AUDIT_LOG_IMMUTABLE`).
- **RBAC / Scope Hardening**:
  - Blocked cross-lecturer `?lecturer_id=` overrides for `LECTURER`-only callers in `RPT_PUBLISHED_SURVEYS`, `RPT_EVALUATION_PROGRESS`, and `RPT_WEEKLY_SCHEDULE` (`403 FORBIDDEN_SCOPE`).
  - Added authorized-department filtering for `ImportBatch` visibility inside `RPT_TKB_RECONCILIATION`.
  - Restricted schedule coordination queries (`/api/v1/schedule/coordination`) so `LECTURER` roles receive `403 FORBIDDEN_SCOPE` on mismatched lecturer IDs and can only access their own unlinked coordination records.
- **Teaching Confirmation Optimistic Concurrency**: Added optional `expected_revision` guard on `POST /api/v1/confirmations` returning `409 CONCURRENT_MODIFICATION` on stale overwrites.

### Verification & Release Deliverables
- Automated `UAT-01..UAT-12` and full 7-role RBAC permission matrix (`38/38` Vitest tests passing across `7` test files).
- Cross-viewport Playwright Chromium acceptance (`4/4` viewports `1920x1080`, `1440x900`, `1024x768`, `390x844`) with verified A4 print CSS behavior hiding `.no-print` toolbars.
- Multi-user concurrency benchmark (`1/5/10/20` concurrent users + `30s` polling, `0%` errors) and full-state `pg_dump`/`pg_restore` 8-table SHA-256 verification.
- Complete Stage 7 Audit, Policy Approval (`D01–D14`), Pilot Release, and Production Go/No-Go documentation.

---

## Known Blockers Before Production Cutover (`NO-GO`)

1. **Unapproved Institutional Policies (`D04`, `D05`, `D09`, `D10`)**: Official M1 list, workload norms decree, survey threshold/questionnaire, and evaluation rubric weights remain intentionally unconfigured (`UNKNOWN` / `null` / `DISABLED_PENDING_*`).
2. **Human Stakeholder UAT (`D14`)**: Requires manual verification and formal signatures in [uat-checklist.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/uat-checklist.md).
3. **Production Hosting & Security Controls (`D12`)**: Requires HTTPS reverse proxy, rotated `AUTH_SECRET`, real/SSO accounts replacing demo users, offsite DB backups, and production container build.
