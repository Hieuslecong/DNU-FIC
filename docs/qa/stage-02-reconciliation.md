# Stage 2.1 — Data Integrity Reconciliation Report

- **Date**: 2026-12-07
- **Target Workbook**: `TKB kỳ 2 2026-2027 (22-11) - Thêm lớp tín chỉ.xlsx` (local audit path outside Git)
- **SHA-256**: `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca`
- **Verification Script**: `scripts/reconcile-stage2.ts`
- **Gate Statuses**:
  - `DATA_RECONCILIATION`: **PASS**
  - `IMPORT_IDEMPOTENCY`: **PASS**
  - `ROLLBACK_INTEGRITY`: **PASS**

---

## 1. Accounting Ledger: `3,878` Source Rows → `3,637` Assignments → `3,544` Unchanged

### A. Workbook Input Breakdown
| Sheet | Total Grid Rows | Header Rows | Numbering Row Skipped | Blank / Format-Only Ignored | Parsed Data Rows | Hidden Rows Read | AutoFilter |
|---|---:|---:|---|---:|---:|---:|---|
| `TKB` (Primary) | 3,882 | 2 | Yes (Row 3) | 1 | **3,878** | **3,865** | Yes (`A2:AU3881`) |
| `K20` (Auxiliary Audit) | 2,790 | 2 | No (Data at Row 3) | 2,741 | **47** | 0 | Yes (`A2:AU49`) |

*Policy check*: `K20` rows (`47`) are compared solely for reconciliation (`6` diff/only issues logged) and are **never auto-appended** into `teaching_assignments`.

### B. Explaining `3,878` Source Rows vs `3,637` Applied Assignments (`Δ = 241`)
Direct key-collision inspection across all `3,878` parsed `TKB` rows (`scripts/reconcile-stage2.ts`) proved:
- **Unique canonical `businessKey` count**: `3,637`
- **Colliding duplicate rows**: `241`
  - Colliding rows identical in ALL fields (`groupRaw`, `theory/practice weekFrom/weekTo`, `plannedPeriods`, course, section, lecturer, day, session, room, date range): **`241 / 241`** (`exactCanonicalSame = 241`, `differInGroup = 0`, `differInWeeks = 0`, `differInPlannedPeriods = 0`).
  - Example observed duplicates: Nursing practicum sections `NUR5001`, `NUR5002`, `NUR5003`, `NUR5004` at rows `158..167` repeated verbatim at rows `168..178` (differing only in `TT` sequence column).
- **Initial Apply Breakdown (`Batch #1`)**:
  - `UNRESOLVED_IDENTITY`: `3,544` → created in DB with `lecturer_id = null` (raw codes/names retained for verification)
  - `CONFLICT`: `93` (`91` slot overlap candidates, `1` `INVALID_DATE`, `1` `DATE_RANGE_INVALID`) → created in DB with conflict issues preserved
  - `DUPLICATE`: `241` → quarantined in `import_rows` (`not applied` to avoid double-counting)
  - **Total created assignments**: `3,544 + 93 = 3,637` (`3,637 + 241 = 3,878` exact!)

### C. Explaining `3,637` Assignments vs `3,544` `UNCHANGED` on Re-Import (`Δ = 93`)
When re-uploading the exact same workbook (`Batch #2`):
- `DUPLICATE`: `241` (same in-file duplicates)
- `UNCHANGED`: `3,544` (exact canonical match with `Batch #1` rows)
- `CONFLICT`: `93` (same `93` slot/date-conflict rows continue to trigger conflict review priority rather than silently clearing warnings)
  - Crucially, **all `93` of `93` `CONFLICT` rows had `diffJson === null`** (zero attribute change vs PostgreSQL).
  - Following Stage 2.1 review, `approveAndApplyImport()` was tightened so `existing && row.diffJson === null && existing.status === "ACTIVE"` skips redundant DB writes during re-apply.

---

## 2. Canonical Business-State Idempotency Proof

Computed SHA-256 checksum across all domain tables (`courses`, `academic_classes`, `course_sections`, `rooms`, `teaching_assignments`) sorted canonically, excluding operational logs (`audit_logs`, `import_batches`, `import_rows`):

| Metric | After Apply #1 | After Apply #2 (Identical File Re-Import) |
|---|---|---|
| `courses` | 388 | 388 |
| `academic_classes` | 444 | 444 |
| `course_sections` | 2,291 | 2,291 |
| `rooms` | 214 | 214 |
| `teaching_assignments` | 3,637 | 3,637 |
| **Canonical SHA-256** | `cacc0e432c16b271734a002e29e7fa5eb4a1fcd4e05a6a508d346cb4b0f0bb17` | `cacc0e432c16b271734a002e29e7fa5eb4a1fcd4e05a6a508d346cb4b0f0bb17` |

**Result**: Byte-for-byte checksum identical (`Checksum match = true`).

---

## 3. Seven-Case Rollback & Integrity Matrix (`tests/stage2-import.test.ts`)

| Case | Scenario Verified | Observed Behavior |
|---|---|---|
| 1 | Clean rollback (no post-import edits) | Assignments transitioned to `ROLLED_BACK`; batch marked `ROLLED_BACK` |
| 2 | Manual edit post-import (`isManuallyEdited = true`) | Edited assignment preserved (`status = ACTIVE`), `preserved_manual_edits = 1` |
| 3 | Newer import batch supersedes older batch | Rolling back older batch preserves newer batch's update (`preserved_superseded = 1`) |
| 4 | Related child record created post-import (`ScheduleException`) | Compensated rollback preserves `ScheduleException` cleanly without cascade loss |
| 5 | Concurrent double-approve (`Promise.all`) | Atomic conditional `updateMany` yields exactly `1 × 200` and `1 × 409` |
| 6 | Concurrent approve + rollback (`Promise.all`) | Rollback transitions batch safely (`200`), stale approve rejected (`409`) |
| 7 | Mid-transaction DB failure | PostgreSQL `$transaction` rolls back all partial inserts; batch marked `FAILED` |

---

## 4. Department Scope & Identity Rules Verified

- **`home_department` vs `course_department`**: `Lecturer.departmentId` (`home_department`) is never overwritten by `TeachingAssignment.departmentId` (`KHOA QUẢN LÝ HỌC PHẦN`).
- **M1 Non-Inference**: Raw `CH/TG = Cơ hữu` never upgrades `m1_status` from `UNKNOWN` to `VERIFIED_M1`.
- **Cross-Department Isolation**: `KT` department head (`head.kt.test`) receives `403 FORBIDDEN` on `CNTT` import upload, detail, approve, rollback, and CSV export.
