# DNU-FIC V1.1 Lean — Stage 6 QA & Release Candidate Verification Report

**Baseline Commit**: `4ceb6b5` (Stage 5 — Faculty Quality Management)  
**Target Stage**: Stage 6 — Unified Reporting Center (`Stage 6A`), Data Quality & Identity Reconciliation (`Stage 6B`), Internal Resource Coordination (`Stage 6C`), Audit Filtering, Operational Hardening, Performance & UAT Readiness (`Stage 6D`)  
**Release Classification**: **Verified Release Candidate (RC) — NOT Production Ready** (pending Stage 7 human UAT and institutional sign-off on `D04`, `D05`, `D09`, `D10`, `D12`, `D14`)  
**Architecture**: DNU-FIC V1.1 Lean (Next.js 15.5.29 Full-stack standalone, TypeScript, Prisma 6.6.0, PostgreSQL 16, ExcelJS, shadcn/ui, Tailwind CSS, Recharts, TanStack Table, TanStack Query, Playwright Chromium, Docker Compose)

---

## 1. Executive Summary & Honesty Controls

- Preserved **6 main navigation menus** (`Tổng quan`, `Giảng viên`, `Lịch & Điều phối`, `Giờ giảng & Định mức`, `Khảo sát & Đánh giá`, `Báo cáo`) plus `Cài đặt & Nguồn dữ liệu`, **5 Faculty 360° tabs**, and DNU Navy `#12365A` / Orange `#FF6900` / `#F6F8FB` tokens.
- Zero new frameworks, Redis, message queues, external PDF rendering servers, or microservice splits introduced.
- Unapproved institutional policy decisions (`D04`, `D05`, `D09`, `D10`, `D12`, `D14`) remain explicitly unconfigured / blocked (`UNKNOWN`, `null`, `DISABLED_PENDING_D09`, `DRAFT_PENDING_D10`), never coerced to zero or mocked as official policy.
- Golden Case regression (`Lê Công Hiếu` on real DNU HK2 2026–2027 workbook `3,878 + 47` rows -> `3,637` inserted assignments, `276` CNTT-scoped) remains exact: `14` rows, `135` planned periods, `27` sessions, `3` courses, `6` sections, Week 19 = `20` periods / `4` sessions, `confirmed_periods = 0`, `m1_status = "UNKNOWN"`, `planned_equivalent_hours = null`.

---

## 2. Stage 6 Acceptance Gates (15 Separated Gates)

