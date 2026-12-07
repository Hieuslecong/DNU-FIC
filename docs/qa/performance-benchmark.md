# Stage 6 Performance Benchmark Report — DNU-FIC V1.1 Lean

**Benchmark Script**: [scripts/benchmark-stage6.ts](file:///home/aiot-ws1/DNU-FIC/scripts/benchmark-stage6.ts)  
**Dataset**: Real DNU HK2 (2026–2027) TKB Workbook (`3,878` TKB rows + `47` K20 rows -> `3,637` inserted assignments, `276` CNTT-scoped; loaded into a temporary disposable semester deleted cleanly at script end).  
**Environment**: Local PostgreSQL 16 (`127.0.0.1:54322`) + Next.js App route handlers invoked in-process via `tsx`.

---

## 1. End-to-End Route & Service Latency

| Operation | HTTP Status | Observed Duration | Result Notes |
|---|---:|---:|---|
| Excel Import Upload + Parse (`3,878` TKB + `47` K20) | `201` | `35,782.19 ms` | Full ExcelJS parsing, formula/header checks, normalization & reconciliation preview |
| Excel Import Approve + Apply DB (`3,637` rows) | `200` | `8,590.41 ms` | Transactional Prisma bulk insert + batch audit trail |
| Global Search (`?q=Hieu`) | `200` | `23.95 ms` | Unaccented/diacritic-insensitive indexed lookup |
| Faculty Directory Query | `200` | `881.18 ms` | Scoped aggregation across imported semester assignments |
| Faculty 360° Detail | `200` | `1,703.16 ms` | Full 5-tab detail payload (workload, schedule, M1, survey/eval guards) |
| Weekly Schedule Planner (`week_no=19`) | `200` | `766.30 ms` | Weekly grid + conflict flags + coordination state |
| Executive Dashboard Summary | `200` | `1,582.46 ms` | KPI cards, weekly chart series, alerts, department summary |
| Data Quality Summary (`3,544` unresolved rows) | `200` | `1,341.70 ms` | Grouped raw unresolved candidates + 4 status dimensions |
| Export XLSX (`RPT_WEEKLY_SCHEDULE`, week 19) | `200` | `853.19 ms` | `7,875` bytes ExcelJS workbook (`Metadata` + `Report_Data`) + AuditLog |

---

## 2. Node.js Memory & PostgreSQL Query Plan (`EXPLAIN ANALYZE`)

- **Node.js Process Memory (Peak Observed at Script Completion)**: `rss = 964.34 MB`, `heapUsed = 207.64 MB` (including full `3,878`-row ExcelJS workbook buffer lifecycle).
- **PostgreSQL Index Usage (`EXPLAIN ANALYZE` over `3,637` semester rows)**:
  - Plan: `Index Scan using ix_ta_semester_dept on teaching_assignments`
  - Planning Time: `0.058 ms`
  - Execution Time: `3.098 ms`
- **Cleanup**: Disposable benchmark `Semester` and `ImportBatch` rows were deleted cleanly after measurement (`dnu_fic` returned to pre-benchmark seeded baseline).
