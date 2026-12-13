import { describe, expect, it } from "vitest";
import { Workbook } from "exceljs";
import { rows, sum, invalidPeriods } from "@/lib/academic";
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
});
