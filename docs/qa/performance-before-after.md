# DNU-FIC V1.1.0-RC.3 — Performance Optimization Report (Before vs After)

- **Workload Dataset**: Real DNU TKB workbook (`3,878` TKB rows + `47` K20 baseline -> `3,637` unique `teaching_assignments` in active temporary benchmark semester).
- **Target Architecture**: Unchanged V1.1 Lean (Next.js 15 Standalone + TypeScript + Prisma + PostgreSQL 16; ZERO Redis, workers, or new libraries).
- **Evidence Files**:
  - RC.2 Baseline (`31bd5e7`, `--per-ep=30 --reps=3`): [baseline-benchmark.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/baseline-benchmark.json)
  - RC.3 After (`--per-ep=200 --reps=3`): [after-benchmark.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/after-benchmark.json)

## 1. Root-Cause Bottlenecks Proven in RC.2 Baseline

1. **Missing SQL Scope/Lecturer Pushdown & Wide Relation Hydration (`loadSemesterScheduleBundle`)**: Every endpoint call fetched all `3,637` active assignments across all departments with 5 wide Prisma `include` joins (`~771 ms` single-call vs `~22 ms` SQL-scoped `select`), then discarded out-of-scope departments/lecturers in Node.js memory.
2. **Duplicate Full-Semester Bundle & Conflict Passes**:
   - `GET /api/v1/faculty/[id]` called `loadSemesterScheduleBundle` once directly and a second time inside `computeSemesterWorkloadReport`.
   - `GET /api/v1/dashboard/summary` called `loadSemesterScheduleBundle` twice (`~5,600 ms` P95 at `c=10`).
   - `computeDataQualitySummary` queried all `3,637` assignments twice AND executed `detectScheduleConflicts` twice (`~5,446 ms` P95).
3. **Full-Semester Expansion & Locale Sorting**: `schedule-engine.ts` stepped day-by-day (`cur.setUTCDate(+1)`) across all 12 academic weeks even for single-week UI requests and sorted sessions using slow ICU `localeCompare`.
4. **Polling Overhead**: React Query client defaulted to background polling/focus refetches (`src/app/providers.tsx`).

## 2. Structural Optimizations Applied (V1.1 Lean Compliant)

