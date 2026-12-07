# Stage 7 UAT & Pre-Production Sign-Off Checklist

**Release Candidate Status**: Stage 6 Verified Release Candidate (**NOT Production Ready** until every item below is signed off by institutional owners).

---

## 1. Mandatory Institutional Policy Decisions (`D04`, `D05`, `D09`, `D10`, `D12`, `D14`)

- [ ] **D04 (M1 Faculty Classification)**: Official HR decree & verified M1 list approved and imported via `Cài đặt & Nguồn dữ liệu -> Giờ giảng / Phân loại M1` (currently `UNKNOWN` by default).
- [ ] **D05 (Workload Norm Policy)**: Official teaching norm hours, exemptions, reductions, and LT/TH/supervision conversion rules drafted, previewed, and explicitly transitioned to `APPROVED` (currently `POLICY_NOT_CONFIGURED`).
- [ ] **D06 (Teaching Confirmation Governance)**: Confirmation cadence, approver authorities, and dispute window formally signed off.
- [ ] **D09 (Anonymous Student Survey Policy)**: Official questionnaire form approved (`SurveyFormVersion`), eligibility rules verified, and minimum anonymity disclosure threshold (`minResponsesToPublish`) ratified (currently `DISABLED_PENDING_D09`).
- [ ] **D10 (Evaluation Rubric & Scoring)**: Official evaluation criteria weights, rating tiers, and department/faculty approval authority approved (currently `DRAFT_PENDING_D10` / `POLICY_NOT_CONFIGURED`).
- [ ] **D12 (Production Hosting, TLS & SSO)**: Production TLS reverse proxy (`https://` + `X-Forwarded-Proto: https`), key rotation (`AUTH_SECRET`), offsite PostgreSQL backup cron, and SSO integration (if mandated) configured.

---

## 2. Functional UAT Scenarios (Academic Staff, Dept Head, Dean, QA, Auditor)

- [ ] **Authentication & RBAC**: Verify each user role (`FACULTY_LEAD`, `DEPT_HEAD`, `ACADEMIC_STAFF`, `QA_OFFICER`, `AUDITOR`, `LECTURER`, `TECH_ADMIN`) sees only scoped data and respects the `TECH_ADMIN` HR/Survey privacy wall.
- [ ] **TKB Import & Reconciliation**: Upload official semester Excel TKB, inspect dry-run warnings, approve import, verify re-import idempotency, and resolve `UNRESOLVED_IDENTITY` groups manually via `Chất lượng dữ liệu` (`LINK_EXISTING` / `CREATE_PROVISIONAL` / `UNDO_LINK`).
- [ ] **Weekly Planner & Coordination**: Inspect weekly classes, check `DEFINITE_CONFLICT` / `POTENTIAL_CONFLICT` flags, submit an `INTERNAL_ONLY_UNSYNCED` coordination request, and confirm existing `CONFIRMED` teaching sessions remain untouched.
- [ ] **Faculty 360° & 5 Tabs**: Confirm all 6 sidebar menus and 5 tabs (`Tổng quan`, `Lịch giảng & Lịch công tác`, `Giờ giảng & Định mức`, `Khảo sát sinh viên`, `Đánh giá & Xếp loại`) load accurately with zero `AD–AF` PII exposure.
- [ ] **Unified Reporting Center (`/reports`)**: Preview, filter, export `.xlsx` (`Metadata` + `Report_Data`), inspect formula sanitization (`'`), and print A4 PDF across permitted `RPT_*` templates.
- [ ] **Audit Immutability & Ops Drill**: Verify filtered queries on `/settings` (`Nhật ký Audit`) and confirm backup/restore runbook passes on the production host.

---

## 3. Formal Sign-Off (`D14`)

| Role | Name | Signature / Ticket | Date | Decision |
|---|---|---|---|---|
| Faculty Leadership (`FACULTY_LEAD`) | | | | [ ] Approved / [ ] Rejected |
| Academic Affairs (`ACADEMIC_STAFF`) | | | | [ ] Approved / [ ] Rejected |
| Quality Assurance (`QA_OFFICER`) | | | | [ ] Approved / [ ] Rejected |
| Security & Ops (`TECH_ADMIN` / `AUDITOR`) | | | | [ ] Approved / [ ] Rejected |
