import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_SCREENSHOT_DIR ?? "artifacts/v24",
);
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function buildAnonymizedV24Snapshot() {
  const pct = (part: number, total: number) =>
    total ? Number(((100 * part) / total).toFixed(4)) : 0;

  const classCatalog: Array<{ id: number; name: string; cohort: number }> = [
    { id: 1248, name: "HTTT 18 - 01", cohort: 18 },
  ];
  for (let i = 1; i < 67; i++) {
    const cohort = 15 + (i % 6);
    classCatalog.push({
      id: 2000 + i,
      name: `CNTT ${cohort} - ${String(i).padStart(2, "0")}`,
      cohort,
    });
  }

  const classes = classCatalog.map((c) => {
    const isPilot = c.id === 1248;
    const enrollment = isPilot ? 15 : 40;
    const active = isPilot ? 12 : 35;
    const leave = isPilot ? 2 : 3;
    const withdrawn = isPilot ? 1 : 2;
    return {
      id_lop: c.id,
      ten_lop: c.name,
      khoa_hoc: c.cohort,
      enrollment,
      status_counts: {
        "Đang học": active,
        "Bảo lưu": leave,
        "Thôi học": withdrawn,
        "Bỏ học": 0,
        "Tốt nghiệp": 0,
        "Khác": 0,
      },
      percentages: {
        "Đang học": pct(active, enrollment),
        "Bảo lưu": pct(leave, enrollment),
        "Thôi học": pct(withdrawn, enrollment),
        "Bỏ học": 0,
        "Tốt nghiệp": 0,
        "Khác": 0,
      },
      decision_timeline: [],
    };
  });

  const totals = classes.reduce(
    (acc, c) => {
      acc.student_count += c.enrollment;
      acc.active += c.status_counts["Đang học"];
      acc.leave += c.status_counts["Bảo lưu"];
      acc.withdrawn += c.status_counts["Thôi học"];
      return acc;
    },
    { student_count: 0, active: 0, leave: 0, withdrawn: 0 },
  );

  const coverage = classCatalog.map((c) =>
    c.id === 1248
      ? {
          id_lop: 1248,
          years: ["2024-2025"],
          rows: { "Học lại": 19, "Thi lại": 3 },
          affected: 10,
          students_at_risk: 2,
          provisional_debt_credits: 30,
        }
      : {
          id_lop: c.id,
          years: ["2024-2025"],
          rows: { "Học lại": 0, "Thi lại": 0 },
          affected: 0,
          students_at_risk: 0,
          provisional_debt_credits: 0,
        },
  );

  const hash = "a".repeat(64);
  const sourceAt = "2026-12-13T23:00:00+07:00";

  return {
    hash,
    sourceAt,
    syncedAt: "2026-12-13T23:05:00+07:00",
    history: [{ hash, sourceAt, syncedAt: "2026-12-13T23:05:00+07:00" }],
    summary: {
      meta: {
        generated_at: sourceAt,
        scope: "CNTT K15-K20",
        catalog_class_count: 67,
        source_status: {
          qlsinhvien: "ok",
          nhapdiem: "ok",
          klgd: "ok",
        },
        pii_policy: "strict-aggregated-no-pii",
      },
      summary: {
        student_count: totals.student_count,
        status_counts: {
          "Đang học": totals.active,
          "Bảo lưu": totals.leave,
          "Thôi học": totals.withdrawn,
          "Bỏ học": 0,
          "Tốt nghiệp": 0,
          "Khác": 0,
        },
        percentages: {
          "Đang học": pct(totals.active, totals.student_count),
          "Bảo lưu": pct(totals.leave, totals.student_count),
          "Thôi học": pct(totals.withdrawn, totals.student_count),
          "Bỏ học": 0,
          "Tốt nghiệp": 0,
          "Khác": 0,
        },
        class_count: 67,
      },
      class_catalog: classCatalog,
      classes,
      decision_timeline: [],
      target_validation: null,
      courses_retake_top: [
        {
          course: "FIT3003 - Công nghệ phần mềm",
          credits: 3,
          type: "Học lại",
          student_count: 10,
        },
      ],
      risk_summary: {
        student_count: totals.student_count,
        students_at_risk: 2,
        risk_rate: pct(2, totals.student_count),
      },
      teaching_load: [],
      anomalies: [],
      extended_modules: {
        qlsinhvien: {
          status: "ok",
          decisions_without_valid_period: 0,
          history_missing_code_by_class: [],
        },
        nhapdiem: {
          status: "ok",
          provisional_debt_credits: 30,
          course_rows: 22,
          course_key_basis: "Ma_sv + Ky_hieu",
          coverage,
          curriculums: [
            {
              class_id: 1248,
              class_name: "HTTT 18 - 01",
              program_id: 383,
              major: "Công nghệ thông tin",
              major_code: "7480201",
              cohort_label: "K18",
              declared_credits: 148,
              course_count: 71,
              unique_course_codes: 70,
              sum_regular_credits: 148,
              sum_conditional_credits: 22,
              courses: [
                {
                  stt: 1,
                  semester: 3,
                  code: "FIT3003",
                  name: "Công nghệ phần mềm",
                  credits: 3,
                  conditional: false,
                },
                {
                  stt: 2,
                  semester: 1,
                  code: "FIT1001",
                  name: "Giáo dục thể chất 1",
                  credits: 1,
                  conditional: true,
                },
              ],
            },
          ],
          analytics: [
            {
              class_id: 1248,
              class_name: "HTTT 18 - 01",
              student_count_transcript: 15,
              gpa_distribution: { "3.2–3.59": 4, "2.5–3.19": 8, "<2.0": 3 },
              credit_distribution: { "60–99": 12, "30–59": 3 },
              course_analytics: [
                {
                  code: "FIT3003",
                  name: "Công nghệ phần mềm",
                  credits: 3,
                  semester: "HK1 2025-2026",
                  graded_students: 15,
                  failed_students: 4,
                  fail_rate: 26.7,
                  retake_records: 4,
                  reexam_records: 2,
                  unique_affected_students: 4,
                },
              ],
              curriculum_reconciliation: {
                ctdt_unique_codes: 70,
                transcript_unique_codes: 34,
                ungraded_in_transcript_count: 36,
                ungraded_in_transcript_codes: ["FIT4007", "FIT4008"],
                retake_codes_matched_ctdt: 17,
                retake_codes_outside_ctdt: [],
                timetable_matched_ctdt_codes: ["FIT3003", "FIT4007", "FIT4008"],
                note: "Môn chưa có điểm trên bảng điểm không đồng nghĩa chưa được mở.",
              },
            },
          ],
        },
        klgd: {
          status: "ok",
          records_total: 0,
          source_records_total: 0,
          records_total_consistent: true,
          used_data_length: false,
        },
      },
    },
  };
}

