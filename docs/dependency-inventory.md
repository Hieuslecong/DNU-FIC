# Dependency Inventory & Upstream Audit — DNU-FIC V1.1

## 1. Upstream Baseline Audit
- **Repository**: `https://github.com/Kiranism/next-shadcn-dashboard-starter`
- **Pinned Commit**: `19e3db06d678eb0283a6bef59e7315029e76eaaf`
- **License**: MIT License (`Copyright (c) 2023 Kiranism`) — attribution retained here and in `NOTICE`.
- **Audit Action**: Extracted only needed UI primitives (`src/lib/utils.ts`, `src/components/ui/*` based on `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge`). Stripped demo routes (`kanban`, `product`, `billing`, `chat`) and extraneous SDKs.

## 2. Stripped Upstream Dependencies (Not Installed)
| Package(s) | Reason Removed |
|---|---|
| `@clerk/nextjs` | Replaced with first-party PostgreSQL + `scryptSync` + `jose` HttpOnly session auth (no external SaaS dependency) |
| `@sentry/nextjs` | Removed external telemetry; structured server logging & `AuditLog` used instead |
| `ai`, `@ai-sdk/react` | Outside V1 scope (no AI grading/chat) |
| `@dnd-kit/*`, `embla-carousel-react`, `input-otp`, `vaul`, `react-resizable-panels`, `kbar`, `nuqs`, `zustand` | Unneeded UI complexity; native React/URLSearchParams/`cmdk` or simple state used instead |
| `@faker-js/faker` | Synthetic seed uses explicit, deterministic Vietnamese academic fixtures |
| `next-themes`, `motion`, `nextjs-toploader` | Single Light Design System (`#F6F8FB`, `#12365A`, `#FF6900`) per `02_UI_UX.md` |

## 3. Retained / Active Production Dependencies
| Package | Purpose | License |
|---|---|---|
| `next`, `react`, `react-dom` | Full-stack App Router & Route Handlers | MIT |
| `@prisma/client` | Type-safe PostgreSQL ORM | Apache-2.0 |
| `@tanstack/react-query` | Data fetching, cache invalidation & 15–30s polling | MIT |
| `@tanstack/react-table` | Server-paginated / sortable data tables | MIT |
| `recharts` | Interactive weekly/workload/survey charts | MIT |
| `zod` | Schema & API input validation | MIT |
| `exceljs` | Real `.xlsx` import parsing (hidden rows, K20) & scoped Excel export | MIT |
| `jose` | Edge/Node JWT signing & verification (`HttpOnly` cookie / Bearer) | MIT |
| `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `@tabler/icons-react`, `sonner` | shadcn/ui component primitives & accessible icons/toasts | MIT / ISC |

## 4. Development & QA Dependencies
| Package | Purpose |
|---|---|
| `prisma` | Schema migration & client generation |
| `typescript`, `@types/node`, `@types/react`, `@types/react-dom` | Strict TypeScript typechecking (`tsc --noEmit`) |
| `tailwindcss`, `@tailwindcss/postcss`, `tw-animate-css` | Tailwind CSS v4 design tokens |
| `eslint`, `eslint-config-next` | Static linting (`npm run lint`) |
| `vitest`, `tsx` | Unit & real-PostgreSQL integration tests (`npm test`) |
