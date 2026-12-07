# ADR-001: Modular Monolith Architecture for DNU-FIC Management Workspace

- **Status**: Accepted (Baseline v1.0)
- **Date**: 2026-12-07
- **Deciders**: DNU-FIC Engineering Team (Stage 0 Discovery)

## Context
DNU-FIC Management Workspace serves faculty leadership, department heads, academic staff, QA officers, and lecturers at the Faculty of Information Technology (CNTT), Dai Nam University (pilot ~50 concurrent users, extensible to multiple faculties). Key requirements:
- Complex domain invariants across Excel TKB import, schedule expansion/conflict detection, versioned workload policy calculation, survey privacy suppression, and evaluation revision workflows.
- Transactional consistency across domain writes, audit logs, and realtime UI updates (SSE).
- Clear separation between frontend presentation and backend domain calculation engines.

## Decision
Adopt a **Modular Monolith** architecture:
1. **Frontend**: Next.js (App Router) + TypeScript + Tailwind CSS + TanStack Query + TanStack Table + Apache ECharts + Lucide icons.
2. **Backend**: Python 3.13 + FastAPI + SQLAlchemy 2.x + Alembic + Pydantic v2, organized into explicit domain modules (`auth`, `semesters`, `faculty`, `imports`, `schedules`, `workload`, `coordination`, `quality`, `reports`, `realtime`).
3. **Database**: PostgreSQL 16 as the single source of truth with `numeric(12,4)` for standard hours/factors, `date` + `Asia/Ho_Chi_Minh` local academic dates, UTC `timestamptz`, and transactional outbox (`outbox_events`) + append-only `audit_logs`.
4. **Realtime**: Server-Sent Events (SSE) backed by transactional outbox & background worker (no premature Redis or microservice split unless benchmarked multi-instance scaling requires it).

## Consequences
- **Positive**: ACID transactions across domain records, lineage, audit logs, and outbox events; zero distributed-transaction complexity; single deployable backend & database for pilot; unified pure-Python calculation engines shared by API, background jobs, and exports.
- **Negative**: Requires strict discipline on module boundaries (router -> service -> repository) and avoiding circular foreign keys.
- **Reversibility**: High — domain modules can be extracted to separate workers or services later via the outbox boundary if load demands.
