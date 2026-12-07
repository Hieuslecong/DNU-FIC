# Data Quality & Identity Reconciliation Rules (Stage 6B)

**Scope**: [data-quality-service.ts](file:///home/aiot-ws1/DNU-FIC/src/services/quality/data-quality-service.ts), `/api/v1/data-quality/summary`, `/api/v1/data-quality/reconcile`, [DataQualityTab.tsx](file:///home/aiot-ws1/DNU-FIC/src/components/DataQualityTab.tsx), model `IdentityReconciliationAction` in [schema.prisma](file:///home/aiot-ws1/DNU-FIC/prisma/schema.prisma).

---

## 1. Four Separated Status Dimensions

DNU-FIC strictly prohibits collapsing data-quality metrics into one ambiguous pass/fail badge. `/api/v1/data-quality/summary` returns four independent dimensions:

1. **Import Reconciliation Status (`import_reconciliation_status`)**: Tracks row-level workbook ingestion (`unique_assignment_keys`, `exact_duplicates_collapsed`, `source_rows_total`). Re-importing an unchanged TKB batch cleanly skips duplicate keys without creating duplicate rows.
2. **Identity Verification Status (`identity_verification_status`)**: Tracks assignment rows with `lecturerId IS NOT NULL` (`resolved_assignment_rows`) versus blank or unmatched codes (`unresolved_identity_rows`). Unresolved rows retain `identityStatus = "UNRESOLVED_IDENTITY"` (`lecturerId = null`).
3. **Faculty Record Status (`faculty_record_status`)**: Tracks **lecturer entities** (`verified_lecturer_entities`, `provisional_lecturer_entities`, `unresolved_lecturer_entities`), never conflating assignment row counts with human headcount.
4. **Reporting Eligibility (`reporting_eligibility`)**: Official HR/workload faculty reports exclude `UNRESOLVED_IDENTITY` assignment rows (`lecturerId = null`) and exclude provisional/unverified entities from verified M1 totals, while exposing all unresolved groups transparently in `RPT_IDENTITY_RECONCILIATION`.

---

## 2. Non-Auto-Merge & Candidate Matching Rules

- **Never auto-merge by name**: Blank or unmatched `rawLecturerCode` values from TKB Excel rows are **never** linked automatically to existing `Lecturer` records based on fuzzy name similarity.
- **Read-only Candidate Suggestions**: `computeDataQualitySummary` groups unresolved rows by `(rawLecturerCode, normalizedName)` and lists non-binding `candidates` matched by exact code or normalized name (`match_reason`) for explicit human review.
- **Cross-department non-inheritance**: When creating a `PROVISIONAL` profile (`CREATE_PROVISIONAL`), `departmentId` defaults to `null` unless explicitly provided by authorized staff (`TECH_ADMIN`, `FACULTY_LEAD`, `ACADEMIC_STAFF`). Course teaching department (`departmentCodesRaw`) is **never** automatically assigned as the lecturer's home HR department (`D03`/`D04`).

---

## 3. Manual Reconciliation Actions & Undo (`UNDO_LINK`)

Supported actions on `POST /api/v1/data-quality/reconcile` (CSRF-verified, RBAC-restricted, requires non-empty `reason`):

| Action | Behavior | Reversibility |
|---|---|---|
| `LINK_EXISTING` | Links selected `TeachingAssignment` rows in batch (`version` incremented) to verified target `Lecturer`, creating `IdentityReconciliationAction(status="APPLIED")` + `AuditLog` | Fully reversible via `UNDO_LINK` (restores `lecturerId = null`, `identityStatus = "UNRESOLVED_IDENTITY"`) |
| `CREATE_PROVISIONAL` | Creates new `Lecturer(verifiedStatus="PROVISIONAL")` (`departmentId` optional/`null`) and links selected rows | Recorded with `IdentityReconciliationAction` + `AuditLog` |
| `REJECT_CANDIDATE` | Logs rejection of a suggested candidate for a raw group without linking | Logged to `IdentityReconciliationAction` + `AuditLog` |
| `MARK_UNRESOLVED` | Explicitly flags a raw group as requiring external HR confirmation | Logged to `IdentityReconciliationAction` + `AuditLog` |
| `UNDO_LINK` | Marks prior `LINK_EXISTING` action `UNDONE` and atomically reverts affected `TeachingAssignment` rows back to `lecturerId = null` (`identityStatus = "UNRESOLVED_IDENTITY"`) | Permanent undo trail in `AuditLog` |
