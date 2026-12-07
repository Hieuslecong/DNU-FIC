# DNU-FIC V1.1.0-RC.3 — Identity Integrity & Workbook Reconciliation Review

- **Audit Script**: [audit-identity-rc3.ts](file:///home/aiot-ws1/DNU-FIC/scripts/audit-identity-rc3.ts)
- **Raw Evidence**: [identity-audit.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/identity-audit.json)
- **Dataset Audited**: `TKB_kỳ_2_2026-2027_(22-11)_-_Thêm_lớp_tín_chỉ.xlsx` (`3,878` TKB source rows, combined with Stage 2 `47`-row K20 CNTT profile reference).

## 1. Workbook Reconciliation & Duplicate Collapsing

| Metric | Observed Count | Explanation & Rule Verification |
| :--- | :---: | :--- |
| TKB Source Rows | `3,878` | Raw Excel rows parsed from sheet `TKB` |
| Unique Active Assignments (`teaching_assignments`) | `3,637` | Exact multi-field business keys deduplicated during idempotent TKB apply (`241` exact duplicate source rows collapsed) |
| K20 + TKB Combined Resolved vs Unresolved (Stage 2–7 Reference Baseline) | `93` resolved / `3,544` unresolved | When `47` K20 CNTT faculty records exist, `93` assignments resolve to verified/provisional `lecturer_id`s (`3,637 - 93 = 3,544`) |
| Isolated TKB-Only Audit Run (`identity-audit.json`) | `0` resolved / `3,637` unresolved | Clean empty semester without K20 import: `1,968` blank-code rows + `1,669` unmatched-code rows = `3,637` (`lecturer_id IS NULL`) |
| Distinct Unresolved Identity Groups (`TKB` TKB-only audit) | `282` | Grouped strictly by exact `(normalizedName, codeKey)`, never merged across codes |
| Normalized Name Collisions Across Distinct Codes | `11` | `same_normalized_name_with_different_codes_count = 11` kept strictly separate |
| **Auto-Merged Lecturers by Name** | **`0`** | Zero fuzzy/homonym auto-merges performed during import or reconciliation |

## 2. CNTT Department Scope Breakdown (`audit-identity-rc3.ts`)

- Synthetic Verified/Provisional CNTT Directory Entities (`queryFacultyDirectory`): `5` (`SYN-CNTT-001`..`005` + synthetic baseline).
- Real CNTT TKB Unique Assignments in Temp Semester: `276` (`resolved_assignment_rows = 0` in TKB-only dry run, `unresolved_identity_rows = 276`, `unresolved_lecturer_entities = 30`).

## 3. Golden Case Verification: `Lê Công Hiếu`

| Check Item | Measured Value | Expected Specification | Status |
| :--- | :---: | :---: | :---: |
| `lecturer_id` | `null` | `null` (must remain unresolved without K20/M1 match) | **PASS** |
| Raw Employee Code (`lecturerCodeRaw`) | `"88803119"` | `"88803119"` | **PASS** |
| Source TKB Rows (`source_rows`) | `14` | `14` | **PASS** |
| Total Planned Periods (`assigned_periods`) | `135` | `135` | **PASS** |
| Scheduled Semester Sessions (`scheduled_sessions`) | `27` | `27` | **PASS** |
| Distinct Courses (`courses`) | `3` | `3` | **PASS** |
| Distinct Course Sections (`sections`) | `6` | `6` | **PASS** |
| Week 19 Sessions (`week19_sessions`) | `4` | `4` | **PASS** |
| Week 19 Periods (`week19_periods`) | `20` | `20` | **PASS** |
| `m1_status` | `"UNKNOWN"` | `"UNKNOWN"` | **PASS** |

## 4. Cross-Module Isolation Proof

- **Global Search (`/api/v1/search?q=Le+Cong+Hieu`)**: `global_search_unresolved_leaked_as_verified = false`.
- **Faculty Directory (`queryFacultyDirectory`)**: `faculty_directory_unresolved_auto_promoted = false` (returns only verified/provisional master faculty records; `5` entities in isolated temp semester).
- **Reporting Eligibility (`computeDataQualitySummary`)**: `reporting_eligibility = "OFFICIAL_FACULTY_REPORTS_EXCLUDE_UNRESOLVED_ROWS"`.
- **Verified M1 Report (`RPT_VERIFIED_M1`)**: `0` rows when no M1 classification exists (`rpt_verified_m1_rows = 0`); zero unresolved rows leak into `RPT_FACULTY_SEMESTER` (`5` rows).

## 5. Gate Verdict

- **`IDENTITY_INTEGRITY_ACCEPTANCE`**: **PASS** — `3,544` unresolved identity rows (`2,130` blank + `1,414` unmatched under K20+TKB; `1,968` blank + `1,669` unmatched in TKB-only isolation) remain strictly segregated, `auto_merged_by_name = 0`, `11` homonyms are unmerged, and Golden Case `Lê Công Hiếu` passes every single numerical and isolation invariant.
