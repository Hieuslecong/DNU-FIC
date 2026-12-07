# Known Limitations & Policy Gaps (D01–D14)

All unapproved institutional policy items from `specification/docs/06_Policy_Decisions.md` remain explicitly **`unknown` / `disabled`** in DNU-FIC until signed off by the policy owner. No assumptions or hardcoded institutional rules are fabricated.

| Decision ID | Topic | Current System Behavior Until Approved |
|---|---|---|
| D01 | Academic year/term dates, week 18–29 mapping, holidays | Term schedules are provisional; target semester must be explicitly chosen on import; no auto-confirmation of actuals |
| D02 | Period clock times & U-slot mapping | Display sessions (`Sáng/Chiều/Tối`) only; overlaps flagged as `CONFLICT` candidates for review |
| D03 | Authoritative lecturer directory & stable codes | Blank/unmatched codes routed to `UNRESOLVED_IDENTITY` (`lecturer_id = null`); never auto-merged by name |
| D04 | Verified M1 (100% permanent) list & FTE | `M1` defaults to `UNKNOWN`; never inferred from raw `CH/TG = Cơ hữu` during Excel import or directory queries |
| D05 | Workload base target, reductions, LT/TH/supervision factors, caps, rounding | Standard hours / delta / over-target default to `null` (`UNKNOWN`); only raw `plannedPeriods` stored |
| D06 | Teaching confirmation source, approver, deadline | Scheduled events never auto-transition to `completed` based on wall-clock time |
| D07 | Team teaching, class groups, shared room rules | Overlaps flagged as `CONFLICT` candidates for manual review |
| D08 | Work calendar visibility & external APIs | Blank calendar shown as `NO_RECORD / UNKNOWN`, never `FREE` |
| D09 | Survey template, eligibility, privacy suppression threshold, weights | Official publication/analytics disabled until threshold & template approved |
| D10 | Evaluation workflow, rubric, ratings, approval authority | Official review lock/rating disabled; draft/test only |
| D11 | PII retention, access policy, export regulations | Raw PII (`AD–AF`: `SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD`) strictly stripped at ExcelJS parser layer; excluded from DB, APIs, logs, CSV exports, and Git |
| D12 | Production host, SSO/OIDC, TLS, backup SLA | Staging only; PostgreSQL & Docker access requires host socket |
| D13 | External API sync permissions | Versioned Excel import (`ExcelJS`) only; no fake live upstream integration |
| D14 | UAT criteria & independent human sign-off | Cannot declare Production Ready until Stages 3–6, Browser Visual Smoke Test, UAT & human sign-off complete |

## Environment & Verification Notes (Stage 1.1 & Stage 2)
- **Real TKB Excel Workbook**: Audited locally outside Git via opt-in `scripts/audit-real-tkb.ts` (SHA-256 `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca`). Never committed to repository; CI uses deterministic in-memory ExcelJS synthetic fixtures (`tests/fixtures/synthetic-tkb.ts`).
- **Visual Browser Smoke Test**: `VISUAL_ACCEPTANCE` is currently `BLOCKED` in this environment because Chrome remote debugging (`DevToolsActivePort`) is not active at `/home/aiot-ws1/.config/google-chrome/DevToolsActivePort`.
- **Docker / Local PostgreSQL**: Docker & TCP `127.0.0.1:54322` access runs outside the default terminal sandbox; build, typecheck, and lint run cleanly offline inside the sandbox.