test("AcademicWorkspace V2.2-V2.4 integrates overview summary, curriculum/monitoring tabs, detail sheet, PII gate and Excel export", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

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
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.setViewportSize({ width: 1440, height: 900 });

  // Authenticate with real seeded Dean account
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill("#username", "dean.cntt");
  await page.fill("#password", "DemoUser@2026!");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.waitForURL("**/dashboard");

  // Intercept /api/v1/essoft/summary only with anonymized V2.4 payload;
  // leave /api/v1/essoft?detail=1 hitting the real backend (expected 403 permission gate).
  const payload = buildAnonymizedV24Snapshot();
  await page.route("**/api/v1/essoft/summary**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });

  let detailStatus = 0;
  page.on("response", (res) => {
    if (res.url().includes("/api/v1/essoft?detail=1")) {
      detailStatus = res.status();
    }
  });

  await page.goto("/academic", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Phân tích học vụ", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tóm tắt thống kê tự động" })).toBeVisible();
  await expect(page.getByText("Quy tắc xác định · Không ML (ML_NOT_READY)")).toBeVisible();
  await expect(page.getByText(/Phân bố GPA tích lũy \(cắt ngang\):/)).toBeVisible();

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "academic-v24-overview.png"),
    fullPage: false,
  });

  // Switch to Học vụ tab -> Lớp & chỉ báo
  await page.getByRole("button", { name: "Học vụ", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Danh sách chỉ báo cần kiểm tra/ })).toBeVisible();
  await expect(page.getByText("Không phải cảnh báo học vụ chính thức")).toBeVisible();

  // Switch to Học phần & CTĐT
  await page.getByRole("button", { name: /Học phần & CTĐT/ }).click();
  await expect(page.getByRole("heading", { name: /Học phần, CTĐT & Đối soát TKB/ })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "FIT3003" })).toBeVisible();
  await expect(page.getByText(/Chuẩn: 148, Điều kiện #: 22/)).toBeVisible();
  await expect(page.getByText(/Môn chưa có điểm trên bảng điểm không đồng nghĩa chưa được mở/)).toBeVisible();

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "academic-v24-curriculum.png"),
    fullPage: false,
  });

  // Switch to Sinh viên -> verify permission gate stays enforced (real backend returns 403)
  await page.getByRole("button", { name: /Sinh viên/ }).click();
  await expect.poll(() => detailStatus).toBe(403);
  await expect(page.getByText(/Hồ sơ từng sinh viên đang tạm đóng/)).toBeVisible();

  // Open Class Detail Sheet for HTTT 18 - 01 from Lớp & chỉ báo
  await page.getByRole("button", { name: /Lớp & chỉ báo/ }).click();
  await page.getByRole("button", { name: "HTTT 18 - 01", exact: true }).click();
  await expect(page.getByRole("heading", { name: "CTĐT · Công nghệ thông tin (7480201)" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Phân bố bảng điểm & TKB lớp" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Trigger ExcelJS workbook download
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất Excel" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/i);

  const unexpectedConsoleErrors = consoleErrors.filter(
    (msg) => !msg.includes("403") && !msg.includes("Forbidden"),
  );
  expect(unexpectedConsoleErrors, `Unexpected console errors: ${unexpectedConsoleErrors.join(" | ")}`).toEqual([]);
  expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  expect(serverErrors, `5xx responses: ${serverErrors.join(" | ")}`).toEqual([]);
});
