# Known Limitations & Policy Gaps (D01–D14)

All unapproved institutional policy items from `specification/docs/06_Policy_Decisions.md` remain explicitly **`unknown` / `disabled`** in DNU-FIC until signed off by the policy owner. No assumptions or hardcoded institutional rules are fabricated.

| Decision ID | Topic | Current System Behavior Until Approved |
|---|---|---|
| D01 | Academic year/term dates, week 18–29 mapping, holidays | Term schedules are provisional; target semester must be explicitly chosen on import; no auto-confirmation of actuals |
| D02 | Period clock times & U-slot mapping | Display sessions (`Sáng/Chiều/Tối`) only; overlaps without exact period start/end or `<=5` periods/session flagged as `POTENTIAL_CONFLICT` (`>5` flagged `DEFINITE_CONFLICT`) |
| D03 | Authoritative lecturer directory & stable codes | Blank/unmatched codes routed to `UNRESOLVED_IDENTITY` (`lecturer_id = null`); never auto-merged by name; Weekly Planner separates unresolved names safely |
| D04 | Verified M1 (100% permanent) list & FTE | Classification engine (`VERIFIED_M1`, `OTHER_CORE`, `VISITING`, `UNKNOWN`), versioned per-semester profiles & Excel M1 import implemented in Stage 4; `M1` defaults to `UNKNOWN` until official M1 list approved (`Cơ hữu` never auto-promoted) |
| D05 | Workload base target, reductions, LT/TH/supervision factors, caps, rounding | Configurable versioned Policy Engine (`DRAFT -> Preview -> APPROVED -> SUPERSEDED/ARCHIVED`) & exact fixed-point Decimal engine implemented in Stage 4; returns `null` (`POLICY_NOT_CONFIGURED`) until official decree is approved (synthetic test policies isolated from real lecturers) |
| D06 | Teaching confirmation source, approver, deadline | Teaching confirmation workflow (`PLANNED` / `PENDING_CONFIRMATION` / `CONFIRMED` / `CANCELLED` / `RESCHEDULED` / `DISPUTED`) & weekly bulk confirm implemented in Stage 4; past sessions are never auto-confirmed without explicit confirmation |
| D07 | Team teaching, class groups, shared room rules | Shared-course multi-section room usage flagged as `POTENTIAL_CONFLICT` candidates for manual review |
| D08 | Work calendar visibility & external APIs | Blank calendar shown explicitly as `"Chưa ghi nhận lịch"` (`NO_RECORD / UNKNOWN`), never `"Rảnh"` / `FREE` |
| D09 | Survey template, eligibility, privacy suppression threshold, weights | Official publication/analytics disabled (`DISABLED_PENDING_D09`) in Faculty 360° Tab 4 |
| D10 | Evaluation workflow, rubric, ratings, approval authority | Official review lock/rating disabled (`DRAFT_PENDING_D10`) in Faculty 360° Tab 5 |
| D11 | PII retention, access policy, export regulations | Raw PII (`AD–AF`: `SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD`) strictly stripped at ExcelJS parser layer; excluded from DB, APIs, logs, CSV exports, screenshots, and Git |
| D12 | Production host, SSO/OIDC, TLS, backup SLA | Staging only; reverse proxy TLS required before production (`shouldUseSecureCookie` honors `X-Forwarded-Proto: https`) |
| D13 | External API sync permissions | Versioned Excel import (`ExcelJS`) only; no fake live upstream integration |
| D14 | UAT criteria & independent human sign-off | Cannot declare Production Ready until Stages 4–6, policy resolution, UAT & human sign-off complete |

## Environment & Dependency Notes (Stage 4 & Stage 3.1 Alignment)
- **Dependency Advisories**: `npm audit --omit=dev` has `0 Critical` (`next@15.5.29` patched). Three `High` advisories (`postcss@8.4.31`, `sharp@0.34.5` mitigated via `images: { unoptimized: true }`, and `zod@3.24.3` mitigated via strict schema bounds) and two dev-only `Critical` advisories (`vitest@3.2.7` / `tinypool`) remain documented in [dependency-security-audit.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-security-audit.md) because resolution requires major upgrades (`next@16`, `zod@4`, `vitest@5`).
- **Stage 3.1 Reconciliation Notes**: `3,544 UNRESOLVED_IDENTITY` rows in the real TKB workbook (`2,130` blank lecturer codes + `1,414` unmatched codes) remain `lecturer_id = null` and are excluded from per-lecturer workload calculations; `93 CONFLICT` flags remain surfaced for review without altering source assignments.
- **Unified Stage 0–6 Roadmap**: Stage 0–1 (Foundation & Auth) → Stage 2/2.1 (ExcelJS Import & Reconciliation) → Stage 3 (Schedule Engine, Faculty 360°, Weekly Planner) → Stage 4 (Workload Engine, M1 Classification D04, Policy D05, Teaching Confirmation D06 — current) → Stage 5 (Survey D09 & Leadership Evaluation D10) → Stage 6 (Excel/PDF Reporting, Data Quality, UAT & Production Sign-off).
- **Official Policy Acceptance**: `OFFICIAL_POLICY_ACCEPTANCE: BLOCKED` until real institutional D04/D05 rules are provided and approved.
- **Real TKB Excel Workbook**: Audited locally outside Git via `scripts/audit-real-tkb.ts` and `scripts/reconcile-stage2.ts` (SHA-256 `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca`). Never committed to repository.
