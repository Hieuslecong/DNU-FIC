# Stage 5B — Student Survey Privacy, Eligibility & Anonymity Rules (`D09`)

## 1. Eligibility Verification (No Public Class Code Spoofing)
- Current TKB Excel workbooks do NOT include authoritative student enrollment rosters per course section.
- Survey participation is restricted to explicitly imported or provisioned eligible student hashes (`SurveyParticipationEligibility`), where each `(campaignId, studentCodeHash)` receives a unique cryptographic one-time token (`tokenHash = SHA-256(rawToken)`).
- Public course/section codes are NEVER accepted as proof of eligibility.

## 2. Structural Anonymity Separation
- `SurveyParticipationEligibility` tracks participation state (`ELIGIBLE` → `SUBMITTED` | `REVOKED`) and has **NO foreign key, reference, or join key** to `SurveyResponse` or `SurveyAnswer`.
- `SurveyResponse` intentionally excludes `studentCodeHash`, `eligibilityId`, `tokenHash`, `ipAddress`, `userAgent`, and sub-day timestamps (stores date-only `submittedDate`).
- Raw participation tokens, student codes, and client IP addresses are NEVER logged in `AuditLog` or application error payloads.
- Because institutional SSO student attestation (`D12`/`D13`) is not yet integrated, DNU-FIC enforces structural unlinked submission in the database while honestly documenting that full external identity decoupling awaits institutional OIDC/token-issuer separation.

## 3. Anti-Duplicate, Anti-Replay & Multi-Lecturer Isolation
- Token consumption uses an atomic `updateMany` guard (`WHERE tokenHash = $1 AND status = 'ELIGIBLE'`) inside the same PostgreSQL transaction that writes the unlinked `SurveyResponse` + `SurveyAnswer` rows. Reusing or replaying a token returns `409 TOKEN_ALREADY_USED`.
- Multi-lecturer course sections require separate `SurveyCampaign` records keyed by `(semesterId, courseSectionId, lecturerId, formVersionId)` so student feedback is attributed strictly to the evaluated lecturer.

## 4. Small-Sample Disclosure Guard & Free-Text Moderation
- Each `SurveyCampaign` enforces a configurable `minResponsesToPublish` (default `5`).
- When `validResponseCount < minResponsesToPublish`, `SurveyAggregate.publishState = "WITHHELD_SMALL_SAMPLE"` and APIs return **zero numeric breakdowns and zero free-text answers**.
- Free-text responses start in `moderationStatus = "PENDING"` and are stripped of HTML/XSS. Only entries explicitly reviewed to `APPROVED_REDACTED` by `QA_OFFICER` or `FACULTY_LEAD` appear in analytics APIs.
- Synthetic campaigns (`isSynthetic = true`) are isolated from official faculty statistics; real faculty such as Golden Case `Lê Công Hiếu` receive zero synthetic survey data.