- **Composite PostgreSQL Indexes** ([migration 202612070008_rc3_perf_indexes](file:///home/aiot-ws1/DNU-FIC/prisma/migrations/202612070008_rc3_perf_indexes/migration.sql)): Added `(semester_id, status, department_id)` and `(semester_id, status, lecturer_id)` on `teaching_assignments`, plus `(semester_id, assignment_id)` on `schedule_exceptions`.
- **SQL Pushdown + Narrow Projections** ([semester-data.ts](file:///home/aiot-ws1/DNU-FIC/src/services/schedule/semester-data.ts)): Pushed RBAC `authorizedDepartmentIds()` and `lecturerIdFilter` into PostgreSQL `WHERE` (while keeping JS defense-in-depth checks) and switched to targeted `select` columns.
- **Preloaded Bundle Reuse & Single-Pass Analytics**: Passed `preloadedBundle` + `lecturerIdFilter` from [faculty/[id]/route.ts](file:///home/aiot-ws1/DNU-FIC/src/app/api/v1/faculty/[id]/route.ts), [dashboard/summary/route.ts](file:///home/aiot-ws1/DNU-FIC/src/app/api/v1/dashboard/summary/route.ts), [report-registry.ts](file:///home/aiot-ws1/DNU-FIC/src/services/reporting/report-registry.ts), and [workload-service.ts](file:///home/aiot-ws1/DNU-FIC/src/services/workload/workload-service.ts); eliminated duplicate assignment query & duplicate conflict detection in [data-quality-service.ts](file:///home/aiot-ws1/DNU-FIC/src/services/quality/data-quality-service.ts).
- **Windowed + +7-Day Schedule Expansion** ([schedule-engine.ts](file:///home/aiot-ws1/DNU-FIC/src/services/schedule/schedule-engine.ts)): Jumped directly `+7` days after matching the target weekday, added optional `windowStartDate`/`windowEndDate` (while preserving cross-week reschedules targeting the window via `rescheduledIntoWindowByAssignment`), and replaced `localeCompare` with deterministic UTF-16 comparisons.
- **Client Polling Hygiene** ([providers.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/providers.tsx)): Disabled background interval/focus refetches (`refetchIntervalInBackground: false`, `refetchOnWindowFocus: false`, `staleTime: 15_000`).

## 3. Mixed Concurrency Tier Sweep (`1 -> 5 -> 10 -> 20` Users, All 8 Endpoints)

| Tier | Baseline P50 / P95 / P99 | After P50 / P95 / P99 | Baseline RPS | After RPS | Speedup (P95) | Error Rate |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `c=1` | `716.05` / `1549.08` / `1549.08 ms` | `128.82` / **`168.41`** / `168.41 ms` | `1.32` | **`8.63`** | **9.2x** | `0%` |
| `c=5` | `1856.74` / `3427.56` / `3431.69 ms` | `207.87` / **`245.60`** / `254.24 ms` | `2.11` | **`23.57`** | **14.0x** | `0%` |
| `c=10` | `2790.86` / `5460.32` / `5714.23 ms` | `274.42` / **`379.64`** / `402.56 ms` | `2.83` | **`35.36`** | **14.4x** | `0%` |
| `c=20` | `5328.19` / `10999.50` / `11037.35 ms` | `448.80` / **`568.25`** / `588.71 ms` | `3.07` | **`43.81`** | **19.4x** | `0%` |

## 4. Repeatable Pilot Benchmark (`c=10`, 3 Repeats x 200 Requests per Endpoint = 4,800 Requests)

| Endpoint | Target P95 | Baseline P95 (Rep 1 / 2 / 3) | After P50 (Rep 1 / 2 / 3) | After P95 (Rep 1 / 2 / 3) | After P99 (Rep 1 / 2 / 3) | Queries (`After`) | Payload (`KB`) | Verdict (All 3 Reps) |
| :--- | :---: | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| `search` | `<= 300 ms` | `65.95` / `55.98` / `55.10 ms` | `24.52` / `26.18` / `19.04 ms` | **`36.09`** / **`38.27`** / **`28.96 ms`** | `53.31` / `44.71` / `35.56 ms` | `3` | `0.00` | **PASS** |
| `faculty_directory` | `<= 700 ms` | `2845.26` / `2826.00` / `2912.62 ms` | `276.94` / `259.29` / `253.09 ms` | **`302.98`** / **`280.69`** / **`265.53 ms`** | `351.77` / `288.00` / `269.62 ms` | `6` | `3.75` | **PASS** |
| `faculty_360` | `<= 1000 ms` | `5689.12` / `5506.37` / `5893.42 ms` | `314.59` / `294.32` / `292.40 ms` | **`342.29`** / **`324.61`** / **`309.78 ms`** | `347.38` / `329.13` / `314.97 ms` | `13` | `3.41` | **PASS** |
| `weekly_schedule` | `<= 1500 ms` | `2783.51` / `2801.88` / `2883.25 ms` | `241.11` / `212.10` / `207.24 ms` | **`270.35`** / **`238.47`** / **`224.82 ms`** | `308.29` / `256.77` / `243.27 ms` | `6` | `117.36` | **PASS** |
| `dashboard_summary` | `<= 1500 ms` | `5534.09` / `5591.93` / `5779.77 ms` | `309.78` / `295.03` / `285.53 ms` | **`357.97`** / **`325.17`** / **`312.88 ms`** | `367.82` / `329.79` / `330.18 ms` | `10` | `9.49` | **PASS** |
| `workload_summary` | `<= 1500 ms` | `2858.21` / `2907.31` / `2811.70 ms` | `227.90` / `224.17` / `224.29 ms` | **`249.17`** / **`250.14`** / **`247.33 ms`** | `255.83` / `255.31` / `253.73 ms` | `8` | `7.90` | **PASS** |
| `data_quality_summary` | `<= 2000 ms` | `5446.47` / `4576.37` / `5056.12 ms` | `275.18` / `274.49` / `273.41 ms` | **`295.97`** / **`296.97`** / **`307.31 ms`** | `312.96` / `318.85` / `318.53 ms` | `9` | `22.92` | **PASS** |
| `excel_export` | `<= 5000 ms` | `2943.15` / `2996.72` / `2922.68 ms` | `319.43` / `309.88` / `296.63 ms` | **`344.51`** / **`343.03`** / **`335.18 ms`** | `355.57` / `349.77` / `345.64 ms` | `6` | `12.97` | **PASS** |

- **PostgreSQL `EXPLAIN ANALYZE` (`After`)**: `teaching_assignments` active semester scan = `4.155 ms`; `lecturers` ILIKE search = `0.067 ms`.
- **Measurement Transparency Note**:
  - In `baseline-benchmark.json`, `query_counts` logged `0` because the RC.2 runner's `$on("query")` hook did not bind to the active `PrismaClient` singleton; this was fixed in RC.3 `scripts/benchmark-rc3.ts` via direct Prisma delegate wrapping (`query_counts` above range `3–13` queries/request, confirming zero N+1 query storms).
  - In both JSON files, `getStandaloneServerStats()` matched an older idle `next-server` PID `1378224` (`162.79 MB`) via `ps` substring order rather than the benchmarked `PORT=3001` process, so live burst CPU% for `task-2300` is not claimed from that field.

## 5. Gate Verdict

- **`PERFORMANCE_ACCEPTANCE`**: **PASS** — All 8 pilot endpoints meet every latency target across 3 repeatable steady-state runs (`c=10`, `200` reqs/endpoint/repeat, `0%` errors), and mixed `c=20` burst P95 holds at `568.25 ms` with `0%` errors.
