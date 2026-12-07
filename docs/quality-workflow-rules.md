# Stage 5A — Evaluation Workflow & Leadership Review Rules (`D10`)

## 1. Evaluation Cycle States
Every evaluation cycle (`EvaluationCycle`) scoped by Academic Year, Semester, Department/Unit, and optional Target Category (`VERIFIED_M1`, `OTHER_CORE`, `VISITING`, `ALL`) follows the state machine:
- `DRAFT` → `OPEN` → `UNDER_REVIEW` → `FINALIZED` → `ARCHIVED`

## 2. Self-Assessment & Approval State Machine
Every lecturer self-assessment (`LecturerSelfAssessment`) is isolated per `(cycleId, lecturerId)` with optimistic concurrency (`version`):
- Allowed transitions:
  - `DRAFT` → `SUBMITTED` (`SUBMIT`, actor = owning Lecturer or authorized Academic Staff / Faculty Lead)
  - `SUBMITTED` → `UNDER_REVIEW` (implicit when `DEPT_HEAD` / `FACULTY_LEAD` posts review, or explicit review step)
  - `SUBMITTED | UNDER_REVIEW` → `REVISION_REQUESTED` (`REQUEST_REVISION`, requires non-empty reason, actor = `DEPT_HEAD` | `FACULTY_LEAD`)
  - `REVISION_REQUESTED` → `SUBMITTED` (`SUBMIT`, actor = owning Lecturer)
  - `SUBMITTED | UNDER_REVIEW` → `APPROVED` (`APPROVE`, actor = `FACULTY_LEAD` or configured approver role; **self-approval strictly blocked**)
  - `SUBMITTED | UNDER_REVIEW` → `REJECTED` (`REJECT`, requires reason, actor = `FACULTY_LEAD`)
  - `APPROVED | REJECTED` → `FINALIZED` (`FINALIZE`, actor = `FACULTY_LEAD`; freezes self-assessment, reviews, evidences, and improvement plan)
  - `FINALIZED` → `UNDER_REVIEW` (`REOPEN`, actor = `FACULTY_LEAD` ONLY, requires mandatory reason `>= 10` characters, recorded in immutable `EvaluationApprovalEvent` and `AuditLog`)

## 3. Data & Role Integrity
- Teaching metrics inside Evaluation Detail are aggregated dynamically from Stage 4 `TeachingConfirmation` (`confirmed_periods`, `confirmed_equivalent_hours`). Unconfirmed sessions are NEVER converted into official teaching achievements.
- Every `EvaluationReview` stores `reviewerId`, `reviewerRole`, `content` (XSS-sanitized), `recommendation`, `status` (`DRAFT` | `SUBMITTED`), `version`, `evidenceRef`, and timestamp.
- `TECH_ADMIN` does NOT have default read access to HR evaluation reviews or confidential self-assessment commentary unless explicitly granted `FACULTY_LEAD` or `DEPT_HEAD`.
- Finalized records (`status === "FINALIZED"`) cannot be modified directly via `PATCH` or `POST /reviews`; any change requires an explicit audited `REOPEN` first.
