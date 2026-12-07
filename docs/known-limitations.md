# Known Limitations & Policy Gaps (D01–D14)

All unapproved institutional policy items from `specification/docs/06_Policy_Decisions.md` remain explicitly **`unknown` / `disabled`** in DNU-FIC until signed off by the policy owner. No assumptions or hardcoded institutional rules are fabricated.

| Decision ID | Topic | Current System Behavior Until Approved |
|---|---|---|
| D01 | Academic year/term dates, week 18–29 mapping, holidays | Term schedules are provisional; target semester must be explicitly chosen on import; no auto-confirmation of actuals |
| D02 | Period clock times & U-slot mapping | Display sessions (`Sáng/Chiều/Tối`) only; overlaps without exact period start/end or `<=5` periods/session flagged as `POTENTIAL_CONFLICT` (`>5` flagged `DEFINITE_CONFLICT`) |
| D03 | Authoritative lecturer directory & stable codes | Blank/unmatched codes routed to `UNRESOLVED_IDENTITY` (`lecturer_id = null`); never auto-merged by name; Weekly Planner separates unresolved names safely |
| D04 | Verified M1 (100% permanent) list & FTE | `M1` defaults to `UNKNOWN`; never inferred from raw `CH/TG = Cơ hữu` during Excel import, Faculty Directory, or Dashboard KPIs |
| D05 | Workload base target, reductions, LT/TH/supervision factors, caps, rounding | Standard hours / delta / over-target default to `null` (`UNKNOWN`); Stage 3 displays raw `plannedPeriods` only (Stage 4 pending) |
| D06 | Teaching confirmation source, approver, deadline | Scheduled events remain `PLANNED` / `MAKEUP` / `CANCELLED` / `RESCHEDULED`; never auto-transition to `COMPLETED` / `ACTUAL` based on wall-clock time |
| D07 | Team teaching, class groups, shared room rules | Shared-course multi-section room usage flagged as `POTENTIAL_CONFLICT` candidates for manual review |
| D08 | Work calendar visibility & external APIs | Blank calendar shown explicitly as `"Chưa ghi nhận lịch"` (`NO_RECORD / UNKNOWN`), never `"Rảnh"` / `FREE` |
| D09 | Survey template, eligibility, privacy suppression threshold, weights | Official publication/analytics disabled (`DISABLED_PENDING_D09`) in Faculty 360° Tab 4 |
| D10 | Evaluation workflow, rubric, ratings, approval authority | Official review lock/rating disabled (`DRAFT_PENDING_D10`) in Faculty 360° Tab 5 |
| D11 | PII retention, access policy, export regulations | Raw PII (`AD–AF`: `SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD`) strictly stripped at ExcelJS parser layer; excluded from DB, APIs, logs, CSV exports, screenshots, and Git |
| D12 | Production host, SSO/OIDC, TLS, backup SLA | Staging only; reverse proxy TLS required before production (`shouldUseSecureCookie` honors `X-Forwarded-Proto: https`) |
| D13 | External API sync permissions | Versioned Excel import (`ExcelJS`) only; no fake live upstream integration |
| D14 | UAT criteria & independent human sign-off | Cannot declare Production Ready until Stages 4–6, policy resolution, UAT & human sign-off complete |

## Environment & Dependency Notes (Stage 3)
- **Dependency Advisories**: `npm audit --omit=dev` has `0 Critical` (`next@15.5.29` patched). Three `High` advisories (`postcss@8.4.31`, `sharp@0.34.5` mitigated via `images: { unoptimized: true }`, and `zod@3.24.3` mitigated via strict schema bounds) and two dev-only `Critical` advisories (`vitest@3.2.7` / `tinypool`) remain documented in [dependency-security-audit.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-security-audit.md) because resolution requires major upgrades (`next@16`, `zod@4`, `vitest@5`).
- **Real TKB Excel Workbook**: Audited locally outside Git via `scripts/audit-real-tkb.ts` and `scripts/reconcile-stage2.ts` (SHA-256 `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca`). Never committed to repository.
