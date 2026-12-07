# Stage 2 Report — ExcelJS Import Pipeline & Stage 1.1 Verification (V1.1 Lean)

- **Date**: 2026-12-07
- **Branch**: `master`
- **Architecture**: Next.js 15 Full-stack + TypeScript + Prisma + PostgreSQL 16 + ExcelJS (V1.1 Lean Modular Monolith — no FastAPI, Redis, Celery, or external workers)
- **Production Readiness**: **NOT PRODUCTION READY** (`D01–D14` unconfirmed, `VISUAL_ACCEPTANCE: BLOCKED`, Stages 3–6 pending)

---

## Stage Gate Summary (Separated)

| Gate | Status | Basis / Scope |
|---|---|---|
| `FOUNDATION_VERIFICATION` | **PASS** | Clean disposable DB `dnu_fic_verify`: `prisma migrate deploy` (`0001`, `0002`) + `prisma migrate diff` (`No difference detected.`). `typecheck`, `eslint`, and Next.js production `build` verified. |
| `SECURITY_ACCEPTANCE` | **PASS** | `UserSession` revocation on `/api/v1/auth/logout`, JWT `jti` + expiry validation, login rate limiting (`429`), CSRF Origin/Host protection (`403`), cross-department IDOR/import scope isolation (`403`/`404`), disabled accounts rejected, zero `AD–AF` PII in DB/API/CSV/logs. |
| `SYNTHETIC_IMPORT_ACCEPTANCE` | **PASS** | `npm test` (`10/10` Vitest tests across `tests/stage1-foundation.test.ts` and `tests/stage2-import.test.ts`) against real PostgreSQL. |
| `REAL_DATA_ACCEPTANCE` | **PASS** | Opt-in local audit script `scripts/audit-real-tkb.ts` executed against real `.xlsx` (SHA-256 `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca`): full parse + golden metrics + DB Preview/Apply/Re-import/Rollback + PII check = `0`. |
| `VISUAL_ACCEPTANCE` | **BLOCKED** | Automated Chrome DevTools browser verification failed to connect (`DevToolsActivePort` missing at `/home/aiot-ws1/.config/google-chrome/DevToolsActivePort`). |

---

## 1. Deliverables Implemented

- **Schema & Migration (`202612070002_stage2_import_pipeline`)**:
  - Added `UserSession`, `Course`, `AcademicClass`, `CourseSection`, `Room`, `TeachingAssignment`, `ImportBatch`, `ImportRow`, `ImportLineage`, `ImportReconciliationIssue`.
- **Documentation**:
  - `docs/qa/stage-01-verification.md`
  - `docs/import-data-mapping.md`
  - `docs/import-reconciliation-rules.md`
  - Updated `docs/known-limitations.md`
- **ExcelJS Parser (`src/services/import/excel-parser.ts`)**:
  - Dynamic 2-row header mapping across all 47 columns (`A:AU`), auto-detecting and skipping row 3 column-numbering only when present (`TKB` skips row 3; `K20` starts at row 3).
  - Upload constraints (`20 MB` max, `50,000` rows max, ZIP `PK` magic bytes check, `SCHEMA_MISMATCH` 422 rejection).
  - Parses hidden rows (`row.hidden === true`) and `AutoFilter`-filtered rows.
  - Handles formula cached results (`FORMULA_NO_CACHE` warning when missing), Excel serial dates, `dd/mm/yyyy` text dates, invalid date tokens (`@`, `31/02/2027` -> `INVALID_DATE`), leading-zero `employeeCode`, and Unicode NFC normalization.
  - Drops sensitive PII columns `AD–AF` (`SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD`) prior to DTO creation.
- **Reconciliation, Apply & Rollback Service (`src/services/import/import-service.ts`)**:
  - Classifies rows into all 8 statuses: `NEW`, `UPDATED`, `UNCHANGED`, `DUPLICATE`, `CONFLICT`, `MISSING_REQUIRED_FIELD`, `UNRESOLVED_IDENTITY`, `NOT_IN_NEW_FILE`.
  - Distinguishes multi-phase assignments from true in-file duplicates; preserves `NOT_IN_NEW_FILE` records without auto-deletion; reconciles `K20` against `TKB` (`K20_ONLY`, `TKB_K20_DIFF`) without auto-merging.
  - Optimistic concurrency lock (`previewVersion` conditional `updateMany` -> `409 Conflict`), atomic `prisma.$transaction` with `ImportLineage` tracking, and compensated rollback preserving `isManuallyEdited = true`.
  - Formula-injection-escaped & PII-redacted CSV report export (`buildReconciliationCsv`).
