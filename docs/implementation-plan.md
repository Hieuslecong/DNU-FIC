# Implementation Plan & Requirement Traceability — DNU-FIC V1.0

## 1. Staged Delivery Roadmap
| Stage | Name | Key Deliverables | Gate Test IDs | Status |
|---|---|---|---|---|
| 0 | Discovery & ADR | Repo audit, spec extraction, ADR-001, architecture, traceability, policy gaps | Baseline docs & git init | In Progress |
| 1 | Foundation | Compose, PostgreSQL schema/migrations, FastAPI auth/RBAC/semesters/faculty, Next.js 6-menu + 5-tab shell | Clean build, Alembic, auth +/-, routes | Pending |
| 2 | Import Pipeline | 47-col OOXML parser (incl. hidden rows), K20 aux diff, staging/diff/approval, rollback | T01–T08, T52 | Pending |
| 3 | Faculty & Weekly Planner | Accentless search, 5-tab profile, schedule expansion, resource matrix, conflict engine, calendar | T09–T20 | Pending |
| 4 | Workload & Confirmations | Versioned policy engine, ledger, reductions, confirmations, forecast vs cap | T21–T27 | Pending |
| 5 | Action Dashboard & Realtime | 4 KPIs drilldown, weekly charts, transactional outbox, SSE, freshness/stale | T28–T32 | Pending |
| 6 | Coordination | Assignment proposals, preflight check, concurrency locking (`409`), candidate availability | T33–T34 | Pending |
| 7 | Quality Management | Survey campaigns, one-use tokens, suppression thresholds, versioned review workflow | T35–T40 | Pending |
| 8 | Reporting, Security & Ops | Scoped Excel/CSV/PDF exports, formula escaping, audit viewer, perf/restore drill | T41–T52 | Pending |
| 9 | Pilot / UAT & Release | Clean DB build, full regression, real-source audit (opt-in), UAT sign-off | Release Gate | Pending |

## 2. Requirement Traceability Matrix (FR/BR/NFR -> Module -> Test)
| Req ID | Priority | Backend Module | Frontend Route / Component | Target Tests |
|---|---|---|---|---|
| FR-01 | P0 | `modules/semesters` | `SemesterContext`, `/settings` | T11, Stage 1 migration/API tests |
| FR-02 | P0 | `modules/faculty` | `GlobalSearch`, `/faculty`, `/faculty/[id]` | T08, T09 |
| FR-03 | P0 | `modules/faculty` | `/faculty` M1 filter, `/settings` M1 tab | T10, T11 |
| FR-04 | P0 | `modules/imports` | `/settings` 4-step Import Wizard | T01–T07, T52 |
| FR-05 | P0 | `modules/schedules` | `/schedule` Resource Matrix | T12–T14 |
| FR-06 | P0 | `modules/schedules` | `/faculty/[id]?tab=schedule` | T12, T13 |
| FR-07 | P0 | `modules/schedules` | `/schedule` Conflict Center | T15–T18 |
| FR-08 | P0 | `modules/workload` | `/workload`, `/settings` Policy tab | T23–T26 |
| FR-09 | P0 | `modules/workload` | `/workload`, `/faculty/[id]?tab=workload` | T25, T27 |
| FR-10 | P0 | `modules/faculty`, `schedules`, `workload` | `/dashboard` | T28, T29 |
| FR-11 | P0 | `modules/realtime` | `FreshnessIndicator`, SSE client | T30–T32 |
| FR-12 | P0 | `modules/schedules` | `/schedule` Work Calendar | T19, T20 |
| FR-13 | P0 | `modules/workload`, `schedules` | `/schedule`, `/faculty/[id]?tab=schedule` | T21, T22 |
| FR-14 | P1 | `modules/coordination` | `/schedule` Assignments Tab | T33, T34 |
| FR-15 | P1 | `modules/quality` | `/quality` Surveys Tab | T35 |
| FR-16 | P1 | `modules/quality` | `/quality`, `/faculty/[id]?tab=survey` | T36, T37 |
| FR-17 | P1 | `modules/quality` | `/quality`, `/faculty/[id]?tab=evaluation` | T38, T40 |
| FR-18 | P1 | `modules/quality` | `/quality` Review Inbox & Revisions | T38, T39 |
| FR-19 | P1 | `modules/reports` | `/reports`, `ExportDialog` | T41, T42 |
| FR-20 | P0 | `core/security`, `core/audit` | Auth guard, `/settings` Audit tab | T43–T45 |
| FR-21 | P1 | `modules/reports` | `/reports` Comparison | T51 |
| NFR-01..06 | P0/P1 | All modules + `infra/` | Design tokens, WCAG 2.2 AA, Playwright | T46–T50 |
