# Release Notes — DNU-FIC `V1.1.0-rc.2`

**Release Tag**: `v1.1.0-rc.2`  
**Classification**: **Controlled Staging / Internal Pilot Release Candidate** *(NOT Production Ready)*  
**Platform Stack**: Next.js 15.5.29 (Standalone), TypeScript, Prisma 6.6.0, PostgreSQL 16, ExcelJS, shadcn/ui, Tailwind CSS, Recharts, TanStack Table, TanStack Query, Docker Compose.

---

## What Changed in `V1.1.0-rc.2`

### Security & Data Integrity Hardening
- **PostgreSQL Audit Log Trigger (`0007`)**: Enforces database-level append-only immutability on `audit_logs` (`trg_audit_logs_immutable`), rejecting direct SQL `UPDATE` and `DELETE` (`AUDIT_LOG_IMMUTABLE`).
- **RBAC / Scope Hardening**:
  - Blocked cross-lecturer `?lecturer_id=` overrides for `LECTURER`-only callers in `RPT_PUBLISHED_SURVEYS`, `RPT_EVALUATION_PROGRESS`, and `RPT_WEEKLY_SCHEDULE` (`403 FORBIDDEN_SCOPE`).
  - Added authorized-department filtering for `ImportBatch` visibility inside `RPT_TKB_RECONCILIATION`.
  - Restricted schedule coordination queries (`/api/v1/schedule/coordination`) so `LECTURER` roles receive `403 FORBIDDEN_SCOPE` on mismatched lecturer IDs and can only access their own unlinked coordination records.
- **Teaching Confirmation Optimistic Concurrency**: Added optional `expected_revision` guard on `POST /api/v1/confirmations` returning `409 CONCURRENT_MODIFICATION` on stale overwrites.

### Verification & Release Deliverables
- Automated `UAT-01..UAT-12` and full 7-role RBAC permission matrix (`38/38` Vitest tests passing across `7` test files).
- Cross-viewport Playwright Chromium acceptance (`4/4` viewports `1920x1080`, `1440x900`, `1024x768`, `390x844`) with verified A4 print CSS behavior hiding `.no-print` toolbars.
- Multi-user concurrency benchmark (`1/5/10/20` concurrent users + `30s` polling, `0%` errors) and full-state `pg_dump`/`pg_restore` 8-table SHA-256 verification.
- Complete Stage 7 Audit, Policy Approval (`D01–D14`), Pilot Release, and Production Go/No-Go documentation.

---

## Known Blockers Before Production Cutover (`NO-GO`)

1. **Unapproved Institutional Policies (`D04`, `D05`, `D09`, `D10`)**: Official M1 list, workload norms decree, survey threshold/questionnaire, and evaluation rubric weights remain intentionally unconfigured (`UNKNOWN` / `null` / `DISABLED_PENDING_*`).
2. **Human Stakeholder UAT (`D14`)**: Requires manual verification and formal signatures in [uat-checklist.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/uat-checklist.md).
3. **Production Hosting & Security Controls (`D12`)**: Requires HTTPS reverse proxy, rotated `AUTH_SECRET`, real/SSO accounts replacing demo users, offsite DB backups, and production container build.
