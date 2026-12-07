# Final Security Acceptance Report — DNU-FIC V1.1.0-rc.2

**Status**: **PASS FOR CONTROLLED STAGING / INTERNAL PILOT** *(Requires TLS termination, `AUTH_SECRET` rotation, and institutional SSO `D12` before Production)*

---

## 1. Security Controls Verified in Stage 7

| Control Domain | Implementation & Hardening | Verification Result |
|---|---|---|
| **Authentication & Session Hygiene** | Password hashing (`scrypt`), signed JWT (`HS256`), DB-backed `UserSession` (`jti` revocation check on every request), disabled/synthetic guards | Verified across Stages 1 & 7 ([stage1-foundation.test.ts](file:///home/aiot-ws1/DNU-FIC/tests/stage1-foundation.test.ts)) |
| **CSRF & Origin Protection** | `verifyCsrfOrigin` enforces matching `Origin`/`Referer` host against `Host` / `X-Forwarded-Host` on cookie-authenticated mutations | `403 CSRF_ORIGIN_MISMATCH` verified |
| **7-Role RBAC & Tenant/Dept Scope** | Enforced across APIs & Reporting: `FACULTY_LEAD`, `DEPT_HEAD`, `ACADEMIC_STAFF`, `QA_OFFICER`, `AUDITOR`, `LECTURER`, `TECH_ADMIN` | Full matrix verified in [stage7-uat-audit.test.ts](file:///home/aiot-ws1/DNU-FIC/tests/stage7-uat-audit.test.ts) |
| **`TECH_ADMIN` HR/Survey Privacy Wall** | `TECH_ADMIN` strictly blocked (`403`) from faculty evaluation contents, survey internals/free-text, M1 classifications, and HR report previews/exports | Verified across Stages 5, 6, 7 |
| **IDOR & Scope Hardening (`P1-02`, `P1-03`)** | Stage 7 remediated `LECTURER` `?lecturer_id` override in `REPORT_REGISTRY` & coordination routes, and scoped `RPT_TKB_RECONCILIATION` batches by authorized departments | `403 FORBIDDEN_SCOPE` & department isolation asserted in Stage 7 Vitest |
| **PII Redaction (`D11`)** | ExcelJS parser strips raw `AD–AF` (`SỐ HỢP ĐỒNG`, `SỐ BẢO HIỂM`, `CCCD`) prior to DB persistence, logs, API payloads, exports, and Git | Verified on real DNU workbook (`3,878 + 47` rows) |
| **DB-Level Audit Immutability (`P1-01`)** | Migration `0007` installs PostgreSQL `trg_audit_logs_immutable` trigger blocking direct SQL `UPDATE`/`DELETE` alongside API `405` rejection | Verified via direct SQL trigger failure tests (`P0001`) |
| **Export Injection Sanitization** | `sanitizeExcelCell` escapes `=`, `+`, `-`, `@`, `\t`, `\r` prefixes in `.xlsx` and `.csv` exports | Neutralized `=HYPERLINK(...)` verified |
| **Production Seed Guard** | `prisma/seed.ts` aborts with `SECURITY_BLOCK` when `NODE_ENV=production` or `ENVIRONMENT=production` | Verified via Vitest |

---

## 2. Production Dependency Audit (`npm audit --omit=dev`)

Executed cleanly against lockfile without dev dependencies:
- **Critical**: `0`
- **High**: `3` (`postcss@8.4.31`, `sharp@0.34.5`, `zod@3.24.3` — major-version framework constraints)
- **Moderate**: `8` (`total: 11`)

**Mitigation Posture**:
1. `postcss` executes only during Next.js CSS build pipeline, never on untrusted runtime user CSS input.
2. `sharp` exposure is neutralized by keeping `images: { unoptimized: true }` cleanly inside `next.config.ts` and processing no untrusted user image uploads.
3. `zod` schemas enforce bounded input lengths, enums, UUID regex checks, and explicit max upload size checks (`MAX_UPLOAD_BYTES`) before validation.
4. Dev-only `vitest` tree advisories are excluded from `Dockerfile` production runner stage and `npm audit --omit=dev`.
