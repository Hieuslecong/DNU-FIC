# Known Limitations & Policy Gaps (D01–D14)

All unapproved institutional policy items from `specification/docs/06_Policy_Decisions.md` remain explicitly **`unknown` / `disabled`** in DNU-FIC until signed off by the policy owner. No assumptions or hardcoded institutional rules are fabricated.

| Decision ID | Topic | Current System Behavior Until Approved |
|---|---|---|
| D01 | Academic year/term dates, week 18–29 mapping, holidays | Term schedules are provisional; no auto-confirmation of actuals |
| D02 | Period clock times & U-slot mapping | Display sessions (`Sáng/Chiều/Tối`) only; overlaps flagged as `potential_conflict` |
| D03 | Authoritative lecturer directory & stable codes | Blank/unmatched codes routed to `IDENTITY_UNRESOLVED` queue; no name-based auto-merge |
| D04 | Verified M1 (100% permanent) list & FTE | `M1` defaults to `UNKNOWN`; never inferred from raw `CH/TG = Cơ hữu` |
| D05 | Workload base target, reductions, LT/TH/supervision factors, caps, rounding | Standard hours / delta / over-target default to `null` (`UNKNOWN`); only raw source periods shown |
| D06 | Teaching confirmation source, approver, deadline | Scheduled events never auto-transition to `completed` based on wall-clock time |
| D07 | Team teaching, class groups, shared room rules | Overlaps flagged as candidates for manual review |
| D08 | Work calendar visibility & external APIs | Blank calendar shown as `NO_RECORD / UNKNOWN`, never `FREE` |
| D09 | Survey template, eligibility, privacy suppression threshold, weights | Official publication/analytics disabled until threshold & template approved |
| D10 | Evaluation workflow, rubric, ratings, approval authority | Official review lock/rating disabled; draft/test only |
| D11 | PII retention, access policy, export regulations | Raw PII (`AD–AF`: contract, insurance, CCCD) excluded from domain/analytics tables; no raw Excel in Git |
| D12 | Production host, SSO/OIDC, TLS, backup SLA | Staging only with synthetic dataset |
| D13 | External API sync permissions | Versioned Excel import only; no fake live upstream integration |
| D14 | UAT criteria & independent human sign-off | Cannot declare Production Ready until UAT & independent review complete |

## Environment / Source Data Limitations
- **Real TKB Excel Workbook**: Not present in `/home/aiot-ws1/DNU-FIC` (SHA-256 `1e2fb56a...` per `04_Excel_Import.md`). Stage 2+ will implement full OOXML parsing and provide an opt-in local audit script alongside synthetic fixtures for CI.
- **Docker Daemon**: Currently unavailable in this sandbox (`unix:///var/run/docker.sock` not found). Database/runtime execution requires checking local PostgreSQL or Docker access outside sandbox.
