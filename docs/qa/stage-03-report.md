# Stage 3 Acceptance Report — DNU-FIC V1.1 Lean

- **Date**: 2026-12-07
- **Branch**: `master`
- **Baseline**: `eeddbf8`
- **Architecture**: Next.js 15 (`15.5.29`) + TypeScript + Prisma + PostgreSQL 16 + ExcelJS + shadcn/ui + Tailwind CSS v4 + Recharts + TanStack Table + TanStack Query (30s polling) + CSS sticky Weekly Resource Planner
- **Production Readiness**: **NOT PRODUCTION READY** (`D01–D14` institutional policy decisions remain unconfirmed; Stage 4 Workload Engine, Stage 5 Surveys/Evaluations, and UAT pending)

---

## Acceptance Gates (Separated)

| Gate | Status | Verified Evidence |
|---|---|---|
| `BROWSER_SMOKE_TEST` | **PASS** | Playwright Chromium headless launched across `1920×1080`, `1440×900`, `1024×768`, `390×844` (`4/4` passed in `30.9s`) |
| `DEPENDENCY_SECURITY_ACCEPTANCE` | **PASS** | `next@15.5.29` (`0 Critical` in `npm audit --omit=dev`); `sharp` runtime mitigated (`images: { unoptimized: true }`); `zod@3.24.3` bounded; clean `npm ci --offline` reproducible (`530` packages). See [dependency-security-audit.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-security-audit.md) |
| `VISUAL_ACCEPTANCE` | **PASS** | Visually inspected captured PNGs (`docs/evidence/stage-03/`); fixed translucent `SheetContent`, mobile `390×844` search bar squeezing, and pre-login `401` console noise; re-verified `0` console/page/5xx/overflow errors. See [visual-acceptance.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/visual-acceptance.md) |
| `DATA_RECONCILIATION` | **PASS** | Full row-by-row ledger (`3,878` = `3,637` unique + `241` exact canonical duplicates; `93` re-import `CONFLICT` rows with `diffJson === null`). See [stage-02-reconciliation.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/stage-02-reconciliation.md) |
| `IMPORT_IDEMPOTENCY` | **PASS** | Canonical domain SHA-256 identical (`cacc0e432c16b271734a002e29e7fa5eb4a1fcd4e05a6a508d346cb4b0f0bb17`) after re-import |
| `ROLLBACK_INTEGRITY` | **PASS** | All 7 rollback scenarios tested and passing (`tests/stage2-import.test.ts`), including manual edit protection, superseded batch preservation, related `ScheduleException` preservation, concurrent locks, and mid-tx DB rollback |
| `FACULTY_DIRECTORY_ACCEPTANCE` | **PASS** | DB-backed TanStack Table, accent/accentless Vietnamese search, M1/dept/semester/week filters, sort by `assigned_periods`, column visibility, RBAC CSV export, and Quick Profile Drawer |
| `FACULTY_360_ACCEPTANCE` | **PASS** | All 5 tabs preserved (`Tổng quan`, `Lịch & Công tác`, `Giờ giảng` planned-periods breakdown + Recharts, `Khảo sát` disabled pending D09, `Đánh giá` draft pending D10); dynamic semester switching |
| `SCHEDULE_ENGINE_ACCEPTANCE` | **PASS** | Date-only `Asia/Ho_Chi_Minh` expansion (`schedule-engine.ts`), LT/TH/COMBINED phases, `HOLIDAY`/`CANCELLED`/`RESCHEDULED`/`MAKEUP` exceptions (`ScheduleException`), never auto-completes past sessions |
| `CONFLICT_DETECTION_ACCEPTANCE` | **PASS** | Detects `LECTURER_CONFLICT`, `ROOM_CONFLICT`, `CLASS_CONFLICT`, `INVALID_SCHEDULE_RULE`, `DUPLICATE_CANDIDATE`, distinguishing `DEFINITE_CONFLICT` vs `POTENTIAL_CONFLICT` (D02) without mutating source data |
| `REAL_DATA_ACCEPTANCE` | **PASS** | Golden Case `Lê Công Hiếu` verified via `excel-parser.ts` + `schedule-engine.ts` + PostgreSQL (`14` rows, `135` planned periods, `27` sessions, `3` courses, `6` sections, Week 19 = `4` sessions / `20` periods matching Tue 08/12 Sáng/Chiều, Wed 09/12 Chiều, Thu 10/12 Chiều; distinct from `Lê Trung Hiếu` `13` rows) |
| `REGRESSION_ACCEPTANCE` | **PASS** | `npm run typecheck` (`0` errors), `npm run lint` (`0` errors, `0` warnings), `npm run build` (`25/25` routes), `npm test` (`3/3` files, `13/13` tests PASS), `npm run test:e2e` (`4/4` PASS), disposable DB migrations `0001–0003` clean (`No difference detected.`) |

---

## Remaining Open Items Before Stage 4 (Workload Engine) & Production
- Institutional policy sign-off required for `D01–D14` (especially `D04` verified M1 roster & `D05` standard-hour conversion formulas/targets).
- Stage 4 (Workload Policy Engine), Stage 5 (Surveys & Dean Evaluation), Stage 6 (Reports PDF/Excel & Production Hardening / TLS reverse proxy) remain scheduled in subsequent stages.
