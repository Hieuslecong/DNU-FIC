# Stage 1.1 Verification Report — DNU-FIC V1.1 Lean

- **Date**: 2026-12-07
- **Branch / Base Commit**: `master` (Stage 1 baseline `979b9c3`)
- **Database Engine**: PostgreSQL 16 (`dnu-fic-db`, `127.0.0.1:54322`)
- **Stage Gate Summary**:
  - `FOUNDATION_VERIFICATION`: **PASS**
  - `SECURITY_ACCEPTANCE`: **PASS**
  - `VISUAL_ACCEPTANCE`: **BLOCKED** (Chrome remote debugging `DevToolsActivePort` not active on host)

---

## 1. Database Migration & Drift Verification (`PASS`)

Verified migrations `202612070001_init_v1_1_foundation` and `202612070002_stage2_import_pipeline` on a completely clean disposable database (`dnu_fic_verify`) without using `db push --force-reset`:

1. Created clean disposable database `dnu_fic_verify`.
2. Executed `prisma migrate deploy` targeting `dnu_fic_verify`:
   - Both `202612070001_init_v1_1_foundation` and `202612070002_stage2_import_pipeline` applied with exit code `0`.
3. Executed `prisma migrate diff --from-url .../dnu_fic_verify --to-schema-datamodel prisma/schema.prisma --exit-code`:
   - Output: `No difference detected.` (exit code `0`).
4. Dropped `dnu_fic_verify`.

---

## 2. Security Audit & Hardening (`PASS`)

Audited `src/lib/auth.ts`, `src/app/api/v1/auth/{login,logout,me}/route.ts`, `src/app/api/v1/semesters/route.ts`, `src/app/api/v1/faculty{,/[id]}/route.ts`, `src/app/api/v1/audit/route.ts`, and `src/app/login/page.tsx`:

### Hardening Changes Implemented
1. **Stateful Session Revocation (`UserSession`)**:
   - Added `user_sessions` table (`jti` unique, `user_id`, `expires_at`, `revoked_at`, `ip_address`, `user_agent`).
   - Signed JWTs include `jti`; `getAuthContext()` rejects missing, expired, or revoked sessions even if the cryptographic signature is valid.
   - `POST /api/v1/auth/logout` revokes the `UserSession` (`revoked_at = NOW()`), clears the cookie, and records `AUTH_LOGOUT` in `audit_logs`.
2. **Login Rate Limiting (`src/lib/rate-limit.ts`)**:
   - Enforces a 10 failed attempts / 15 minutes window per `username + clientIp`, returning HTTP `429 RATE_LIMITED` with `Retry-After` header.
   - Failed login attempts (`USER_NOT_FOUND`, `ACCOUNT_DISABLED`, `BAD_PASSWORD`) are written to `audit_logs` (`AUTH_LOGIN_FAILED`) without leaking account existence in HTTP responses (`401`).
3. **CSRF Origin Verification (`verifyCsrfOrigin`)**:
   - Enforced on cookie-authenticated state-changing endpoints (`POST /api/v1/auth/logout`, `POST /api/v1/semesters`, and Stage 2 `/api/v1/imports*`), rejecting cross-origin or missing-origin cookie mutations with HTTP `403 CSRF_ORIGIN_MISMATCH`.
   - `Authorization: Bearer` API calls remain exempt from CSRF checks.
4. **Cookie & Secret Hardening**:
   - `Set-Cookie` sets `HttpOnly; SameSite=Lax; Path=/` and `Secure` when `NODE_ENV === 'production'`.
   - `getSecretKey()` refuses the fallback dev secret when `NODE_ENV === 'production'`.
   - Verified `src/app/login/page.tsx` does not embed demo passwords in client bundles.

### Verification Evidence (`tests/stage1-foundation.test.ts` — `6/6 PASS`)
- `scrypt` password hashing uses unique random salts and constant-time comparison.
- Session revocation on `/api/v1/auth/logout` immediately invalidates previously active tokens (`401`).
- Expired `UserSession` rejected with `401`.
- Cross-origin cookie `POST` rejected with `403`; same-origin cookie `POST` succeeds (`200`).
- Cross-department IDOR: `dean.cntt` querying an existing `KT` lecturer UUID returns `404 LECTURER_NOT_FOUND`.
- Disabled user (`is_active = false`): existing session immediately rejected (`401`) and new login fails (`401`).
- Login brute-force triggers HTTP `429` + `Retry-After` after 10 failures.
- Audit log entries persisted cleanly.

---

## 3. Visual Smoke Test (`BLOCKED`)

Attempted automated browser verification via the `browser` subagent (`chrome_devtools` MCP) against running Next.js dev server (`http://localhost:3001`) at `1920×1080`, `1440×900`, `1024×768`, and `390×844` for AppShell, Faculty Directory, and Faculty 360°:

- **Result**: `BLOCKED` immediately on `list_pages`:
  - `Could not find DevToolsActivePort for chrome at /home/aiot-ws1/.config/google-chrome/DevToolsActivePort`
- **Action Required to Unblock**: Launch Google Chrome with remote debugging enabled (`chrome://inspect/#remote-debugging` or `--remote-debugging-port`) on the host and re-run the browser visual smoke test before any Production / UAT sign-off.
