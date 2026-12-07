# Architecture Overview — DNU-FIC Management Workspace V1.1 (Lean)

## 1. System Topology
Single Next.js Full-Stack Modular Monolith + PostgreSQL 16 (2 Docker containers: `dnu-fic-web` and `dnu-fic-db`):
- **UI Layer (`src/app/`, `src/components/`)**: Next.js App Router with Tailwind v4 + shadcn/ui (`#F6F8FB` canvas, `#12365A` navy, `#FF6900` accent), TanStack Query (15–30s polling + cache invalidation), TanStack Table, and Recharts.
- **API & Domain Layer (`src/app/api/v1/`, `src/lib/`, `src/services/`)**: Next.js Route Handlers backed by Zod validation, `jose` + `scryptSync` auth, RBAC + department/self scope guards, and pure domain engines (import, schedule, workload, survey/evaluation, reports).
- **Database (`prisma/schema.prisma`, PostgreSQL 16)**: Single source of truth with `Decimal(12,4)` for standard hours/factors, `Date` (`Asia/Ho_Chi_Minh`) academic dates, UTC `timestamptz`, and append-only `AuditLog`.

## 2. Navigation & Route Map (UI Contract Preserved)
| Route | Menu Label (VN) | Scope / Purpose |
|---|---|---|
| `/dashboard` | Tổng quan | 4 KPIs, action tasks, today's schedule, weekly chart, freshness |
| `/faculty` | Giảng viên | Directory, accentless/code search, M1 verified filter, quick profile sheet |
| `/faculty/[id]` | Hồ sơ (in-context) | 5 tabs: `overview`, `schedule`, `workload`, `survey`, `evaluation` |
| `/schedule` | Lịch & Điều phối | Weekly resource matrix (CSS Grid), assignments tab, work calendar, conflicts |
| `/workload` | Giờ giảng & Định mức | Workload summary table, forecast/delta, Recharts charts, ledger |
| `/quality` | Khảo sát & Đánh giá | Two tabs: Surveys (privacy-suppressed) & Periodic Evaluations |
| `/reports` | Báo cáo | Scoped report templates, preview, ExcelJS/PDF export, semester comparison |
| `/settings` | Cài đặt & Nguồn dữ liệu | 4-step Excel import wizard, semesters/weeks, M1 verification, policies, audit |

## 3. Core Architectural Invariants
1. **No Hardcoded/Mock Production Data**: Synthetic seed data lives strictly in `prisma/seed.ts` with `isSynthetic: true`.
2. **Policy-Gated Features (D01–D14)**: Unapproved policies evaluate to `unknown` / `null` / `disabled`.
3. **Server-Side Authorization**: Every Route Handler enforces authentication, role, and department/self scope on the server.
4. **Offline-Safe Assets**: Uses local/system Vietnamese font stack (`Be Vietnam Pro`, `Inter`, `system-ui`) with zero runtime build dependency on external font CDNs.
