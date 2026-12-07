# Unified Reporting & Export Rules (Stage 6A)

**Scope**: [report-registry.ts](file:///home/aiot-ws1/DNU-FIC/src/services/reporting/report-registry.ts), [excel-exporter.ts](file:///home/aiot-ws1/DNU-FIC/src/services/reporting/excel-exporter.ts), `/api/v1/reports/**`, [reports/page.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/reports/page.tsx), A4 `@media print` in [globals.css](file:///home/aiot-ws1/DNU-FIC/src/app/globals.css).

---

## 1. Official Catalog of 12 Standardized Reports (`REPORT_REGISTRY`)

| # | Report ID | Domain Scope | Key Compliance & Policy Rule |
|---|---|---|---|
| 1 | `RPT_FACULTY_SEMESTER` | Lecturer Semester Roster | Excludes `AD–AF` PII; separates `VERIFIED` vs `PROVISIONAL` vs `UNVERIFIED`; keeps `M1 = UNKNOWN` until `D04` approved |
| 2 | `RPT_VERIFIED_M1` | Verified M1 Faculty Roster | Counts only explicit `VERIFIED_M1` profiles; never auto-promotes `OTHER_CORE` or `UNKNOWN` (`D04`) |
| 3 | `RPT_ASSIGNED_PERIODS` | Assigned Planned Periods | Summarizes planned TKB periods only; distinct from confirmed hours (`D06`) |
| 4 | `RPT_CONFIRMED_PERIODS` | Teaching Confirmations | Summarizes explicit `CONFIRMED` / `PENDING_CONFIRMATION` / `DISPUTED` records (`D06`); never auto-confirms past classes |
| 5 | `RPT_WORKLOAD_NORM` | Workload Norm & Gap Comparison | Displays `null` / `"CHƯA CẤU HÌNH D05"` when no approved decree applies (`D05`); never coerces missing rules to `0` |
| 6 | `RPT_WEEKLY_SCHEDULE` | Weekly Schedule Summary | Filters by `semester_id`, optional `week_no`, `department_id`, session breakdown |
| 7 | `RPT_SCHEDULE_CONFLICTS` | Conflict Register | Lists `DEFINITE_CONFLICT` and `POTENTIAL_CONFLICT` rows (`D02`/`D07`) without mutating TKB source |
| 8 | `RPT_TKB_RECONCILIATION` | Import Reconciliation & TKB-K20 Diff | Lists `ImportBatch` source files (filtered by `checkBatchDepartmentAuthorization`), SHA-256 checksums, status, inserted/updated/skipped counts, and TKB vs K20 diffs |
| 9 | `RPT_PUBLISHED_SURVEYS` | Anonymous Survey Summary | Enforces `DISABLED_PENDING_D09` / `WITHHELD_SMALL_SAMPLE` below `minResponsesToPublish`, `ranking_disabled`, and strict self-scope (`403 FORBIDDEN_SCOPE`) (`D09`) |
| 10 | `RPT_EVALUATION_PROGRESS` | Evaluation Cycle Progress | Excludes `TECH_ADMIN` (HR privacy wall); respects `DRAFT_PENDING_D10` unless policy scoring is approved; blocks cross-lecturer IDOR for `LECTURER` (`D10`) |
| 11 | `RPT_DATA_QUALITY` | Data Quality & Identity Reconciliation | Surfaces `UNRESOLVED_IDENTITY` groups (`lecturerId = null`), reconciliation action history (`Stage 6B`), and reporting exclusion indicators |
| 12 | `RPT_EXECUTIVE_SUMMARY` | Executive Snapshot | Combines scope KPIs alongside explicit caveats on blocked institutional policies (`D04`, `D05`, `D09`, `D10`) |

---

## 2. RBAC, Privacy & Export Guarantees

- **RBAC Filtering**: `listPermittedReports(auth)` restricts report visibility per role (`TECH_ADMIN` cannot access HR evaluation/survey reports `RPT_PUBLISHED_SURVEYS` / `RPT_EVALUATION_PROGRESS` / `RPT_EXECUTIVE_SUMMARY` HR internals; `LECTURER` scoped strictly to self; `DEPT_HEAD`/`FACULTY_LEAD`/`QA_OFFICER` scoped to authorized `departmentIds`).
- **XLSX Workbook Structure**: `buildUnifiedReportWorkbook` emits two sheets via `ExcelJS`:
  1. `Metadata` — Report ID, version, semester code, filters, department scope, generated-by user, timestamp, caveats (`AD–AF PII Excluded`), and row count.
  2. `Report_Data` — Headered, styled tabular dataset.
- **CSV/Excel Formula Injection Prevention**: `sanitizeExcelCell()` prefixes strings starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single leading apostrophe (`'`) before writing cells (tested in Stage 6 with `=HYPERLINK(...)` payloads).
- **Audit Logging**: Every XLSX download through `GET /api/v1/reports/[reportId]/export` appends an immutable `AuditLog` entry with action `"REPORT_EXPORTED"`.
- **A4 PDF Print Output**: `globals.css` provides `@media print` (`@page { size: A4 landscape; margin: 12mm; }`) hiding app navigation bars and displaying formal header/metadata/table layout via browser print (`window.print()`). Dedicated binary headless PDF generation is deferred as documented in [known-limitations.md](file:///home/aiot-ws1/DNU-FIC/docs/known-limitations.md).
