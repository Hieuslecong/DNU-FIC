# Visual Acceptance Report — DNU-FIC V1.1 Lean (Playwright Chromium Headless)

- **Date**: 2026-12-07
- **Browser**: Playwright `@playwright/test@1.65.2` Chromium Headless (`tests/e2e/visual-smoke.spec.ts`)
- **Target**: Production build staging server (`http://127.0.0.1:3001`, synthetic PostgreSQL staging dataset — zero real PII)
- **Gates**:
  - `BROWSER_SMOKE_TEST`: **PASS**
  - `VISUAL_ACCEPTANCE`: **PASS**

---

## 1. Viewport × Screen Matrix (`4 / 4 PASSED` in `30.9s`)

| Viewport | Login | AppShell & Dashboard | Global Search (`Ctrl+K`) | Faculty Directory + Quick Drawer | Faculty 360° (5 Tabs) | Excel Import Wizard | Weekly Resource Planner | Console / Page / 5xx Errors | Doc Overflow |
|---|---|---|---|---|---|---|---|---|---|
| `1920×1080` | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `0 / 0 / 0` | `false` |
| `1440×900` | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `0 / 0 / 0` | `false` |
| `1024×768` | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `0 / 0 / 0` | `false` |
| `390×844` | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `0 / 0 / 0` | `false` |

Screenshot evidence archived in `docs/evidence/stage-03/` (32 PNG captures, synthetic data only).

---

## 2. Visual Defects Found & Fixed During Screenshot Inspection

1. **Quick Profile Drawer (`SheetContent`) Translucent Mid-Transition Render**:
   - *Symptom*: In the initial `1920x1080-04b-quick-drawer.png` capture, `SheetContent` had `data-starting-style:opacity-0 transition duration-200`, rendering semi-transparently over the table text while opening.
   - *Fix*: Updated `src/components/ui/sheet.tsx` so `SheetContent` opens immediately with crisp opaque `bg-white opacity-100`. Confirmed resolved in re-captured `1920x1080-04b-quick-drawer.png` and `390x844-04b-quick-drawer.png`.
2. **Mobile `390×844` Header Search Squeezed by Semester Selector**:
   - *Symptom*: In the initial `390x844-02-dashboard.png`, the un-capped `<select>` width (`2026-2027 • HK2_STAGE3_TEST`) squeezed the Global Search input down to ~40px.
   - *Fix*: Updated `src/components/AppShell.tsx` to wrap topbar items cleanly on narrow viewports (`min-h-16 flex-wrap py-2`) and cap selector width (`max-w-[145px] sm:max-w-[260px] truncate`). Confirmed resolved in re-captured `390x844-02-dashboard.png` and `390x844-03-global-search.png`.
3. **Unauthenticated Pre-Login `401` Console Noise + Semester Reset Across Full Page Navigation**:
   - *Symptom*: Mounting `AuthProvider` on `/login` fired `GET /api/v1/context` & `/semesters`, emitting two `401` resource errors in DevTools Console, and full-page navigation reset `selectedSemesterId`.
   - *Fix*: Updated `src/lib/auth-context.tsx` to skip `refreshContext()` on `/login` and persist `selectedSemesterId` in `sessionStorage` when valid. Result: `0` console errors across all 4 viewport runs.
4. **Sticky Mobile Weekly Resource Planner**:
   - Visually verified `390x844-07-weekly-schedule.png` and `1920x1080-07-weekly-schedule.png`: sticky header (`#12365A` + `#FF6900` today highlight), sticky lecturer column, crisp `SÁNG` / `CHIỀU` cards, `"Chưa ghi nhận lịch"` empty slots, and internal horizontal scroll without outer document overflow.
