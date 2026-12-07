# Security Final Review — DNU-FIC V1.1 Lean (Stages 1–6)

**Scope**: End-to-end review covering Auth/RBAC, CSRF, PII Exclusion (`D11`), Survey Anonymity (`D09`), Reporting Export Safety (`Stage 6A`), Reconciliation Authorization (`Stage 6B`), Coordination Concurrency (`Stage 6C`), Audit Immutability & Production Seed Guard (`Stage 6D`), and Dependencies.

---

## 1. Security Controls Matrix

| Domain | Mechanism Implemented | Verified Evidence |
|---|---|---|
| **Session & Password Security** | HMAC-SHA256 signed JWT session cookie (`jose`), `httpOnly`, `SameSite=Lax`, proxy-aware `Secure` (`X-Forwarded-Proto: https`), scrypt per-user salted password hash | Unauthenticated requests to `/api/v1/reports`, `/api/v1/data-quality/*`, `/api/v1/schedule/coordination`, `/api/v1/audit` return `401` |
| **CSRF Protection** | Server-side Origin/Host verification on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) | Stage 1, 5, 6 integration suite |
| **RBAC & `TECH_ADMIN` HR/Survey Wall** | `TECH_ADMIN` blocked (`403`) from reading confidential HR/evaluation/survey records (`hasHrQualityReadPrivilege`); `DEPT_HEAD`/`FACULTY_LEAD`/`QA_OFFICER` bound to authorized `departmentIds`; `LECTURER` scoped strictly to own `lecturerId` | Stage 5 (`head.kt.test` & `admin.demo` `403`) + Stage 6 `RPT_*` RBAC permission filtering |
| **`AD–AF` PII Exclusion (`D11`)** | `SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD` columns stripped at ExcelJS ingestion layer; zero DB columns, zero API payload keys, stripped in audit logger and excluded from XLSX reports (`RPT_FACULTY_SEMESTER` et al.) | Stage 2 & Stage 6 Vitest + Audit log payload scrubbing |
| **Excel Formula Injection Protection** | `sanitizeExcelCell()` prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` characters with `'` across XLSX cells | Verified in Stage 6 Vitest using `=HYPERLINK("http://evil.example","Click")` payload |
| **Survey Structural Anonymity (`D09`)** | `SurveyParticipationEligibility` shares zero foreign key with `SurveyResponse`; `SurveyResponse` stores date-only `submittedDate` (`00:00:00Z`), zero token/IP/student identifiers; atomic one-time token consumption (`409`); `WITHHELD_SMALL_SAMPLE` suppression | Stage 5 Vitest + [stage-05-security-review.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/stage-05-security-review.md) |
| **Audit Log Immutability** | `GET /api/v1/audit` read-only with PII key scrubbing; `POST`, `PUT`, `PATCH`, `DELETE` handlers explicitly return `405 AUDIT_LOG_IMMUTABLE` | Stage 6 Vitest `405` assertions across all 4 mutating HTTP verbs |
| **Production Demo Seed Guard** | [prisma/seed.ts](file:///home/aiot-ws1/DNU-FIC/prisma/seed.ts) throws `SECURITY_BLOCK` whenever `NODE_ENV === "production"` or `ENVIRONMENT === "production"` (unless explicitly overridden in staging with `ALLOW_DEMO_SEED_IN_NON_PROD=YES_I_UNDERSTAND`) | Stage 6 Vitest production guard test (`seedProductionGuard`) |
| **Input & XSS Sanitization** | Strict Zod schemas across endpoints, HTML/script stripping (`sanitizePlainText`), and URL protocol allowlist rejecting `javascript:` (`422`) | Stage 5 & 6 Vitest |

---

## 2. Production Dependency Security Posture

Audited via `npm audit --omit=dev` (see detailed breakdown in [dependency-security-audit.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-security-audit.md)):
- **Production (`npm audit --omit=dev`)**: **`0 Critical`**, `3 High` (`postcss@8.4.31`, `sharp@0.34.5` disabled via `images: { unoptimized: true }`, `zod@3.24.3` mitigated with strict payload/length bounds), `8 Moderate`, `0 Low`.
- **Operational Requirement Before Production Go-Live (`D12`)**: Terminate TLS at reverse proxy (`https://`), generate fresh `AUTH_SECRET` and DB password outside Git, and block database port `54322` from external network exposure.
