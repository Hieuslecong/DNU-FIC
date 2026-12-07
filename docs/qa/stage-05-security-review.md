# DNU-FIC V1.1 Lean — Stage 5 Security & Privacy Review

**Scope**: Evaluation Workflow (`Stage 5A`), Anonymous Student Surveys (`Stage 5B`), Quality Management APIs & UI (`Stage 5C`).  
**Verification Method**: Static audit of route handlers & Prisma schema + automated adversarial integration tests in [stage5-quality-evaluation-survey.test.ts](file:///home/aiot-ws1/DNU-FIC/tests/stage5-quality-evaluation-survey.test.ts).

---

## 1. Access Control & Privacy Separation

| Control | Implementation | Verification |
|---|---|---|
| `TECH_ADMIN` HR/Survey Privacy Wall | `hasHrQualityReadPrivilege(auth)` excludes pure `TECH_ADMIN` from reading `/api/v1/quality/summary`, `/evaluations`, `/evaluations/[id]`, `/surveys`, and `/surveys/[id]/analytics` | Tested with `admin.demo` -> HTTP `403 FORBIDDEN` on summary, evaluations, and surveys |
| Department & Self Isolation | `canAccessLecturerQualityRecord` and `canManageDepartmentQuality` bind `DEPT_HEAD` / `QA_OFFICER` to `authorizedDepartmentIds()` and `LECTURER` to `auth.user.lecturerId` | Tested with `head.kt.test` (`KT`) querying `CNTT` evaluations, creating `CNTT` cycle, and reading `CNTT` survey analytics -> HTTP `403 FORBIDDEN` |
| Self-Review / Self-Approval Block | `evaluateAssessmentTransition` & `POST /evaluations/[id]/reviews` reject owner actions (`auth.user.lecturerId === assessment.lecturerId`) on leadership review/approval transitions | Tested with `lecturer.demo` attempting `APPROVE` and `POST /reviews` on own dossier -> HTTP `403` |
| Survey Moderation Authority | `GET/POST /api/v1/quality/surveys/[id]/moderate` restricted to `QA_OFFICER` and `FACULTY_LEAD` within department | Tested with `lecturer.demo` attempting comment moderation -> HTTP `403 FORBIDDEN` |

## 2. Structural Survey Anonymity (`D09`)

1. **Zero Schema Linkage**: `SurveyParticipationEligibility` (`studentCodeHash`, `tokenHash`, `status`, `submittedAt`) has NO foreign key or reference column pointing to `SurveyResponse` or `SurveyAnswer`.
2. **Minimal Unlinked Response Record**: `SurveyResponse` stores only `(id, campaignId, semesterId, courseSectionId, lecturerId, submittedDate @db.Date, isValid, isSynthetic)` — verified in DB query inside Vitest to contain zero `studentCode`, `studentCodeHash`, `tokenHash`, `eligibilityId`, `ipAddress`, or sub-day timestamp (`getUTCHours() === 0`, `getUTCMinutes() === 0`).
3. **One-Time Atomic Token Consumption**: `POST /api/v1/quality/surveys/[id]/submit` atomically updates `SurveyParticipationEligibility` where `{ status: "ELIGIBLE" }` inside a database transaction (`$transaction`). Replay with a used token fails with HTTP `409 TOKEN_ALREADY_USED`.
4. **Small-Sample Disclosure Suppression**: When valid responses are strictly below `campaign.minResponsesToPublish`, `GET /api/v1/quality/surveys/[id]/analytics` and `/api/v1/faculty/[id]` enforce `publish_state = "WITHHELD_SMALL_SAMPLE"` and emit `summary: null` and `moderated_comments: []`.
5. **Non-Exposure of Student Identifiers**: `POST /api/v1/quality/surveys/[id]/eligibility` stores HMAC-SHA256 `studentCodeHash` and SHA-256 `tokenHash`, returning masked student codes in response and logging only aggregate counts (`issued_count`, `duplicate_skipped`) to `AuditLog`.

## 3. Input Sanitization, Concurrency & Immutability

- **XSS Neutralization**: `sanitizePlainText` strips `<script>`, `<style>`, inline HTML tags, `javascript:`, `vbscript:`, and `on*=` handlers on self-assessments, leadership reviews, improvement plans, and survey free-text answers before persistence and rendering.
- **Evidence Reference URL Allowlist**: `validateSafeReferenceUrl` in `POST /api/v1/quality/evaluations/[id]/evidence` only allows relative `/` paths or `http:`/`https:` URLs plus allowlisted document MIME types (`pdf`, `xlsx`, `docx`, `png`, `jpeg`). Confirmed `javascript:alert(1)` returns HTTP `422 UNSAFE_URL`.
- **Optimistic Concurrency & Immutability**: `PATCH /api/v1/quality/evaluations/[id]` and `POST /transition` verify `expected_version` atomically; stale writes return HTTP `409 CONCURRENT_MODIFICATION`. Once `FINALIZED`, `PATCH` and `POST /reviews` return `409`; only `FACULTY_LEAD` can invoke `REOPEN` with an explicit reason (`>=10` chars), recorded immutably in both `EvaluationApprovalEvent` and `AuditLog`.
