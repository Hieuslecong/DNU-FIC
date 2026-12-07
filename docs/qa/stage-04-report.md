# DNU-FIC V1.1 Lean — Stage 4 QA & Verification Report

**Baseline Commit**: `35318fb` (Stage 3 + Visual Acceptance)  
**Target Stage**: Stage 4 — Workload Engine, Faculty Classification (`D04`), Policy Configuration (`D05`), Teaching Confirmation (`D06`) & Executive Workload UI  
**Architecture**: DNU-FIC V1.1 Lean (Next.js 15 Full-stack, TypeScript, Prisma 6.6.0, PostgreSQL 16, ExcelJS, shadcn/ui, Tailwind CSS, Recharts, TanStack Table, TanStack Query, Playwright Chromium)

---

## 1. Stage 3.1 Pre-Checks & Alignment

1. **Giải trình 3.544 `UNRESOLVED_IDENTITY`**:
   - Trong workbook TKB thực tế (3.878 dòng), `2.130` dòng trống mã giảng viên và `1.414` dòng có mã giảng viên chưa khớp danh mục nhân sự chính thức (`D03`) được giữ nguyên trạng thái `lecturerId = null` (`UNRESOLVED_IDENTITY`).
   - Toàn bộ phân công chưa định danh được **tách biệt khỏi bảng tính giờ cá nhân** (`LecturerWorkloadResult`), tuyệt đối không gán tùy tiện vào hồ sơ giảng viên cá nhân hay làm sai lệch tổng giờ giảng khoa.
2. **Kiểm chứng 93 `CONFLICT` đối với thống kê giờ giảng**:
   - Các xung đột phòng/lịch trong `TeachingAssignment` giữ nguyên cờ cảnh báo để kiểm tra nghiệp vụ và không tự xóa dữ liệu gốc. Khi tính toán khối lượng ở Stage 4, các buổi `CANCELLED` / `RESCHEDULED` được loại trừ khỏi tiết kế hoạch/thực dạy còn lại, chỉ giữ lại buổi `MAKEUP` liên kết một lần.
3. **Phân biệt `home_department` vs `course_department` & RBAC**:
   - Quyền truy cập dữ liệu giảng viên, phân loại M1 và xác nhận buổi dạy tuân theo `home_department` và phạm vi vai trò (`TECH_ADMIN`, `FACULTY_LEAD`, `DEPT_HEAD`, `ACADEMIC_STAFF`, `LECTURER` chỉ xem/gửi xác nhận cho lịch cá nhân). Kiểm tra chéo khoa (`head.kt.test` truy cập/sửa hồ sơ CNTT) trả về `403 FORBIDDEN` hoặc `404`.