| # | Gate | Status | Verification Evidence |
|---|---|---|---|
| 1 | `STAGE_5_REGRESSION` | **PASS** | `npm test` (Vitest): `6/6` test files, **`32/32` tests passed** in `167.89s` across Stages 1–6 |
| 2 | `PREFLIGHT_SCHEMA_CLEANLINESS` | **PASS** | Migration `202612070006_stage6_reconciliation_coordination` applied cleanly (`0001–0006`) on disposable `dnu_fic_verify`; `prisma migrate diff --exit-code` = `0` drift |
| 3 | `REPORTING_CATALOG_ACCEPTANCE` | **PASS** | All `12` standardized report templates (`RPT_*` in [report-registry.ts](file:///home/aiot-ws1/DNU-FIC/src/services/reporting/report-registry.ts)) implemented with filter validation, RBAC scope enforcement, and live TanStack Table preview on `/reports` |
| 4 | `REPORT_EXPORT_EXCEL_ACCEPTANCE` | **PASS** | `ExcelJS` two-sheet workbook (`Metadata` + `Report_Data`), `sanitizeExcelCell` neutralization of `=HYPERLINK(...)` payloads, `REPORT_EXPORTED` audit trail verified in [stage6-reporting-quality-ops.test.ts](file:///home/aiot-ws1/DNU-FIC/tests/stage6-reporting-quality-ops.test.ts) |
| 5 | `REPORT_PRINT_PDF_ACCEPTANCE` | **PASS** | Native A4 landscape `@media print` CSS verified in [globals.css](file:///home/aiot-ws1/DNU-FIC/src/app/globals.css) and `/reports` |
| 6 | `DATA_QUALITY_STATUS_ACCEPTANCE` | **PASS** | Four separated dimensions (`import_reconciliation_status`, `identity_verification_status`, `faculty_record_status`, `reporting_eligibility`) separating assignment rows vs lecturer entities ([data-quality-reconciliation.md](file:///home/aiot-ws1/DNU-FIC/docs/data-quality-reconciliation.md)) |
| 7 | `IDENTITY_RECONCILIATION_ACCEPTANCE` | **PASS** | Manual `LINK_EXISTING`, `CREATE_PROVISIONAL` (`departmentId = null` default), `REJECT_CANDIDATE`, `MARK_UNRESOLVED`, and atomic `UNDO_LINK` verified with zero auto-merge |
| 8 | `SCHEDULE_COORDINATION_ACCEPTANCE` | **PASS** | `ScheduleCoordinationRequest` (`INTERNAL_ONLY_UNSYNCED`), conflict preview, `expected_version` optimistic concurrency (`409` on stale writes), and explicit preservation of `CONFIRMED` teaching sessions verified |
| 9 | `AUDIT_IMMUTABILITY_OPS_ACCEPTANCE` | **PASS** | Filtered `/api/v1/audit` (`from`, `to`, `actor_id`, `action`, `entity_type`, `scope`, `batch_id`, `q`), PII scrubbing, and `405 AUDIT_LOG_IMMUTABLE` on `POST`/`PUT`/`PATCH`/`DELETE` verified |
| 10 | `PRODUCTION_SEED_GUARD_ACCEPTANCE` | **PASS** | [prisma/seed.ts](file:///home/aiot-ws1/DNU-FIC/prisma/seed.ts) throws `SECURITY_BLOCK` under `NODE_ENV=production` / `ENVIRONMENT=production`; verified via Vitest |
| 11 | `BUILD_BACKUP_PERFORMANCE_ACCEPTANCE` | **PASS** | `typecheck + lint + build` exit `0` (`43` routes); PostgreSQL `pg_dump` -> `pg_restore` drill verified (`dnu_fic_restore_verify` exit `0`); Stage 6 benchmark & `EXPLAIN ANALYZE` (`3.098 ms`) logged in [performance-benchmark.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/performance-benchmark.md) |
| 12 | `SECURITY_ACCEPTANCE` | **PASS** | Auth/CSRF/RBAC, `TECH_ADMIN` privacy wall, formula sanitization, `AD–AF` exclusion, `npm audit --omit=dev` (`0 Critical`) reviewed in [security-final-review.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/security-final-review.md) |
| 13 | `VISUAL_ACCEPTANCE` | **PASS** | `npm run test:e2e` Playwright Chromium headless: **`4 passed (1.1m)`** across `1920x1080`, `1440x900`, `1024x768`, `390x844` (`0` console/page/5xx/horizontal overflow errors) — see [visual-final-review.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/visual-final-review.md) |
| 14 | `REAL_DATA_ACCEPTANCE` | **CONDITIONAL / PARTIAL** | Real DNU HK2 2026–2027 TKB Excel (`3,878 + 47` rows) verified end-to-end (import, reconciliation, search, schedule, export). Official institutional HR M1 list, Workload Policy decree, Student Survey responses, and Faculty Evaluation cycles are still pending |
| 15 | `OFFICIAL_POLICY_ACCEPTANCE` | **BLOCKED** | Blocked pending formal university approval of `D04` (M1 list), `D05` (workload norms), `D09` (survey forms/thresholds), `D10` (evaluation rubric/scoring), `D12` (prod TLS/SSO hosting), and `D14` (Stage 7 UAT sign-off). System is **NOT Production Ready** |

---

## 3. Stage 6 Documentation & Operational Deliverables

- [requirements-traceability-matrix.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/requirements-traceability-matrix.md)
- [security-final-review.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/security-final-review.md)
- [performance-benchmark.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/performance-benchmark.md)
- [visual-final-review.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/visual-final-review.md)
- [data-quality-reconciliation.md](file:///home/aiot-ws1/DNU-FIC/docs/data-quality-reconciliation.md)
- [reporting-rules.md](file:///home/aiot-ws1/DNU-FIC/docs/reporting-rules.md)
- [backup-restore.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/backup-restore.md)
- [deployment-runbook.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/deployment-runbook.md)
- [rollback-runbook.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/rollback-runbook.md)
- [uat-checklist.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/uat-checklist.md)
- [known-limitations.md](file:///home/aiot-ws1/DNU-FIC/docs/known-limitations.md)