- **API Endpoints & UI**:
  - `GET/POST /api/v1/imports`, `GET /api/v1/imports/[id]`, `POST /api/v1/imports/[id]/approve`, `POST /api/v1/imports/[id]/rollback`, `GET /api/v1/imports/[id]/report`.
  - 3-step Import Wizard UI integrated cleanly inside `/settings` → **Nhập thời khóa biểu** tab (`src/components/ImportWizardTab.tsx`).

---

## 2. Verification Results

### A. Static Checks & Build
- `npm run typecheck`: **PASS** (0 errors)
- `npm run lint`: **PASS** (0 errors; `eslint.config.mjs` updated to ignore Next.js generated `next-env.d.ts`)
- `npm run build`: **PASS** (verified offline Next.js production build)

### B. Synthetic Integration & Security Suite (`npm test` — `10/10 PASS`)
- `tests/stage1-foundation.test.ts` (`6/6 PASS`): health, auth `401`, department isolation, M1 safety, accentless Vietnamese search, lecturer self-scope, `scrypt`, session revocation, token expiry, CSRF `403`, login rate limit `429`, IDOR `404`, disabled accounts `401`.
- `tests/stage2-import.test.ts` (`4/4 PASS`):
  - Full `UPLOAD → PREVIEW → APPROVE → APPLY` workflow: hidden rows, `00123` leading zeros, multi-phase vs duplicate, same-name different-code isolation, formula cache/missing cache, invalid dates (`@`, `31/02/2027`), K20 reconciliation (`K20_ONLY`, `TKB_K20_DIFF`) without auto-append, `AD–AF` PII absence across API/DB/CSV, CSV formula injection escaping (`'=CMD('calc')`), M1 `UNKNOWN` & `standard_hours_actual = null`.
  - Re-import idempotency (`new=0, updated=0`), `NOT_IN_NEW_FILE` non-deletion, cross-semester isolation.
  - Schema rejection (`422`), invalid zip rejection (`422`), stale `preview_version` (`409`), concurrent double-approve (`200` + `409`), compensated rollback preserving `isManuallyEdited = true`, mid-transaction failure full DB rollback (`status = FAILED`).
  - RBAC (`LECTURER` `403`), cross-department import/view/approve/export isolation (`head.kt.test` `403`), CSRF cookie protection (`403`).

### C. Opt-In Real Workbook Audit (`npx tsx scripts/audit-real-tkb.ts`)
- **Source File SHA-256**: `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca` (1,055,030 bytes, read locally outside Git, zero PII logged).
- **Parse Counts**:
  - `TKB`: `3,878` data rows (`3,865` hidden rows, `hasAutoFilter = true`, `47` mapped columns, row 3 numbering skipped).
  - `K20`: `47` data rows (`skippedNumberingRow = false`, `hasAutoFilter = true`, `2,741` blank/format-only rows ignored).
  - `CNTT` rows (col `P`): `296`.
  - Blank lecturer code rows: `2,130`; distinct non-empty lecturer names: `271`.
- **Golden Cross-Check (`Lê Công Hiếu` vs `Lê Trung Hiếu`)**:
  - Row numbers: `[532, 534, 536, 548, 550, 552, 554, 600, 602, 604, 610, 612, 614, 674]` (`14` rows).
  - Planned periods sum: `135`; candidate sessions: `27`; distinct courses: `3`; distinct sections: `6`.
  - Week 19 (`2026-12-07`..`2026-12-13`): `4` sessions / `20` periods.
  - `Lê Trung Hiếu`: `13` distinct rows (never merged).
- **Database Roundtrip (`REAL_AUDIT_TEMP` ephemeral semester)**:
  - `Preview #1` (`37,224 ms`): `duplicate_count: 241`, `conflict_count: 93`, `missing_required_count: 0`, `unresolved_identity_count: 3544`, `k20_issue_count: 6`.
  - `Apply #1` (`9,703 ms`): `created_assignments: 3,637`, `status: APPLIED`.
  - `Re-import Preview #2`: `new_count: 0`, `updated_count: 0`, `unchanged_count: 3,544` (100% idempotent).
  - `Rollback #1`: `reverted_count: 3,637`, `status: ROLLED_BACK`.
  - Database `CCCD` PII check: `0` records.
