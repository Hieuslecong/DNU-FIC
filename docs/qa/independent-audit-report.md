# Independent System Audit Report — DNU-FIC V1.1.0-rc.2 (Stage 7)

**Audit Target**: `V1.1.0-rc.1` (`7cfcc0d`) → `V1.1.0-rc.2`  
**Audit Mode**: Feature Freeze Active (Correctness, Security, Concurrency, Clean Build & Operational Readiness)  
**Architecture**: DNU-FIC V1.1 Lean (Next.js 15.5.29 Full-stack standalone, TypeScript, Prisma 6.6.0, PostgreSQL 16, ExcelJS, shadcn/ui, Tailwind CSS, Recharts, TanStack Table, TanStack Query, Vitest, Playwright Chromium, Docker Compose)

---

## 1. Audit Scope & Clean-Room Reproduction

| Verification Check | Result | Evidence |
|---|---|---|
| Clean offline dependency install (`/tmp/dnu-fic-s7-clean`) | **PASS** | `npm ci --offline --ignore-scripts` → `CLEAN_INSTALL_OK` (exit `0`) |
| Fresh database schema replay (`0001–0007`) | **PASS** | Disposable PostgreSQL DB `dnu_fic_verify`: `prisma migrate deploy` + `prisma migrate diff --exit-code` → `0` drift |
| Static verification (`tsc --noEmit`, `eslint`, `next build`) | **PASS** | Exit `0`, `43/43` routes generated cleanly |
| Full integration & UAT Vitest suite | **PASS** | `7 passed (7)` test files, **`38 passed (38)`** tests in `169.41s`, `0` skipped |
| Production dependency audit (`npm audit --omit=dev`) | **MITIGATED** | `0 Critical`, `3 High` (`postcss@8.4.31`, `sharp@0.34.5`, `zod@3.24.3`), `8 Moderate`, `total: 11` |
| Architecture & dependency discipline | **PASS** | Zero extra services, no Redis/Python/message broker/ECharts/external calendar packages added |

---

## 2. Independent Audit Findings & Remediation Summary

- **`P0` (Critical / Blocker)**: **0 findings**
- **`P1` (High / Remediated before RC.2)**: **3 findings + concurrency hardening fixed and regression-tested**
  1. **`P1-01` — Database-level `audit_logs` immutability gap**: Although `/api/v1/audit` returned `405 AUDIT_LOG_IMMUTABLE`, direct SQL `UPDATE`/`DELETE` against `audit_logs` was previously unguarded at the PostgreSQL layer. Fixed via migration [202612070007_stage7_audit_immutability_trigger](file:///home/aiot-ws1/DNU-FIC/prisma/migrations/202612070007_stage7_audit_immutability_trigger/migration.sql) adding trigger `trg_audit_logs_immutable` (`prevent_audit_log_mutation()` raising `AUDIT_LOG_IMMUTABLE`). Verified via SQL `UPDATE`/`DELETE` rejection tests in [stage7-uat-audit.test.ts](file:///home/aiot-ws1/DNU-FIC/tests/stage7-uat-audit.test.ts).
  2. **`P1-02` — Cross-lecturer query parameter override on report previews**: In [report-registry.ts](file:///home/aiot-ws1/DNU-FIC/src/services/reporting/report-registry.ts), `RPT_PUBLISHED_SURVEYS`, `RPT_EVALUATION_PROGRESS`, and `RPT_WEEKLY_SCHEDULE` previously allowed a `LECTURER`-only user passing `?lecturer_id=<other>` to override `auth.user.lecturerId` cleanly or receive mis-scoped output. Remediated so mismatched `?lecturer_id` explicitly returns `forbidden: true` (`403 FORBIDDEN_SCOPE`).
  3. **`P1-03` — Cross-department `ImportBatch` visibility & coordination `LECTURER` scope gap**:
     - Filtered `ImportBatch` rows in `RPT_TKB_RECONCILIATION` via `checkBatchDepartmentAuthorization(b.summaryJson, deptIds)`.
     - Hardened [coordination/route.ts](file:///home/aiot-ws1/DNU-FIC/src/app/api/v1/schedule/coordination/route.ts) and [coordination-service.ts](file:///home/aiot-ws1/DNU-FIC/src/services/schedule/coordination-service.ts) so `LECTURER` users with a foreign `?lecturer_id` receive `403 FORBIDDEN_SCOPE`, use a safe `NIL_UUID` fallback when unlinked, and only see orphan (`assignmentId: null`) coordination requests authored by `params.auth.user.id`.
  4. **Concurrency Hardening (`TeachingConfirmation`)**: Added optional `expected_revision` check to [confirmations/route.ts](file:///home/aiot-ws1/DNU-FIC/src/app/api/v1/confirmations/route.ts) returning `409 CONCURRENT_MODIFICATION` on stale overwrites, verified in UAT-06.
- **`P2` (Medium — 1 Fixed, 2 Accepted for RC.2)**: **3 findings** (doc/code `RPT_*` ID mismatch resolved in [reporting-rules.md](file:///home/aiot-ws1/DNU-FIC/docs/reporting-rules.md) and RTM; in-memory `rate-limit.ts` accepted per ADR V1.1 Lean single-node scope; non-major `High` prod advisories mitigated).
- **`P3` (Low — Accepted)**: **1 finding** (`GET /api/v1/faculty/export` CSV download lacks `REPORT_EXPORTED` audit entry while still enforcing RBAC, `AD–AF` exclusion, and formula escaping).

---

## 3. Data Integrity & Honesty Verification

- **Real Workbook Reconciliation (`HK2 2026–2027`)**: `3,878` TKB rows + `47` K20 rows → `3,637` assignments in DB, `276` CNTT-scoped assignments, `3,544 UNRESOLVED_IDENTITY` rows kept strictly `lecturer_id = null`, `93 CONFLICT` flags preserved.
- **Golden Case (`Lê Công Hiếu`)**: Re-verified after DB backup & restore: `14` source rows, `135` assigned periods, `27` scheduled sessions, `3` courses, `6` sections, Week 19 = `4` sessions / `20` periods, `m1_status = "UNKNOWN"`, `planned_equivalent_hours = null`.
- **Policy Honesty Boundaries**: All unapproved university decisions (`D04`, `D05`, `D09`, `D10`, `D12`, `D14`) remain explicitly unconfigured (`UNKNOWN`, `null`, `POLICY_NOT_CONFIGURED`, `DISABLED_PENDING_D09`, `DRAFT_PENDING_D10`).

---

## 4. Audit Verdict

- **`V1.1.0-rc.2`** passes all technical correctness, security, regression, backup/restore, and visual acceptance checks for **Controlled Staging / Internal Pilot**.
- **NOT Production Ready**: Remains gated behind human UAT sign-off (`D14`) and institutional approvals (`D04`, `D05`, `D09`, `D10`, `D12`).
