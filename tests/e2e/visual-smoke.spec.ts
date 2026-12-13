import fs from "fs";
import path from "path";
import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "390x844", width: 390, height: 844 },
];

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_SCREENSHOT_DIR ?? "docs/evidence/stage-07"
);
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

test.describe("DNU-FIC V1.1 Visual Acceptance & E2E (Playwright Chromium Headless)", () => {
  for (const vp of VIEWPORTS) {
    test(`renders all 7 required screens cleanly at ${vp.name}`, async ({ page }) => {
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      const failedResponses: string[] = [];

      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("pageerror", (err) => {
        pageErrors.push(err.message);
      });
      page.on("response", (res) => {
        if (res.status() >= 500) {
          failedResponses.push(`${res.status()} ${res.url()}`);
        }
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Login Screen
      await page.goto("/login", { waitUntil: "networkidle" });
      await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-01-login.png`),
        fullPage: false,
      });

      await page.fill("#username", "dean.cntt");
      await page.fill("#password", "DemoUser@2026!");
      await page.getByRole("button", { name: "Đăng nhập" }).click();

      // 2. AppShell & Dashboard (switch to HK2_STAGE3_TEST if seeded so real Stage 3 data renders)
      await page.waitForURL("**/dashboard");
      await expect(page.getByRole("heading", { name: "Tổng quan điều hành khoa" })).toBeVisible();
      const semSelect = page.getByLabel("Chọn học kỳ");
      const matchingSem = semSelect.locator("option", { hasText: "HK2_STAGE3_TEST" });
      const stage3Option = (await matchingSem.count()) > 0
        ? await matchingSem.getAttribute("value")
        : null;
      if (stage3Option) {
        await semSelect.selectOption(stage3Option);
      }
      await page.waitForTimeout(600);
      const dashOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(dashOverflow, `Horizontal overflow on Dashboard at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-02-dashboard.png`),
        fullPage: false,
      });

      // 3. Global Search (Ctrl+K)
      if (vp.width >= 768) {
        await page.keyboard.press("Control+k");
      } else {
        await page.getByLabel("Tìm kiếm toàn cục").click();
      }
      const searchBox = page.getByLabel("Tìm kiếm toàn cục");
      await searchBox.fill("nguyen minh quan");
      await expect(page.getByText("Nguyễn Minh Quân").first()).toBeVisible({ timeout: 8000 });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-03-global-search.png`),
        fullPage: false,
      });
      await page.keyboard.press("Escape");

      // 4. Faculty Directory + Quick Profile Drawer (sort by Tiết phân công kỳ to show active assigned rows)
      await page.goto("/faculty", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { name: "Danh mục Giảng viên" })).toBeVisible();
      await expect(page.getByText("Nguyễn Minh Quân").first()).toBeVisible({ timeout: 8000 });
      await page.getByRole("button", { name: /Tiết phân công kỳ/i }).click();
      await page.waitForTimeout(400);
      const facOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(facOverflow, `Horizontal overflow on Faculty Directory at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-04-faculty-directory.png`),
        fullPage: false,
      });

      // Open Quick Profile Drawer on first lecturer
      await page.getByRole("button", { name: "Tra cứu nhanh" }).first().click();
      await expect(page.getByRole("link", { name: /Xem hồ sơ đầy đủ/i })).toBeVisible();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-04b-quick-drawer.png`),
        fullPage: false,
      });

      // 5. Faculty 360° (5 Tabs + Tab 3 Workload)
      await page.getByRole("link", { name: /Xem hồ sơ đầy đủ/i }).click();
      await page.waitForURL("**/faculty/**");
      await expect(page.getByRole("button", { name: "1. Tổng quan" })).toBeVisible();
      await expect(page.getByRole("button", { name: "5. Đánh giá & Nhận xét" })).toBeVisible();
      const profOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(profOverflow, `Horizontal overflow on Faculty 360 at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-05-faculty-360.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "3. Giờ giảng" }).click();
      await expect(page.getByRole("heading", { name: /Phân bố Tiết Kế Hoạch theo Tuần/i })).toBeVisible();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-05b-faculty-360-workload.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "4. Khảo sát" }).click();
      await page.waitForTimeout(300);
      const tab4Overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(tab4Overflow, `Horizontal overflow on Faculty 360 Tab 4 at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-05c-faculty-360-survey.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "5. Đánh giá & Nhận xét" }).click();
      await page.waitForTimeout(300);
      const tab5Overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(tab5Overflow, `Horizontal overflow on Faculty 360 Tab 5 at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-05d-faculty-360-evaluation.png`),
        fullPage: false,
      });

      // 6. Settings -> Quy định giờ giảng & Import Wizard
      await page.goto("/settings", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Quy định giờ giảng" }).click();
      await expect(page.getByRole("heading", { name: /Lịch sử phiên bản quy định giờ giảng/i })).toBeVisible();
      const polOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(polOverflow, `Horizontal overflow on Policy Settings at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-09-policy-settings.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "Nhập thời khóa biểu" }).click();
      await expect(page.getByText(/Bước 1 — Chọn học kỳ đích/i)).toBeVisible();
      const impOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(impOverflow, `Horizontal overflow on Import Wizard at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-06-import-wizard.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "Chất lượng dữ liệu" }).click();
      await expect(page.getByText(/Nguyên tắc tách biệt chỉ số/i)).toBeVisible();
      await page.waitForTimeout(300);
      const dqOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(dqOverflow, `Horizontal overflow on Data Quality at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-06b-data-quality.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "Nhật ký Audit" }).click();
      await page.waitForTimeout(300);
      const auditOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(auditOverflow, `Horizontal overflow on Audit Viewer at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-06c-audit-viewer.png`),
        fullPage: false,
      });

      // 7. Weekly Resource Planner (/schedule) + Internal Coordination Panel
      await page.goto("/schedule", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { name: /Lịch & Điều phối Tuần/i })).toBeVisible();
      await page.waitForTimeout(400);
      const schedOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(schedOverflow, `Horizontal overflow on Weekly Schedule outer doc at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-07-weekly-schedule.png`),
        fullPage: false,
      });

      const coordToggle = page.getByRole("button", { name: /Điều phối nội bộ/i });
      if (await coordToggle.isVisible().catch(() => false)) {
        await coordToggle.click();
        await expect(page.getByText(/Điều phối nguồn lực nội bộ/i)).toBeVisible();
        await page.waitForTimeout(300);
        const coordOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(coordOverflow, `Horizontal overflow on Schedule Coordination at ${vp.name}`).toBe(false);
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `${vp.name}-07b-schedule-coordination.png`),
          fullPage: false,
        });
      }

      // 8. Executive Workload & Classification Page (/workload)
      await page.goto("/workload", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { name: /Giờ giảng & Định mức điều hành/i })).toBeVisible();
      await page.waitForTimeout(600);
      const workOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(workOverflow, `Horizontal overflow on Workload page at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-08-workload.png`),
        fullPage: false,
      });

      // 9. Quality & Survey Management (/quality — 3 Tabs)
      await page.goto("/quality", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { name: /Khảo sát & Đánh giá Giảng viên/i })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Phân bố trạng thái hồ sơ đánh giá" })).toBeVisible();
      await page.waitForTimeout(400);
      const qual1Overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(qual1Overflow, `Horizontal overflow on /quality Tab 1 at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-10-quality-overview.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "2. Khảo sát" }).click();
      await page.waitForTimeout(400);
      const qual2Overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(qual2Overflow, `Horizontal overflow on /quality Tab 2 at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-10b-quality-surveys.png`),
        fullPage: false,
      });

      await page.getByRole("button", { name: "3. Đánh giá" }).click();
      await expect(page.getByRole("button", { name: "Tất cả" })).toBeVisible();
      await page.waitForTimeout(400);
      const qual3Overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(qual3Overflow, `Horizontal overflow on /quality Tab 3 at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-10c-quality-evaluations.png`),
        fullPage: false,
      });

      // 10. Unified Reporting Center (/reports)
      await page.goto("/reports", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { name: /Trung tâm Báo cáo Thống nhất/i })).toBeVisible();
      await expect(page.getByRole("button", { name: /Xuất Excel/i })).toBeVisible();
      await page.waitForTimeout(500);
      const repOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(repOverflow, `Horizontal overflow on Reports Center at ${vp.name}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${vp.name}-11-reports-center.png`),
        fullPage: false,
      });

      // Verify A4 print stylesheet cleanly hides .no-print toolbar while keeping formal report header visible
      await page.emulateMedia({ media: "print" });
      await expect(page.getByRole("heading", { name: /Trung tâm Báo cáo Thống nhất/i })).toBeHidden();
      await expect(page.getByRole("heading", { name: /Danh sách giảng viên theo học kỳ/i })).toBeVisible();
      await page.emulateMedia({ media: "screen" });

      expect(consoleErrors, `Console errors at ${vp.name}`).toEqual([]);
      expect(pageErrors, `Page errors at ${vp.name}`).toEqual([]);
      expect(failedResponses, `5xx responses at ${vp.name}`).toEqual([]);
    });
  }
});
