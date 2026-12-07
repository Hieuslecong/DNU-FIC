# Stage 1 QA & Gate Report — V1.1 Lean Foundation

```text
Stage / commit / environment: Stage 1 (V1.1 Lean Architecture) / Linux x86_64, Node v22.23.5, npm 12.2.2, PostgreSQL 16 (dnu-fic-db via Docker), Next.js 15.5.12, Prisma 6.6.0
Scope implemented (FR/BR/NFR IDs):
  - V1.1 Lean Architecture pivot: single Next.js Full-stack repo + Prisma + PostgreSQL 16 (removed FastAPI/Python/Redis/Celery/ECharts/Clerk/Sentry/AI SDK)
  - Upstream Kiranism audit (commit 19e3db06d678eb0283a6bef59e7315029e76eaaf, MIT) & Dependency Inventory
  - FR-01 (semesters & academic weeks), FR-02/03 (accentless search, directory, M1 unknown-by-default), FR-20 (scryptSync + jose HttpOnly cookie/Bearer auth, RBAC + department/self scope, append-only audit_logs)
  - UI Shell: 6 primary menus (/dashboard, /faculty, /schedule, /workload, /quality, /reports) + /settings, 5-tab Faculty Profile (/faculty/[id]), Quick Profile Sheet, Global Search (Ctrl+K), Semester Context
Changed files and migrations:
  - docs/adr/ADR-002-v1.1-lean-nextjs-prisma.md
  - docs/dependency-inventory.md, docs/architecture.md, docs/implementation-plan.md, docs/qa/stage-01-report.md
  - package.json, package-lock.json, tsconfig.json, next.config.ts, postcss.config.mjs, eslint.config.mjs, vitest.config.ts, Dockerfile, docker-compose.yml, .env.example, NOTICE
  - prisma/schema.prisma, prisma/seed.ts, prisma/migrations/202612070001_init_v1_1_foundation/migration.sql
  - src/lib/{auth.ts,prisma.ts,vietnamese.ts,utils.ts,api-client.ts,auth-context.tsx}
  - src/app/api/v1/{health,auth/login,auth/logout,auth/me,context,semesters,semesters/[id]/weeks,search,faculty,faculty/[id],audit}/route.ts
  - src/components/{AppShell.tsx,StateViews.tsx,ui/*}
  - src/app/{layout.tsx,globals.css,providers.tsx,page.tsx,login/page.tsx,dashboard/page.tsx,faculty/page.tsx,faculty/[id]/page.tsx,schedule/page.tsx,workload/page.tsx,quality/page.tsx,reports/page.tsx,settings/page.tsx}
  - tests/stage1-foundation.test.ts
Commands actually executed:
  - npx prisma generate && npx prisma db push --force-reset && npx tsx prisma/seed.ts
  - npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/202612070001_init_v1_1_foundation/migration.sql
  - npx prisma migrate resolve --applied 202612070001_init_v1_1_foundation && npx prisma migrate status
  - npm run typecheck && npm run lint && npm run build
  - npm test (vitest run against real PostgreSQL dnu-fic-db)
Tests: PASS
  - TypeScript (`tsc --noEmit`): PASS (0 errors)
  - ESLint (`eslint .`): PASS (0 errors)
  - Offline Next.js Production Build (`next build`): PASS (21/21 routes/pages compiled)
  - Vitest Integration Suite (`tests/stage1-foundation.test.ts`): PASS (5/5 tests passed against PostgreSQL 16: health/DB, 401 unauth & bad login, department scope isolation + M1 verified filter + accentless Vietnamese search, lecturer self-scope & 403 RBAC, context + 12 weeks + audit logs)
UI review findings:
  - Offline-safe Vietnamese CSS font stack used instead of next/font/google to prevent external CDN build failures.
  - 6 primary menus + Settings utility + 5-tab Faculty Profile + Sheet drawer built with Navy (#12365A), Orange (#FF6900), and Canvas (#F6F8FB) tokens.
  - Visual browser screenshots (1920x1080/1440x900/1024x768/mobile) NOT RUN yet (deferred to Stage 2/3 visual QA pass).
Data-integrity and security review findings:
  - Passwords hashed with Node crypto.scryptSync + timingSafeEqual; JWT signed with jose HS256 in HttpOnly SameSite=Lax cookie.
  - Department and self-scope enforced server-side across /search, /faculty, /faculty/[id], /audit, and /semesters.
  - Synthetic seed isolated in prisma/seed.ts with isSynthetic=true; no real PII or raw Excel files present.
Assumptions / policy decisions / blockers:
  - D01-D14 remain PROVISIONAL/UNKNOWN/DISABLED until policy owner sign-off.
  - Real TKB .xlsx workbook not yet provided in workspace; Stage 2 will implement ExcelJS parser with synthetic golden fixtures and opt-in real source audit.
Fixes and regression results:
  - Replaced V1.0 dual-stack FastAPI+Next.js draft with V1.1 Lean Next.js Full-stack + Prisma architecture; verified clean typecheck, lint, offline build, and 5/5 PostgreSQL tests.
Gate: PASS (Stage 1 V1.1 Foundation complete)
Next safe stage: Stage 2 — ExcelJS Import Pipeline (T01-T08, T52)
```
