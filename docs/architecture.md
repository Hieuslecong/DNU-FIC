# Architecture Overview — DNU-FIC Management Workspace V1.0

## 1. System Topology
Modular Monolith deployed via Docker Compose (pilot/staging):
- **Web (`frontend/`, Next.js App Router)**: Renders 6 primary navigation menus + Settings & Data Sources utility + 5-tab Faculty 360° profile (`/faculty/[id]?tab=...`). Contains zero business/workload calculation logic; consumes typed REST API (`/api/v1`) and SSE (`/api/v1/events/stream`).
- **API & Domain Modules (`backend/app/modules/`)**: FastAPI application enforcing JWT/session authentication, RBAC + faculty/department/record-level scope checks, optimistic locking (`expected_version`), and append-only audit logging.
- **Database (PostgreSQL 16)**: Stores normalized academic structures, versioned policies, staging/lineage tables, workload ledgers, evaluations, surveys, audit logs, and outbox events.
- **Worker (Stage 2+/5+)**: Consumes `outbox_events` to update projections, detect conflicts/alerts, run async Excel imports/exports, and emit scoped SSE invalidations.

## 2. Navigation & Route Map (UI Contract)
| Route | Menu Label (VN) | Scope / Purpose |
|---|---|---|
| `/dashboard` | Tổng quan | 4 KPIs, action tasks, today's schedule, weekly chart, freshness |
| `/faculty` | Giảng viên | Directory, accentless/code search, M1 verified filter, quick profile drawer |
| `/faculty/[id]` | Hồ sơ (in-context) | 5 tabs: `overview`, `schedule`, `workload`, `survey`, `evaluation` |
| `/schedule` | Lịch & Điều phối | Weekly resource matrix (GV/Room/Class), assignments tab, work calendar, conflicts |
| `/workload` | Giờ giảng & Định mức | Workload summary table, forecast/delta, bullet/cumulative charts, ledger |
| `/quality` | Khảo sát & Đánh giá | Two tabs: Surveys (privacy-suppressed) & Periodic Evaluations |
| `/reports` | Báo cáo | Scoped report templates, preview, Excel/CSV/PDF export, semester comparison |
| `/settings` | Cài đặt & Nguồn dữ liệu | 4-step Excel import wizard, semesters/weeks, period slots, M1 verification, policies, RBAC, audit |

## 3. Core Architectural Invariants
1. **No Hardcoded/Mock Production Data**: Synthetic seed data is isolated in `backend/scripts/seed_synthetic.py` and explicitly labeled synthetic.
2. **Policy-Gated Features (D01–D14)**: Unapproved policies (`D01`–`D14`) evaluate to `unknown` / `null` / `disabled` rather than guessing defaults.
3. **Server-Side Authorization**: Every list, search, detail, aggregate, SSE stream, and export enforces role + scope checks on the backend.
4. **Provenance & Audit**: Every TKB import row retains batch/sheet/row/hash lineage without storing raw CCCD/insurance/contract numbers (`AD`–`AF`) in domain/analytics tables.