4. **Trạng thái bảo mật & dependency**:
   - Đã chạy `npm run typecheck`, `npm run lint`, `npm run build` và duy trì `0 Critical` runtime dependency (`next@15.5.29`), 3 High advisories runtime được kiểm soát và ghi nhận trong [dependency-security-audit.md](file:///home/aiot-ws1/DNU-FIC/docs/qa/dependency-security-audit.md). Không xem `0 Critical` là bằng chứng duy nhất; Stage 4 đã bổ sung test bảo mật RBAC, CSRF origin, cross-department `403`, over-planned authorization guard, locked semester `409`, và synthetic-policy isolation.
5. **Thống nhất Roadmap Stage 0–6**:
   - **Stage 0–1**: Repository Lean baseline, PostgreSQL 16 schema, RBAC Auth, AppShell (6 menu chính, 5 tab hồ sơ).
   - **Stage 2 / 2.1**: ExcelJS Import Pipeline, Reconciliation Ledger, PII AD–AF stripping, Idempotency & Rollback.
   - **Stage 3**: Schedule Engine (`Asia/Ho_Chi_Minh`), Conflict Detector, Faculty Directory, Faculty 360°, Weekly Planner.
   - **Stage 4 (Hiện tại)**: Faculty Classification (`D04`), Workload Policy Engine (`D05`), Teaching Confirmation (`D06`), Exact Fixed-Point Decimal Workload Calculator, Executive `/workload` & `/settings` Policy UI.
   - **Stage 5 (Kế tiếp)**: Khảo sát (`D09`) & Đánh giá Ban lãnh đạo khoa (`D10`).
   - **Stage 6 (Kế tiếp)**: Reporting Center (`/reports`) xuất Excel/PDF, Data Quality (`/quality`) nâng cao, UAT & Production Sign-off (`D12`, `D14`).

---

## 2. Verification Gates (Separated Pass / Block Status)

| Gate | Scope | Result | Evidence |
|---|---|---|---|
| **1. Schema & Migration** | `prisma migrate deploy` (`0001–0004`), clean DB `dnu_fic_verify` parity & `seed.ts` | **PASS** | Zero schema drift (`prisma migrate diff --exit-code` exit `0`) |
| **2. TypeScript & Lint** | `npm run typecheck` (`tsc --noEmit`) & `npm run lint` (`eslint .`) | **PASS** | 0 errors, 0 warnings |
| **3. Production Build** | `npm run build` (`next build` Next.js 15.5.29) | **PASS** | 32 app routes & APIs compiled cleanly |
| **4. Decimal Math & Rule Engine** | `src/services/workload/decimal-math.ts`, `workload-calculator.ts` | **PASS** | Exact fixed-point BigInt (`0.1 + 0.2 === 0.3`), fractional hours, dual-role reduction, LT/TH & class-size tiers |
| **5. D04 Classification Engine** | Per-semester versioning, bulk edit, M1 ExcelJS import (`MA_NV`/`MA_GV`), locked semester `409` | **PASS** | Tested in `tests/stage4-workload-classification.test.ts` #5 (`Cơ hữu` rejected, never auto-promoted) |
| **6. D05 Policy Engine** | Draft -> Preview Impact -> Approve (supersedes overlap atomically) -> Archive | **PASS** | Tested in `tests/stage4-workload-classification.test.ts` #6 (explicit `semester_share_ratio`, no `/ 2`) |
| **7. D06 Confirmation Engine** | Single & weekly bulk confirm, over-planned RBAC + reason `>= 5` chars, cancel/makeup anti-double-count, stable `eventKey` across re-import | **PASS** | Tested in `tests/stage4-workload-classification.test.ts` #7 (no past auto-confirm) |
| **8. Security & Isolation** | Cross-department `403`, `LECTURER` over-planned/policy block, synthetic policy isolation, Audit log, empty semester isolation | **PASS** | Stage 1 + Stage 2 + Stage 3 + Stage 4 Vitest suites all passing |
| **9. Golden Case `Lê Công Hiếu`** | Real workbook `3.878` rows imported in disposable test semester `HK2_GOLDEN_LCH_S4` | **PASS** | Verified `14` rows, `135` planned periods, `27` sessions, `3` courses, `6` sections, Week 19 = `20` periods / `4` sessions, `confirmed_periods = 0`, `m1_status = UNKNOWN`, `planned_equivalent_hours = null`, `POLICY_NOT_CONFIGURED` |
| **10. Playwright Visual Acceptance** | Chromium headless across `1920×1080`, `1440×900`, `1024×768`, `390×844` on 9 routes/tabs including `/workload`, `/settings` Policy tab, `/faculty/[id]` Tab 3 | **PASS** | `4 passed`, 0 console errors, 0 page errors, 0 5xx responses, 0 horizontal overflow; screenshots inspected in `docs/evidence/stage-04/` |
| **11. Official Policy Acceptance (`D04`, `D05`)** | Institutional sign-off with real university M1 roster & approved norm decree | **BLOCKED** | `OFFICIAL_POLICY_ACCEPTANCE: BLOCKED` — Pending official university decision files `D04` & `D05`. Not Production Ready. |

---

## 3. Deliverables Implemented

- **Database & Rules**:
  - Migration `202612070004_stage4_workload_classification_confirmation` (`TeachingConfirmation`, policy versioning & classification verification columns)
  - [faculty-classification-rules.md](file:///home/aiot-ws1/DNU-FIC/docs/faculty-classification-rules.md), [workload-policy-rules.md](file:///home/aiot-ws1/DNU-FIC/docs/workload-policy-rules.md), [teaching-confirmation-rules.md](file:///home/aiot-ws1/DNU-FIC/docs/teaching-confirmation-rules.md)
- **Workload, Classification & Confirmation Services/APIs**:
  - [decimal-math.ts](file:///home/aiot-ws1/DNU-FIC/src/services/workload/decimal-math.ts), [policy-schema.ts](file:///home/aiot-ws1/DNU-FIC/src/services/workload/policy-schema.ts), [workload-calculator.ts](file:///home/aiot-ws1/DNU-FIC/src/services/workload/workload-calculator.ts), [workload-service.ts](file:///home/aiot-ws1/DNU-FIC/src/services/workload/workload-service.ts)
  - APIs: `/api/v1/faculty/classifications` (`POST`), `/api/v1/faculty/classifications/import` (`POST`), `/api/v1/faculty/classifications/history` (`GET`), `/api/v1/policies` (`GET`/`POST`), `/api/v1/policies/[id]/{preview,approve,archive}` (`POST`), `/api/v1/confirmations` (`GET`/`POST`), `/api/v1/confirmations/bulk` (`POST`), `/api/v1/workload/summary` (`GET`), enriched `/api/v1/dashboard/summary`, `/api/v1/faculty/[id]`, `/api/v1/schedule/weekly`, `/api/v1/context`.
- **Frontend UI (6 main menus, 5 Faculty 360° tabs preserved)**:
  - Executive Workload UI: [src/app/workload/page.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/workload/page.tsx) (clickable KPIs, 4 Recharts charts, 9-column TanStack Table, filters, 30s polling)
  - Policy Settings UI: [src/components/PolicySettingsTab.tsx](file:///home/aiot-ws1/DNU-FIC/src/components/PolicySettingsTab.tsx) integrated inside [src/app/settings/page.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/settings/page.tsx) (`Quy định giờ giảng` tab)
  - Integrated controls in [src/app/faculty/page.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/faculty/page.tsx), [src/app/faculty/[id]/page.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/faculty/[id]/page.tsx), [src/app/schedule/page.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/schedule/page.tsx), and [src/app/dashboard/page.tsx](file:///home/aiot-ws1/DNU-FIC/src/app/dashboard/page.tsx).
