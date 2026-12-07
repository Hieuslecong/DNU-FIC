# Changelog — DNU-FIC

## `v1.1.0-rc.3` — Final Hardening & Performance Optimization
- **perf(db)**: Add composite PostgreSQL indexes (`ix_ta_sem_status_dept`, `ix_ta_sem_status_lecturer`, `ix_schedule_exceptions_sem_assign`) in migration `202612070008_rc3_perf_indexes`.
- **perf(backend)**: Push RBAC department & lecturer filters into PostgreSQL `WHERE` in `semester-data.ts`, narrow Prisma `select` projections, eliminate duplicate bundle/conflict calculations across `faculty/[id]`, `dashboard/summary`, `data-quality-service`, `report-registry`, and `workload-service`, implement windowed `+7` day schedule expansion, and disable background React Query polling (`src/app/providers.tsx`). Achieves `9.2x–19.4x` P95 reduction across `c=1..20` (`8/8` pilot endpoints pass P95 targets across 3 repeatable `c=10` runs with `0%` errors).
- **feat(security)**: Add least-privilege runtime DB role script (`prisma/scripts/setup-db-roles.sql` / `dnu_fic_app` append-only `audit_logs`), add `REPORT_EXPORTED` audit logging to `/api/v1/faculty/export` (closing `P3-01`), bound `rate-limit.ts` buckets (`MAX_BUCKETS = 10,000`), and gate proxy IP headers behind `TRUST_PROXY === "true"`.
- **test**: Add `tests/rc3-hardening.test.ts` (4 tests covering `dnu_fic_app` role blocks, CSV export audit/RBAC, rate-limit bounds, `weekOnly` equivalence; full `8/8` Vitest suites `42/42` passing), `scripts/benchmark-rc3.ts`, `scripts/audit-identity-rc3.ts`, and `scripts/backup-restore-drill-rc3.ts` (`18/18` table SHA-256 parity).
- **docs**: Publish RC.3 hardening, before/after performance, identity integrity, DB role security, Docker verification, dependency risk register, and Vietnamese pilot operations guide.

## `v1.1.0-rc.2` — Stage 7 Independent Audit & Controlled Release
- **feat(db)**: Add PostgreSQL `BEFORE UPDATE OR DELETE` trigger `trg_audit_logs_immutable` in migration `202612070007_stage7_audit_immutability_trigger` to enforce append-only `audit_logs` at the storage layer.
- **fix(security)**: Reject cross-lecturer `?lecturer_id` queries with `403 FORBIDDEN_SCOPE` in `RPT_PUBLISHED_SURVEYS`, `RPT_EVALUATION_PROGRESS`, `RPT_WEEKLY_SCHEDULE`, and `/api/v1/schedule/coordination`.
- **fix(rbac)**: Enforce department-scope filtering (`checkBatchDepartmentAuthorization`) on `ImportBatch` listing in `RPT_TKB_RECONCILIATION` and author scoping for `{ assignmentId: null }` coordination records.
- **fix(concurrency)**: Support `expected_revision` optimistic locking (`409 CONCURRENT_MODIFICATION`) on `/api/v1/confirmations`.
- **test**: Add Stage 7 Vitest suite (`tests/stage7-uat-audit.test.ts` covering UAT-01..UAT-12 & 7-role RBAC), fix `@media print` toolbar visibility assertion in `tests/e2e/visual-smoke.spec.ts`, add load test (`scripts/loadtest-stage7.ts`) and 8-table checksum backup/restore drill (`scripts/backup-restore-drill-s7.ts`).
- **docs**: Align `docs/reporting-rules.md` and RTM to exact report IDs (`RPT_TKB_RECONCILIATION`, `RPT_DATA_QUALITY`); publish Stage 7 audit, UAT, performance, security, visual, policy (`D01–D14`), pilot, production checklists, `RELEASE_NOTES.md`, `CHANGELOG.md`, and `README.md`.

## `v1.1.0-rc.1` (`7cfcc0d`) — Stage 6 Complete
- Unified Reporting Center (12 `RPT_*` templates, two-sheet ExcelJS export with formula sanitization, A4 `@media print`), Data Quality Dashboard & manual Identity Reconciliation (`UNDO_LINK`), Internal Schedule Coordination (`INTERNAL_ONLY_UNSYNCED`, `409`), Audit filtering, and Production Seed Guard.

## Prior Stages (V1.1 Lean Foundation)
- **Stage 5 (`4ceb6b5`)**: Anonymous student survey forms & aggregates (`D09`), lecturer self-assessments, leadership review, evaluation cycles (`D10`), and `TECH_ADMIN` privacy wall.
- **Stage 4 (`11c35b3`)**: Policy-driven workload norm engine (`D05`), faculty classification (`D04` `UNKNOWN` default), teaching confirmations & weekly bulk confirmation (`D06`).
- **Stage 3 (`35318fb`)**: Schedule expansion engine (`Asia/Ho_Chi_Minh`), conflict detection, Faculty 360° 5-tab workspace, and weekly planner grid.
- **Stage 2 (`eeddbf8`)**: ExcelJS workbook parser/importer (`AD–AF` PII stripped), diff/apply lineage, rollback, and Golden Case `Lê Công Hiếu` verification.
- **Stage 1 (`979b9c3`) & Stage 0 (`82b28cc`)**: Next.js 15 + Prisma + PostgreSQL 16 foundation, authentication, CSRF/RBAC, global diacritic search (`Ctrl+K`), and DNU design tokens.
