import { describe, expect, it } from "vitest";
import { Workbook } from "exceljs";
import {
  aggregateAnalytics,
  buildMonitoringIndicators,
  buildStatisticalSummary,
  classAnalytics,
  curriculums,
  invalidPeriods,
  rows,
  sum,
} from "@/lib/academic";
import { academicWorkbook } from "@/lib/academic-excel";
import type { SummaryPayload } from "@/lib/essoft-summary";

function fixture() {
  const item = (id: number, active: number, enrolled: number) => ({
    id_lop: id, ten_lop: "Lớp " + id, enrollment: enrolled, khoa_hoc: 17,
    status_counts: { "Đang học": active, "Bảo lưu": enrolled - active, "Thôi học": 0, "Bỏ học": 0, "Khác": 0, "Tốt nghiệp": 0 },
    decision_timeline: [{ count: 3 }],
  });
  const metric = (id: number, repeat: number) => ({
    id_lop: id, rows: { "Học lại": repeat, "Thi lại": 0 }, students_at_risk: 0, provisional_debt_credits: 0,
  });
  return {
    meta: { generated_at: "2026-10-10T02:31:09Z", scope: "CNTT K15-K20" },
    classes: [item(1, 1, 4), item(2, 0, 0), item(3, 2, 2), item(4, 0, 0)],
    extended_modules: {
      nhapdiem: { coverage: [metric(2, 5), metric(1, 0), { ...metric(4, 0), reason: "empty_roster_no_program" }] },
      qlsinhvien: { decisions_without_valid_period: 2, history_missing_code_by_class: [{ id_lop: 3, count: 1 }] },
    },
  } as unknown as SummaryPayload;
}

