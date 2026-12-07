# DNU Faculty Intelligence Center — Management Workspace (`DNU-FIC`)

**Current Version**: **`v1.1.0-rc.2`** *(Verified Staging / Internal Pilot Release Candidate — NOT Production Ready)*  
**Architecture**: **DNU-FIC V1.1 Lean Modular Monolith** (Next.js 15 App Router, TypeScript, Prisma 6, PostgreSQL 16, ExcelJS, shadcn/ui, Tailwind CSS, Recharts, TanStack Table, TanStack Query, Zod).

---

## Core Modules & Navigation

- **6 Main Menus**: `Tổng quan` (`/dashboard`), `Giảng viên` (`/faculty`), `Lịch & Điều phối` (`/schedule`), `Giờ giảng & Định mức` (`/workload`), `Khảo sát & Đánh giá` (`/quality`), `Báo cáo` (`/reports`), plus `Cài đặt & Nguồn dữ liệu` (`/settings`).
- **5 Faculty 360° Tabs** (`/faculty/[id]`): `Tổng quan`, `Lịch giảng & Lịch công tác`, `Giờ giảng & Định mức`, `Khảo sát sinh viên`, `Đánh giá & Xếp loại`.
- **Global Search (`Ctrl+K`) & Semester Switcher**: Diacritic-insensitive lecturer lookup scoped by active/provisional semester.
- **Strict Honesty & Privacy Guarantees**:
  - `AD–AF` sensitive PII columns (`SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD`) stripped at ExcelJS ingestion before DB/API/Exports/Git.
  - Blank/unmatched TKB codes isolated as `UNRESOLVED_IDENTITY` (`lecturerId = null`) with manual reconciliation (`UNDO_LINK`).
  - Unapproved university rules (`D04`, `D05`, `D09`, `D10`) strictly remain `UNKNOWN` / `null` / `DISABLED` until approved by institutional owners.

---

## Quick Start (Local Development / Staging Pilot)

```bash
# 1. Start PostgreSQL 16
docker compose up -d db

# 2. Install dependencies & generate Prisma Client
npm ci
npx prisma generate

# 3. Apply database migrations (0001–0007)
npx prisma migrate deploy

# 4. Run development / standalone server
npm run dev
# OR production standalone build (Port 3001)
npm run build && cp -r .next/static .next/standalone/.next/static
PORT=3001 HOSTNAME=127.0.0.1 node .next/standalone/server.js
```

## Verification Commands

```bash
npm run typecheck && npm run lint && npm run build
npm test              # Vitest suite (7 files, 38 tests across Stages 1–7)
npm run test:e2e      # Playwright Chromium Headless across 4 viewports
```

## Key Documentation

- [Stage 7 Audit & Release Summary](file:///home/aiot-ws1/DNU-FIC/docs/qa/stage-07-report.md)
- [Policy Approval Checklist (D01–D14)](file:///home/aiot-ws1/DNU-FIC/docs/operations/policy-approval-checklist.md)
- [Pilot Release Runbook](file:///home/aiot-ws1/DNU-FIC/docs/operations/pilot-release-runbook.md) & [Production Go/No-Go Checklist](file:///home/aiot-ws1/DNU-FIC/docs/operations/production-release-checklist.md)
- [Backup & Restore](file:///home/aiot-ws1/DNU-FIC/docs/operations/backup-restore.md) & [Rollback Runbook](file:///home/aiot-ws1/DNU-FIC/docs/operations/rollback-runbook.md)
- [Known Limitations](file:///home/aiot-ws1/DNU-FIC/docs/known-limitations.md) & [Requirements Traceability Matrix](file:///home/aiot-ws1/DNU-FIC/docs/qa/requirements-traceability-matrix.md)
