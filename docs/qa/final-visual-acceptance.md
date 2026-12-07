# Final Visual Acceptance Report — DNU-FIC V1.1.0-rc.2

**Status**: **PASS (4 / 4 Viewports)**  
**Runner**: Playwright Chromium Headless (`npm run test:e2e`, [visual-smoke.spec.ts](file:///home/aiot-ws1/DNU-FIC/tests/e2e/visual-smoke.spec.ts))  
**Target Server**: Next.js Standalone Production Build (`http://127.0.0.1:3001`)  
**Evidence Folder**: `docs/evidence/stage-07/`

---

## 1. Automated Cross-Viewport Results

| Viewport | Duration | Result | Console / Page / 5xx Errors | Horizontal Overflow (`scrollWidth > clientWidth`) |
|---|---|---|---|---|
| `1920x1080` (Desktop Wide) | `17.9s` | **PASS** | `0` | `false` across all screens |
| `1440x900` (Laptop Standard) | `16.8s` | **PASS** | `0` | `false` across all screens |
| `1024x768` (Compact Desktop / Tablet) | `16.1s` | **PASS** | `0` | `false` across all screens |
| `390x844` (Mobile) | `15.4s` | **PASS** | `0` | `false` across all screens |

**Total Run**: `4 passed (1.1m)`, `0` failed, `0` skipped.

---

## 2. Verified UI Flows & Print Media Check

- **6 Main Menus Preserved**: `Tổng quan`, `Giảng viên`, `Lịch & Điều phối`, `Giờ giảng & Định mức`, `Khảo sát & Đánh giá`, `Báo cáo` (plus `Cài đặt & Nguồn dữ liệu`).
- **5 Faculty 360° Tabs Preserved**: `Tổng quan`, `Lịch giảng & Lịch công tác`, `Giờ giảng & Định mức`, `Khảo sát sinh viên`, `Đánh giá & Xếp loại`.
- **Keyboard & Print Checks**: Verified `Ctrl+K` Global Search overlay and Stage 7 updated A4 print check (`page.emulateMedia({ media: "print" })`) confirming `.no-print` toolbar (`Trung tâm Báo cáo Thống nhất`) is cleanly hidden while the formal printed report header (`Danh sách giảng viên theo học kỳ`) remains visible.
- **Direct Visual Inspection**: Confirmed crisp DNU Navy `#12365A` / `#F6F8FB` layout, zero overlaps, and clean mobile stacking on [1440x900-06b-data-quality.png](file:///home/aiot-ws1/DNU-FIC/docs/evidence/stage-07/1440x900-06b-data-quality.png) and [390x844-11-reports-center.png](file:///home/aiot-ws1/DNU-FIC/docs/evidence/stage-07/390x844-11-reports-center.png).