describe("Academic aggregates", () => {
  it("joins on ID, retains conflicts and preserves absent fields", () => {
    const payload = fixture();
    const data = rows(payload);
    expect(data.map(r => r.repeat)).toEqual([0, 5, null, null]);
    expect(data.map(r => r.mismatch)).toEqual([0, 1, 0, 0]);
    expect(invalidPeriods(payload)).toBe(2);
    expect(sum(data)).toMatchObject({ missing: 1, decisions: 12, repeat: 5, risk: 0, total: 6, active: 3 });
    expect(sum(data.slice(2))).toMatchObject({ debt: null, repeat: null, resit: null, risk: null });
    expect(sum([])).toMatchObject({ total: 0, debt: null });
  });

  it("does not double count duplicate coverage", () => {
    const payload = fixture();
    const mod = payload.extended_modules.nhapdiem as { coverage: unknown[] };
    mod.coverage.push(mod.coverage[0]);
    expect(rows(payload)[1].repeat).toBeNull();
  });

  it("writes a readable, filtered workbook with weighted percentages, blanks and safe filter text", async () => {
    const payload = fixture();
    const data = rows(payload).filter(r => r.id !== 2);
    const original = await academicWorkbook(payload, data, "=1+1");
    const restored = new Workbook();
    await restored.xlsx.load(await original.xlsx.writeBuffer());
    expect(restored.worksheets.map(s => s.name)).toEqual(["Tổng quan", "Theo khóa", "Theo lớp", "Học vụ", "Chất lượng dữ liệu", "Định nghĩa chỉ số"]);
    for (const sheet of restored.worksheets) {
      expect(sheet.views[0].state).toBe("frozen");
      expect(sheet.autoFilter).toBeTruthy();
      expect(sheet.getCell("A3").value).toContain("=1+1");
    }
    const classes = restored.getWorksheet("Theo lớp")!;
    expect(classes.getCell("F10").value).toBe(0.5);
    expect(classes.getCell("F10").numFmt).toBe("0.00%");
    const grades = restored.getWorksheet("Học vụ")!;
    expect(grades.getCell("D7").value).toBe(0);
    expect(grades.getCell("D8").value).toBeNull();
    expect(grades.getCell("D10").value).toBe(0);
    expect(grades.getCell("A10").value).toBe("Tổng");
  });

  it("builds V2.3 monitoring indicators, V2.4 statistical summary, and extended V2.2-V2.4 Excel sheets", async () => {
    const payload = fixture();
    const nd = payload.extended_modules.nhapdiem as Record<string, unknown>;
    nd.curriculums = [{
      class_id: 1,
      class_name: "Lớp 1",
      program_id: 383,
      major: "Hệ thống thông tin",
      major_code: "7480104",
      cohort_label: "2024-2028",
      declared_credits: 148,
      course_count: 2,
      unique_course_codes: 2,
      sum_regular_credits: 3,
      sum_conditional_credits: 1,
      courses: [
        { stt: 1, semester: 0, code: "247CQ2cBĐ1", name: "Bóng đá", credits: 1, conditional: true },
        { stt: 2, semester: 1, code: "FIT4003", name: "Lập trình cơ bản", credits: 3, conditional: false },
      ],
    }];
    nd.analytics = [{
      class_id: 1,
      class_name: "Lớp 1",
      student_count_transcript: 15,
      gpa_distribution: { "3.20–3.59 (Giỏi)": 7, "2.50–3.19 (Khá)": 8 },
      credit_distribution: { "90–119 TC": 10, "60–89 TC": 5 },
      course_analytics: [{
        code: "FIT4003", name: "Lập trình cơ bản", credits: 3, semester: "1",
        graded_students: 14, failed_students: 3, fail_rate: 21.43,
        retake_records: 2, reexam_records: 1, unique_affected_students: 2,
      }],
      curriculum_reconciliation: {
        ctdt_unique_codes: 70, transcript_unique_codes: 45,
        ungraded_in_transcript_count: 25, ungraded_in_transcript_codes: ["FIS5001"],
        retake_codes_matched_ctdt: 17, retake_codes_outside_ctdt: [],
        timetable_matched_ctdt_codes: ["FIT4003"],
        note: "Môn chưa có điểm trên bảng điểm không đồng nghĩa chưa được mở.",
      },
    }];
    const data = rows(payload);
    const indicators = buildMonitoringIndicators(data, "2026-10-10", classAnalytics(payload));
    expect(indicators.every(i => i.label === "Chỉ báo cần kiểm tra")).toBe(true);
    expect(indicators.some(i => i.issue.includes("Học phần có phát sinh"))).toBe(true);

    const summaryLines = buildStatisticalSummary(data, "2026-10-10", classAnalytics(payload));
    expect(summaryLines.some(l => l.includes("ML_NOT_READY"))).toBe(true);
    expect(summaryLines.some(l => l.includes("FIT4003"))).toBe(true);

    const agg = aggregateAnalytics(classAnalytics(payload));
    expect(agg.studentCountTranscript).toBe(15);
    expect(curriculums(payload)).toHaveLength(1);

    const book = await academicWorkbook(payload, data, "Lớp 1", "abcd1234", {
      includeMonitoring: true,
      students: [{ code: "SV001", name: "Sinh viên mẫu", className: "Lớp 1", gpaCumulative4: 3.2, creditsAccumulated: 90, retakeCount: 1, reexamCount: 0 }],
    });
    const restored = new Workbook();
    await restored.xlsx.load(await book.xlsx.writeBuffer());
    expect(restored.worksheets.map(s => s.name)).toContain("Chỉ báo kiểm tra");
    expect(restored.worksheets.map(s => s.name)).toContain("Phân tích học phần");
    expect(restored.worksheets.map(s => s.name)).toContain("CTĐT");
    expect(restored.worksheets.map(s => s.name)).toContain("Sinh viên");
    expect(restored.getWorksheet("Phân tích học phần")!.getCell("A7").value).toBe("FIT4003");
    expect(restored.getWorksheet("CTĐT")!.getCell("D7").value).toBe("247CQ2cBĐ1");
    expect(restored.getWorksheet("Sinh viên")!.getCell("A7").value).toBe("SV001");
  });
});
