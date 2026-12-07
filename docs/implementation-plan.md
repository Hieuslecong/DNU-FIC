# Implementation Plan & Requirement Traceability — DNU-FIC V1.1

## 1. Staged Delivery Roadmap (Next.js Full-Stack + Prisma + PostgreSQL)
| Stage | Name | Key Deliverables | Gate Test IDs | Status |
|---|---|---|---|---|
| 0 | Discovery & ADR | Spec audit, Kiranism audit, ADR-002, Dependency Inventory, V1.1 architecture | Baseline docs & git | Done |
| 1 | Foundation | 2-container Compose, Prisma schema/migrations, `scryptSync`/`jose` auth & RBAC, 6-menu + 5-tab UI | `tsc`, `lint`, `build`, `vitest` | In Progress |
| 2 | Import Pipeline | ExcelJS 47-col parser (incl. hidden rows), K20 aux diff, staging/diff/approval, rollback | T01–T08, T52 | Pending |
| 3 | Faculty & Weekly Planner | Accentless search, 5-tab profile, schedule expansion, CSS-Grid weekly matrix, conflicts | T09–T20 | Pending |
| 4 | Workload & Confirmations | Versioned policy engine, ledger, reductions, confirmations, forecast vs cap | T21–T27 | Pending |
| 5 | Action Dashboard & Freshness | 4 KPIs drilldown, Recharts weekly charts, TanStack Query polling (15–30s) / optional SSE | T28–T32 | Pending |
| 6 | Coordination | Assignment proposals, preflight check, optimistic concurrency (`409`), candidate availability | T33–T34 | Pending |
| 7 | Quality Management | Survey campaigns, one-use tokens, suppression thresholds, versioned review workflow | T35–T40 | Pending |
| 8 | Reporting, Security & Ops | ExcelJS scoped export, formula escaping, audit viewer, perf & backup/restore drill | T41–T52 | Pending |
| 9 | Pilot / UAT & Release | Clean DB build, full regression, real-source audit (opt-in), UAT sign-off | Release Gate | Pending |

## 2. Requirement Traceability Matrix (FR/BR/NFR -> V1.1 Module -> Test)
| Req ID | Priority | V1.1 Backend (`src/app/api/v1/`, `src/services/`) | V1.1 Frontend (`src/app/`, `src/components/`) | Target Tests |
|---|---|---|---|---|
| FR-01 | P0 | `/api/v1/semesters`, `prisma/schema.prisma` | `SemesterContext`, `/settings` | T11, Stage 1 integration |
| FR-02 | P0 | `/api/v1/search`, `/api/v1/faculty`, `src/lib/vietnamese.ts` | `GlobalSearch`, `/faculty`, `/faculty/[id]` | T08, T09 |
| FR-03 | P0 | `/api/v1/faculty/[id]/semester-profile` | `/faculty` M1 filter, `/settings` | T10, T11 |
| FR-04 | P0 | `/api/v1/imports/*`, `exceljs` parser | `/settings` 4-step Import Wizard | T01–T07, T52 |
| FR-05..07 | P0 | `/api/v1/schedule/*`, `src/services/schedule-engine.ts` | `/schedule` CSS-Grid Matrix, Conflict Center | T12–T20 |
| FR-08..09 | P0 | `/api/v1/workload/*`, `src/services/workload-engine.ts` | `/workload`, `/faculty/[id]?tab=workload` | T21–T27 |
| FR-10..11 | P0 | `/api/v1/dashboard` | `/dashboard`, TanStack Query polling/SSE | T28–T32 |
| FR-12..14 | P0/P1 | `/api/v1/calendar/*`, `/api/v1/assignments/*` | `/schedule` Calendar & Assignments | T19–T22, T33–T34 |
| FR-15..18 | P1 | `/api/v1/surveys/*`, `/api/v1/evaluations/*` | `/quality`, `/faculty/[id]?tab=survey,evaluation` | T35–T40 |
| FR-19..21 | P0/P1 | `/api/v1/reports/*`, `/api/v1/audit`, `src/lib/auth.ts` | `/reports`, `/settings` Audit | T41–T52 |
