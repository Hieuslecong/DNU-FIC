# Final Performance Acceptance — DNU-FIC V1.1.0-rc.2

**Test Setup**: Next.js 15.5.29 Standalone server (`node .next/standalone/server.js`, `127.0.0.1:3001`) backed by Docker PostgreSQL 16 (`dnu-fic-db`), benchmarked via [loadtest-stage7.ts](file:///home/aiot-ws1/DNU-FIC/scripts/loadtest-stage7.ts) on full imported real DNU HK2 2026–2027 workbook (`3,878` TKB + `47` K20 rows → `3,637` assignments in an isolated semester).  
**Endpoints Exercised**:
- `/api/v1/dashboard/summary`
- `/api/v1/search?q=Hieu`
- `/api/v1/faculty`
- `/api/v1/schedule/weekly`
- `/api/v1/data-quality/summary`
- `/api/v1/reports/RPT_WEEKLY_SCHEDULE`
- Plus simulated background `30s` polling (`2` ticks on `/api/v1/context` & `/api/v1/dashboard/summary`).

---

## 1. Concurrency Benchmark Results (Full 3,637-Assignment Dataset)

| Concurrency | Total Requests | Errors | Error Rate | Throughput (RPS) | P50 (ms) | P95 (ms) | P99 (ms) | DB Connections (`active / idle`) |
|---|---|---|---|---|---|---|---|---|
| **1 user** | 4 | 0 | **0%** | 1.06 | 761.40 | 2,220.82 | 2,220.82 | `1 / 8` |
| **5 users** | 20 | 0 | **0%** | 2.63 | 1,664.87 | 3,296.87 | 3,524.42 | `1 / 13` |
| **10 users** | 40 | 0 | **0%** | 3.10 | 2,969.13 | 6,315.80 | 7,530.00 | `1 / 17` |
| **20 users** | 60 | 0 | **0%** | 3.39 | 5,307.44 | 11,555.04 | 13,903.82 | `1 / 33` |

*Note*: `server_cpu_pct` and `server_rss_mb` polling fields returned `null` in script output because the sandboxed/process query filtered `ps -C node` while standalone Next.js runs as `next-server` in some environments.

---

## 2. Backup & Restore Performance (`pg_dump` / `pg_restore`)

Measured via [backup-restore-drill-s7.ts](file:///home/aiot-ws1/DNU-FIC/scripts/backup-restore-drill-s7.ts) on full domain tables + imported TKB workbook (`3,637` assignments):

- **Backup (`pg_dump -Fc -Z 6`)**: `576.25 ms` (`1,390,565` bytes ≈ `1.33 MiB`)
- **Restore (`pg_restore`)**: `1,004.98 ms` (`~1.00s`)
- **Data Integrity**: `8/8` domain table SHA-256 checksums matched `100%`, restored `/api/v1/faculty/[id]` returned `200`, and Golden Case `Lê Công Hiếu` matched identically (`14` rows, `135` periods, `27` sessions, `3` courses, `6` sections, Week 19 = `4` sessions / `20` periods).

---

## 3. Capacity Assessment & Known Bottlenecks

- **Pilot Suitability (`<= 10–20` concurrent active users)**: **PASS** (`0%` error rate across all tiers `1..20` with zero DB pool exhaustion — peak `33` idle connections under PostgreSQL default limit `100`).
- **Observed Latency Envelope**: Because `schedule/weekly`, `faculty`, and `RPT_WEEKLY_SCHEDULE` dynamically expand full semester schedule assignments in-process on a single Node.js event loop, P95 latency rises cleanly with concurrency (`2.22s` at `c=1` → `6.32s` at `c=10` → `11.56s` at `c=20`). Targeted semester schedule caching / DB pre-aggregation is deferred beyond `v1.1.0-rc.2` Feature Freeze if concurrent load grows significantly above ~20 simultaneous users.
